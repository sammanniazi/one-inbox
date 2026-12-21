import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { Activity, MessageChannel } from '@one-inbox/shared';
import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import { pakistanToday, runAgent, type AgentMessage, type AgentProgress } from '../agent/agent.js';
import { detectInjection } from '../agent/injection.js';
import type { LlmClient, SttClient, VisionClient } from '../agent/llm.js';
import { LLM, STT, VISION } from '../ai/ai.module.js';
import type { Database } from '../db/database.js';
import { attachments, draftRecords, inboundMessages } from '../db/schema/index.js';
import { StorageService } from '../storage/storage.service.js';
import { applyProgress } from './activity.js';
import { supersedeAnswered, threadOf } from './thread.js';

export const AUDIO_TYPES = ['audio/ogg', 'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/m4a', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/aac', 'audio/opus'];
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const DUPLICATE_WINDOW_DAYS = 14;
const CONCURRENCY = 2;

export interface NewMessage {
  channel: MessageChannel;
  sender: string | null;
  senderName: string | null;
  text: string | null;
  parentId?: number | null;
  /** When it was sent, if that was earlier than now. */
  receivedAt?: Date;
  file?: InboundFile | null;
}

type InboundFile = { fileName: string; mimeType: string } & ({ data: Buffer } | { stored: StoredUpload });

/** A file StorageService already holds, e.g. uploaded in the copilot chat before the message was sent. */
export interface StoredUpload {
  readonly key: string;
  readonly sha256: string;
  readonly sizeBytes: number;
}

/** What happens to a message while it is processed, for callers that show it live. */
export type ProcessProgress = AgentProgress | { readonly phase: 'reading'; readonly kind: 'audio' | 'image'; readonly done: boolean };

/** Stores inbound messages and runs the agent on them in the background, a few at a time. */
@Injectable()
export class InboxService implements OnApplicationBootstrap {
  private readonly logger = new Logger(InboxService.name);
  private readonly queue: number[] = [];
  private running = 0;
  /** Steps of the messages being worked on now. Only for showing them live, so they are not stored. */
  private readonly live = new Map<number, Activity>();
  private readonly listeners: ((messageId: number) => Promise<void>)[] = [];

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(LLM) private readonly llm: LlmClient,
    @Inject(STT) private readonly stt: SttClient,
    @Inject(VISION) private readonly vision: VisionClient,
  ) {}

  /** Picks up messages that were queued or mid-run when the server last stopped. */
  async onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    const pending = await this.db
      .select({ id: inboundMessages.id })
      .from(inboundMessages)
      .where(inArray(inboundMessages.status, ['QUEUED', 'PROCESSING']));
    for (const { id } of pending) this.enqueue(id);
  }

  /** Calls back after the agent has finished with a message, whatever the outcome. */
  onProcessed(listener: (messageId: number) => Promise<void>) {
    this.listeners.push(listener);
  }

  /** What the agent has done so far with a message it is working on. */
  liveActivity(messageId: number): Activity | null {
    return this.live.get(messageId) ?? null;
  }

  /** Stores a message and queues it for the agent. */
  async create(input: NewMessage): Promise<{ id: number; flags: string[] }> {
    const created = await this.store(input);
    this.enqueue(created.id);
    return created;
  }

  /** Stores a message and runs the agent on it at once, reporting progress. Resolves when it is done. */
  async createAndProcess(input: NewMessage, onProgress: (progress: ProcessProgress) => void): Promise<number> {
    const { id } = await this.store(input);
    await this.process(id, onProgress);
    return id;
  }

  private async store(input: NewMessage): Promise<{ id: number; flags: string[] }> {
    const flags: string[] = [];
    // Answers are often the same few words ("ji", "A-118"), so only new messages are compared.
    if (input.text && !input.parentId && (await this.isDuplicateText(input.sender, input.text))) flags.push('possible_duplicate');

    let stored: StoredUpload | null = null;
    if (input.file) {
      stored =
        'stored' in input.file
          ? input.file.stored
          : { ...(await this.storage.save(input.file.data, input.file.fileName)), sizeBytes: input.file.data.length };
      const [seen] = await this.db.select({ id: attachments.id }).from(attachments).where(eq(attachments.sha256, stored.sha256)).limit(1);
      if (seen && !flags.includes('possible_duplicate')) flags.push('possible_duplicate');
    }

    const id = await this.db.transaction(async (tx) => {
      const [message] = await tx
        .insert(inboundMessages)
        .values({
          channel: input.channel,
          sender: input.sender,
          senderName: input.senderName,
          rawText: input.text,
          parentId: input.parentId ?? null,
          ...(input.receivedAt && { receivedAt: input.receivedAt }),
          flags,
        })
        .returning({ id: inboundMessages.id });
      if (input.file && stored) {
        await tx.insert(attachments).values({
          messageId: message.id,
          storageKey: stored.key,
          fileName: input.file.fileName,
          mimeType: input.file.mimeType,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
        });
      }
      return message.id;
    });
    return { id, flags };
  }

  enqueue(id: number) {
    this.queue.push(id);
    this.drain();
  }

  private drain() {
    while (this.running < CONCURRENCY && this.queue.length > 0) {
      const id = this.queue.shift()!;
      this.running += 1;
      this.process(id)
        .catch((error: unknown) => this.logger.error(`Message ${id} failed: ${String(error)}`))
        .finally(() => {
          this.running -= 1;
          this.drain();
        });
    }
  }

  /** Reads attachments (speech-to-text, vision), then runs the agent. Never throws for model errors. */
  async process(id: number, onProgress?: (progress: ProcessProgress) => void): Promise<void> {
    this.live.set(id, { messageId: id, status: 'running', steps: [] });
    try {
      await this.work(id, (progress) => {
        this.live.set(id, applyProgress(this.live.get(id)!, progress));
        onProgress?.(progress);
      });
    } finally {
      this.live.delete(id);
    }
  }

  private async work(id: number, onProgress: (progress: ProcessProgress) => void): Promise<void> {
    const [message] = await this.db.select().from(inboundMessages).where(eq(inboundMessages.id, id));
    if (!message || !['QUEUED', 'PROCESSING'].includes(message.status)) return;
    // A retry or a restart mid-run must not leave two copies of the same drafts for staff to approve.
    // Drafts a staff member already edited are kept; untouched ones from the earlier attempt are removed.
    await this.db
      .delete(draftRecords)
      .where(
        and(
          eq(draftRecords.messageId, id),
          inArray(draftRecords.status, ['PENDING_REVIEW', 'NEEDS_INFO']),
          sql`not exists (select 1 from record_events e where e.draft_id = ${draftRecords.id})`,
        ),
      );
    await this.db.update(inboundMessages).set({ status: 'PROCESSING' }).where(eq(inboundMessages.id, id));

    try {
      let extractedText = message.extractedText;
      const files = await this.db.select().from(attachments).where(eq(attachments.messageId, id));
      if (extractedText === null && files.length > 0) {
        const parts: string[] = [];
        for (const file of files) {
          const data = await this.storage.read(file.storageKey);
          const kind = file.mimeType.startsWith('audio/') ? 'audio' : 'image';
          onProgress({ phase: 'reading', kind, done: false });
          if (kind === 'audio') {
            parts.push(await this.stt.transcribe(data, file.fileName ?? 'voice.ogg', file.mimeType));
          } else if (file.mimeType.startsWith('image/')) {
            parts.push(await this.vision.readImage(`data:${file.mimeType};base64,${data.toString('base64')}`));
          }
          onProgress({ phase: 'reading', kind, done: true });
        }
        extractedText = parts.join('\n\n').trim() || null;
        await this.db.update(inboundMessages).set({ extractedText }).where(eq(inboundMessages.id, id));
      }

      const thread = await threadOf(this.db, message.parentId);
      const agentMessage: AgentMessage = {
        id,
        channel: message.channel,
        sender: message.sender,
        senderName: message.senderName,
        text: message.rawText,
        extractedText,
        receivedAt: message.receivedAt,
        thread,
        flags: message.flags,
      };
      const result = await runAgent({ db: this.db, llm: this.llm, today: pakistanToday(), onProgress }, agentMessage);
      const injection = detectInjection([message.senderName, message.rawText, extractedText].filter(Boolean).join('\n'));
      await this.db.transaction(async (tx) => {
        if (message.parentId !== null) await supersedeAnswered(tx, message.parentId, result.draftIds);
        await tx
          .update(inboundMessages)
          .set({
            status: result.outcome,
            agentNote: result.note,
            usage: { ...result.usage },
            processedAt: new Date(),
            flags: [...new Set([...message.flags, ...result.flags, ...(injection ? ['possible_injection'] : [])])],
          })
          .where(eq(inboundMessages.id, id));
      });
    } catch (error) {
      await this.db
        .update(inboundMessages)
        .set({ status: 'FAILED', agentNote: `Processing failed: ${error instanceof Error ? error.message : String(error)}`, processedAt: new Date() })
        .where(eq(inboundMessages.id, id));
    }
    for (const listener of this.listeners) {
      await listener(id).catch((error: unknown) => this.logger.error(`After message ${id}: ${String(error)}`));
    }
  }

  /** Re-runs a failed message, e.g. after OpenAI was configured. */
  async retry(id: number) {
    const [updated] = await this.db
      .update(inboundMessages)
      .set({ status: 'QUEUED', agentNote: null })
      .where(and(eq(inboundMessages.id, id), inArray(inboundMessages.status, ['FAILED'])))
      .returning({ id: inboundMessages.id });
    if (updated) this.enqueue(id);
    return Boolean(updated);
  }

  private async isDuplicateText(sender: string | null, text: string): Promise<boolean> {
    const since = new Date(Date.now() - DUPLICATE_WINDOW_DAYS * 86_400_000);
    const [row] = await this.db
      .select({ id: inboundMessages.id })
      .from(inboundMessages)
      .where(
        and(
          sql`lower(trim(${inboundMessages.rawText})) = lower(trim(${text}))`,
          sender === null ? sql`${inboundMessages.sender} is null` : eq(inboundMessages.sender, sender),
          gt(inboundMessages.receivedAt, since),
          ne(inboundMessages.status, 'FAILED'),
        ),
      )
      .limit(1);
    return Boolean(row);
  }
}
