import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Headers, HttpCode, Inject, NotFoundException,
  Param, Post, Req, Res, UnauthorizedException, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { FileInterceptor } from '@nestjs/platform-express';
import { MessageChannel } from '@one-inbox/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { AuthGuard, CurrentUser } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.js';
import { RateLimiter } from '../common/rate-limit.js';
import { secretMatches } from '../common/secret.js';
import { idParam, parseOr400 } from '../common/validate.js';
import type { Database } from '../db/database.js';
import { attachments, draftRecords, inboundMessages } from '../db/schema/index.js';
import { DraftsService } from '../drafts/drafts.service.js';
import { StorageService } from '../storage/storage.service.js';
import { emailAsText, parseEmail } from './email.js';
import { AUDIO_TYPES, IMAGE_TYPES, InboxService, MAX_UPLOAD_BYTES } from './inbox.service.js';

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || null);
const CreateBody = z.object({
  channel: MessageChannel.optional(),
  text: optionalText(10_000),
  sender: optionalText(200),
  senderName: optionalText(200),
});
const WebhookBody = z.object({
  from: z.string().trim().min(3).max(50),
  name: z.string().trim().max(200).optional(),
  type: z.enum(['text', 'audio', 'image']).default('text'),
  text: z.string().max(10_000).optional(),
  media: z.object({ base64: z.string().max(MAX_UPLOAD_BYTES * 1.4), mimeType: z.string(), fileName: z.string().max(200) }).optional(),
}).refine((b) => Boolean(b.text?.trim()) || Boolean(b.media), { message: 'Send text or media' });

type Upload = { buffer: Buffer; originalname: string; mimetype: string; size: number };

const EMAIL_TYPES = ['message/rfc822', 'application/octet-stream', 'text/plain'];
const SAMPLES_FILE = resolve(import.meta.dirname, '..', '..', '..', '..', 'evals', 'cases.json');

