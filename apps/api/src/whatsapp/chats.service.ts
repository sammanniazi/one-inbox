import { ConflictException, Inject, Injectable, Logger, NotFoundException, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, gt, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { chatMessages, chats, chatSettings, draftRecords } from '../db/schema/index.js';
import { InboxService, type NewMessage } from '../inbox/inbox.service.js';
import { ancestorsOf } from '../inbox/thread.js';
import { StorageService } from '../storage/storage.service.js';
import { isAllowedSender } from './allowed-senders.js';
import { reasonToHold } from './ask-policy.js';
import { CHAT_TRANSPORT, type ChatTransport, type IncomingChatMessage } from './transport.js';

type ChatRow = typeof chats.$inferSelect;
type ChatMessageRow = typeof chatMessages.$inferSelect;

/** People send one request as several quick messages; it is read once they pause this long. */
export const PAUSE_MS = 8_000;

/** Moves messages between WhatsApp and the inbox, and sends the AI's questions within limits. */
@Injectable()
export class ChatsService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ChatsService.name);
  private readonly timers = new Map<number, NodeJS.Timeout>();

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(InboxService) private readonly inbox: InboxService,
    @Inject(StorageService) private readonly storage: StorageService,
    @Inject(CHAT_TRANSPORT) private readonly transport: ChatTransport,
  ) {}

  async onApplicationBootstrap() {
    this.transport.onMessage((message) => this.receive(message));
    this.inbox.onProcessed((messageId) => this.askSender(messageId));
    if (this.transport.status().state === 'DISABLED') return;
    // Messages that were waiting for a pause when the server stopped.
    const waiting = await this.db.selectDistinct({ chatId: chatMessages.chatId }).from(chatMessages).where(eq(chatMessages.status, 'WAITING'));
    for (const { chatId } of waiting) this.fileSoon(chatId);
    await this.transport.resume().catch((error: unknown) => this.logger.error(`WhatsApp did not start: ${String(error)}`));
  }

  async onModuleDestroy() {
    for (const timer of this.timers.values()) clearTimeout(timer);
    await this.transport.close();
  }

  /** Stores one message from WhatsApp. A message delivered twice is stored once. */
  async receive(message: IncomingChatMessage) {
    // Before anything is stored or read by the AI.
    if (!isAllowedSender(message.phone)) return;
    const chat = await this.chatFor(message);
    const [known] = await this.db.select({ id: chatMessages.id }).from(chatMessages)
      .where(and(eq(chatMessages.chatId, chat.id), eq(chatMessages.externalId, message.id)));
    if (known) return;

    const file = message.file ? await this.storage.save(message.file.data, message.file.name) : null;
    const text = [message.text, message.unreadable && `[${message.unreadable}]`].filter(Boolean).join('\n') || null;
    const status = message.fromMe ? 'SENT' : message.text || file ? 'WAITING' : 'IGNORED';
    const [stored] = await this.db.insert(chatMessages).values({
      chatId: chat.id, direction: message.fromMe ? 'OUT' : 'IN', status, externalId: message.id, text, quotedId: message.quotedId, sentAt: message.at,
      ...(file && message.file && { fileKey: file.key, fileSha256: file.sha256, fileName: message.file.name, fileMime: message.file.mime, fileSize: message.file.data.length }),
    }).onConflictDoNothing().returning({ id: chatMessages.id });
    if (!stored) return;
    await this.db.update(chats).set({ lastMessageAt: sql`greatest(${chats.lastMessageAt}, ${message.at.toISOString()}::timestamptz)` }).where(eq(chats.id, chat.id));
    if (status === 'WAITING') this.fileSoon(chat.id);
  }

  private async chatFor({ address, phone, name }: IncomingChatMessage): Promise<ChatRow> {
    // WhatsApp may address one person by number or by an opaque id, so the number counts too.
    const [known] = await this.db.select().from(chats).where(or(eq(chats.address, address), phone ? eq(chats.phone, phone) : undefined)).orderBy(chats.id).limit(1);
    if (!known) {
      const [created] = await this.db.insert(chats).values({ address, phone, name }).returning();
      return created;
    }
    if ((name && name !== known.name) || (phone && phone !== known.phone)) {
      const [updated] = await this.db.update(chats).set({ name: name ?? known.name, phone: phone ?? known.phone }).where(eq(chats.id, known.id)).returning();
      return updated;
    }
    return known;
  }

  private fileSoon(chatId: number) {
    clearTimeout(this.timers.get(chatId));
    this.timers.set(chatId, setTimeout(() => {
      this.timers.delete(chatId);
      this.fileWaiting(chatId).catch((error: unknown) => this.logger.error(`Chat ${chatId} was not filed: ${String(error)}`));
    }, PAUSE_MS));
  }

  /** Hands the waiting messages of a chat to the inbox: texts together, with a single file if there is one. */
  async fileWaiting(chatId: number) {
    const [chat] = await this.db.select().from(chats).where(eq(chats.id, chatId));
    const waiting = await this.db.select().from(chatMessages)
      .where(and(eq(chatMessages.chatId, chatId), eq(chatMessages.status, 'WAITING'))).orderBy(asc(chatMessages.sentAt), asc(chatMessages.id));
    if (!chat || waiting.length === 0) return;

    const files = waiting.filter((row) => row.fileKey);
    // With several photos it is unclear which one a text belongs to, so each is filed with its own caption.
    const groups = files.length <= 1 ? [waiting] : [...files.map((row) => [row]), waiting.filter((row) => !row.fileKey)];
    const parentId = await this.openQuestion(chatId, waiting);
    for (const group of groups.filter((rows) => rows.length > 0)) {
      const file = group.find((row) => row.fileKey);
      const created = await this.inbox.create({
        channel: !file ? 'TEXT' : file.fileMime!.startsWith('audio/') ? 'VOICE' : 'IMAGE',
        sender: chat.phone ?? chat.address,
        senderName: chat.name,
        text: group.map((row) => row.text).filter(Boolean).join('\n') || null,
        parentId,
        receivedAt: group[group.length - 1].sentAt,
        file: file ? storedFile(file) : null,
      });
      for (const row of group) await this.db.update(chatMessages).set({ status: 'FILED', inboundMessageId: created.id }).where(eq(chatMessages.id, row.id));
    }
  }

  /** The message whose question these answer: the one they quote, else the latest still waiting for an answer. */
  private async openQuestion(chatId: number, rows: ChatMessageRow[]): Promise<number | null> {
    const open = await this.db
      .select({ messageId: chatMessages.asksMessageId, externalId: chatMessages.externalId })
      .from(chatMessages)
      .where(and(
        eq(chatMessages.chatId, chatId), isNotNull(chatMessages.asksMessageId),
        // A held question counts once staff have written something themselves instead.
        sql`(${chatMessages.status} = 'SENT' or (${chatMessages.status} = 'HELD' and exists (
          select 1 from chat_messages later where later.chat_id = ${chatId} and later.direction = 'OUT' and later.status = 'SENT' and later.id > ${chatMessages.id})))`,
        sql`exists (select 1 from draft_records d where d.message_id = ${chatMessages.asksMessageId} and d.status = 'NEEDS_INFO')`,
      ))
      .orderBy(sql`${chatMessages.id} desc`);
    const quoted = open.find((question) => rows.some((row) => row.quotedId !== null && row.quotedId === question.externalId));
    return (quoted ?? open[0])?.messageId ?? null;
  }

  /** Runs after the agent finishes a message: sends its question, or leaves it for staff with the reason. */
  async askSender(messageId: number) {
    const [source] = await this.db.select({ chat: chats }).from(chatMessages).innerJoin(chats, eq(chats.id, chatMessages.chatId))
      .where(eq(chatMessages.inboundMessageId, messageId)).limit(1);
    if (!source) return; // did not come from WhatsApp
    const { chat } = source;
    const drafts = await this.db.select().from(draftRecords)
      .where(and(eq(draftRecords.messageId, messageId), eq(draftRecords.status, 'NEEDS_INFO'))).orderBy(draftRecords.id);
    const question = [...new Set(drafts.map((draft) => draft.followUpQuestion?.trim()).filter(Boolean))].join('\n\n');
    if (!question) return;

    const thread = await ancestorsOf(this.db, messageId);
    const own = thread[thread.length - 1];
    const [settings] = await this.db.select().from(chatSettings);
    const [{ count: askedToday }] = await this.db.select({ count: sql<number>`count(*)::int` }).from(chatMessages)
      .where(and(eq(chatMessages.chatId, chat.id), isNotNull(chatMessages.asksMessageId), isNull(chatMessages.sentBy), eq(chatMessages.status, 'SENT'), gt(chatMessages.sentAt, new Date(Date.now() - 86_400_000))));
    const askedInThread = thread.length - 1;
    const hold = reasonToHold({
      question,
      autoAsk: chat.autoAsk && (settings?.autoAsk ?? true),
      suspicious: [...thread, ...drafts].some((row) => row.flags.includes('possible_injection')),
      askedInThread,
      askedToday,
      receivedAt: own.receivedAt,
      now: new Date(),
      senderText: [chat.name, chat.phone, ...thread.flatMap((message) => [message.rawText, message.extractedText])].filter(Boolean).join('\n'),
      lookups: drafts.map((draft) => draft.toolTrace),
    });
    // One question per message: the unique index makes a second run a no-op.
    const [row] = await this.db.insert(chatMessages).values({
      chatId: chat.id, direction: 'OUT', status: 'HELD', holdReason: hold ?? 'AUTO_OFF', text: question, asksMessageId: messageId, askNumber: askedInThread + 1,
    }).onConflictDoNothing().returning();
    if (row && !hold) await this.deliver(row, chat, null).catch(() => undefined); // the failure is stored on the message
  }

  /** A reply written by a staff member. */
  async reply(chatId: number, text: string, userId: number) {
    const [chat] = await this.db.select().from(chats).where(eq(chats.id, chatId));
    if (!chat) throw new NotFoundException('Chat not found');
    this.requireConnection();
    const [row] = await this.db.insert(chatMessages).values({ chatId, direction: 'OUT', status: 'SENDING', text, sentBy: userId }).returning();
    return this.deliver(row, chat, userId);
  }

  /** Staff send a question the AI held back, or retry a message that failed. */
  async sendHeld(id: number, userId: number) {
    this.requireConnection();
    const [found] = await this.db.select({ row: chatMessages, chat: chats }).from(chatMessages).innerJoin(chats, eq(chats.id, chatMessages.chatId)).where(eq(chatMessages.id, id));
    if (!found) throw new NotFoundException('Message not found');
    return this.deliver(found.row, found.chat, userId);
  }

  private requireConnection() {
    if (this.transport.status().state !== 'CONNECTED') throw new ConflictException('WhatsApp is not connected');
  }

  private async deliver(row: ChatMessageRow, chat: ChatRow, userId: number | null) {
    let externalId: string;
    try {
      externalId = this.transport.newMessageId();
      // Claiming the row first means a double click cannot send it twice.
      const [claimed] = await this.db.update(chatMessages)
        .set({ status: 'SENDING', externalId, sentBy: userId, holdReason: null, error: null, sentAt: new Date() })
        .where(and(eq(chatMessages.id, row.id), eq(chatMessages.status, row.status), sql`${chatMessages.status} in ('HELD', 'FAILED', 'SENDING')`))
        .returning({ id: chatMessages.id });
      if (!claimed) throw new ConflictException('Already sent');
      await this.transport.send(chat.address, externalId, row.text ?? '');
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      const reason = error instanceof Error ? error.message : String(error);
      await this.db.update(chatMessages).set({ status: 'FAILED', holdReason: null, error: reason.slice(0, 500) }).where(eq(chatMessages.id, row.id));
      throw new ConflictException(`Not sent: ${reason}`);
    }
    await this.db.update(chatMessages).set({ status: 'SENT' }).where(eq(chatMessages.id, row.id));
    await this.db.update(chats).set({ lastMessageAt: new Date() }).where(eq(chats.id, chat.id));
    return { id: row.id, status: 'SENT' as const };
  }
}

function storedFile(row: ChatMessageRow): NonNullable<NewMessage['file']> {
  return { fileName: row.fileName ?? 'file', mimeType: row.fileMime!, stored: { key: row.fileKey!, sha256: row.fileSha256!, sizeBytes: row.fileSize ?? 0 } };
}