@Controller()
export class MessagesController {
  private readonly limiter = new RateLimiter(30, 60_000);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(InboxService) private readonly inbox: InboxService,
    @Inject(DraftsService) private readonly drafts: DraftsService,
    @Inject(StorageService) private readonly storage: StorageService,
  ) {}

  /** Text, voice note, image or .eml upload from the web inbox. Returns at once; the agent runs in the background. */
  @Post('messages')
  @UseGuards(AuthGuard)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 } }))
  async create(@CurrentUser() user: SessionUser, @Body() body: unknown, @UploadedFile() file?: Upload) {
    this.limiter.check(`user:${user.id}`);
    const input = parseOr400(CreateBody, body);
    let { text, sender, senderName } = input;
    let channel = input.channel ?? 'TEXT';
    let upload: { data: Buffer; fileName: string; mimeType: string } | null = null;

    if (file) {
      const mime = file.mimetype.toLowerCase();
      const isEml = file.originalname.toLowerCase().endsWith('.eml');
      if (AUDIO_TYPES.includes(mime)) {
        channel = 'VOICE';
      } else if (IMAGE_TYPES.includes(mime)) {
        channel = 'IMAGE';
      } else if (isEml && EMAIL_TYPES.includes(mime)) {
        const email = parseEmail(file.buffer.toString('utf8'));
        channel = 'EMAIL';
        text = [text, emailAsText(email)].filter(Boolean).join('\n\n');
        sender ??= email.from;
        senderName ??= email.fromName;
      } else {
        throw new BadRequestException(`Unsupported file type ${file.mimetype}. Send a voice note, an image or an .eml email.`);
      }
      if (channel !== 'EMAIL') upload = { data: file.buffer, fileName: file.originalname, mimeType: mime };
    }
    if (!text && !upload) throw new BadRequestException('Send some text or a file');

    const created = await this.inbox.create({ channel, sender, senderName, text, file: upload });
    return { id: created.id, status: 'QUEUED', flags: created.flags };
  }

  /** Recent messages, including ones that produced no draft. Admins only: staff work from their drafts. */
  @Get('messages')
  @UseGuards(AuthGuard)
  async list(@CurrentUser() user: SessionUser) {
    if (user.department) throw new ForbiddenException('Only admins see every message');
    return this.db
      .select({
        id: inboundMessages.id, channel: inboundMessages.channel, sender: inboundMessages.sender, senderName: inboundMessages.senderName,
        rawText: inboundMessages.rawText, extractedText: inboundMessages.extractedText, status: inboundMessages.status, flags: inboundMessages.flags, agentNote: inboundMessages.agentNote,
        receivedAt: inboundMessages.receivedAt,
      })
      .from(inboundMessages)
      .orderBy(desc(inboundMessages.receivedAt))
      .limit(100);
  }

  /** Processing status, for the page that just sent the message. Shows only drafts the user may open. */
  @Get('messages/:id')
  @UseGuards(AuthGuard)
  async status(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    const messageId = idParam(id);
    const [message] = await this.db
      .select({ id: inboundMessages.id, status: inboundMessages.status, agentNote: inboundMessages.agentNote, flags: inboundMessages.flags })
      .from(inboundMessages)
      .where(eq(inboundMessages.id, messageId));
    if (!message) throw new NotFoundException('Message not found');
    const drafts = await this.db
      .select({ id: draftRecords.id, department: draftRecords.department, status: draftRecords.status, summary: draftRecords.summary })
      .from(draftRecords)
      .where(and(eq(draftRecords.messageId, messageId), user.department ? eq(draftRecords.department, user.department) : undefined));
    // The agent note can quote another department's content, so staff see it only for their own drafts.
    const mayReadNote = !user.department || drafts.length > 0;
    return { ...message, agentNote: mayReadNote ? message.agentNote : null, drafts };
  }

  @Post('messages/:id/retry')
  @UseGuards(AuthGuard)
  @HttpCode(200)
  async retry(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    if (user.department) throw new ForbiddenException('Only admins can retry messages');
    return { retried: await this.inbox.retry(idParam(id)) };
  }

  @Get('attachments/:id')
  @UseGuards(AuthGuard)
  async attachment(@CurrentUser() user: SessionUser, @Param('id') id: string, @Res() res: Response) {
    const [file] = await this.db.select().from(attachments).where(eq(attachments.id, idParam(id)));
    if (!file || !(await this.drafts.canSeeMessage(user, file.messageId))) throw new NotFoundException('Attachment not found');
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${(file.fileName ?? 'file').replaceAll(/[^\w.-]/g, '_')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; media-src 'self'; img-src 'self'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.send(await this.storage.read(file.storageKey));
  }

  /** Sample messages for the demo picker: the eval cases without their expected answers. */
  @Get('samples')
  @UseGuards(AuthGuard)
  async samples() {
    const cases: { id: string; tags: string[]; channel: string; sender: string | null; senderName?: string; text: string | null; extractedText?: string; file?: string }[] =
      JSON.parse(await readFile(SAMPLES_FILE, 'utf8'));
    // Cases built on a real voice note or photo need the file, so the text-only picker skips them.
    return cases.filter((c) => !c.file).map(({ id, tags, channel, sender, senderName, text, extractedText }) => ({
      id, tags, channel, sender, senderName: senderName ?? null,
      // Attachment text is pasted in as if typed, since the demo has no real file.
      text: [text, extractedText].filter(Boolean).join('\n\n'),
    }));
  }

  /**
   * Simulated WhatsApp Business webhook: the shape a real channel adapter would post.
   * Authenticated with a shared secret header, not a staff session.
   */
  @Post('webhooks/whatsapp')
  @HttpCode(202)
  async whatsapp(@Headers('x-webhook-secret') secret: string | undefined, @Body() body: unknown, @Req() req: Request) {
    // Limit before checking the secret, so guessing it is rate-limited too.
    this.limiter.check(`webhook:${req.ip}`);
    const expected = process.env.WEBHOOK_SECRET;
    if (!expected || !secretMatches(secret, expected)) throw new UnauthorizedException('Bad webhook secret');
    const input = parseOr400(WebhookBody, body);
    let file: { data: Buffer; fileName: string; mimeType: string } | null = null;
    if (input.media) {
      const allowed = input.type === 'audio' ? AUDIO_TYPES : input.type === 'image' ? IMAGE_TYPES : [];
      if (!allowed.includes(input.media.mimeType)) throw new BadRequestException('Unsupported media type');
      const data = Buffer.from(input.media.base64, 'base64');
      if (data.length === 0 || data.length > MAX_UPLOAD_BYTES) throw new BadRequestException('Media is empty or too large');
      file = { data, fileName: input.media.fileName, mimeType: input.media.mimeType };
    }
    const channel = input.type === 'audio' ? 'VOICE' : input.type === 'image' ? 'IMAGE' : 'TEXT';
    const created = await this.inbox.create({ channel, sender: input.from, senderName: input.name ?? null, text: input.text ?? null, file });
    return { id: created.id };
  }
}
