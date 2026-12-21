import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import { toDataURL } from 'qrcode';
import { z } from 'zod';
import { AuthGuard, ClerkGuard, CurrentUser } from '../auth/auth.guard.js';
import type { SessionUser } from '../auth/session.js';
import { RateLimiter } from '../common/rate-limit.js';
import { idParam, parseOr400 } from '../common/validate.js';
import type { Database } from '../db/database.js';
import { chats, chatSettings } from '../db/schema/index.js';
import { ChatsQuery } from './chats.query.js';
import { ChatsService } from './chats.service.js';
import { CHAT_TRANSPORT, type ChatTransport } from './transport.js';

const ReplyBody = z.strictObject({ text: z.string().trim().min(1).max(2000) });
const AutoAskBody = z.strictObject({ autoAsk: z.boolean() });

/** WhatsApp belongs to the clerk: departments never read or answer chats. */
@Controller()
@UseGuards(AuthGuard, ClerkGuard)
export class ChatsController {
  private readonly limiter = new RateLimiter(20, 60_000);

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(ChatsQuery) private readonly query: ChatsQuery,
    @Inject(ChatsService) private readonly chats: ChatsService,
    @Inject(CHAT_TRANSPORT) private readonly transport: ChatTransport,
  ) {}

  @Get('whatsapp')
  async status() {
    const { state, qr, phone } = this.transport.status();
    const [settings] = await this.db.select().from(chatSettings);
    return { state, qr: qr ? await toDataURL(qr, { margin: 1, width: 280 }) : null, phone, autoAsk: settings?.autoAsk ?? true };
  }

  @Post('whatsapp/connect')
  @HttpCode(202)
  async connect() {
    if (this.transport.status().state === 'DISABLED') throw new ForbiddenException('WhatsApp is switched off on this server');
    await this.transport.connect();
    return { ok: true };
  }

  @Post('whatsapp/logout')
  @HttpCode(200)
  async logout() {
    await this.transport.logout();
    return { ok: true };
  }

  @Patch('whatsapp')
  async settings(@Body() body: unknown) {
    const { autoAsk } = parseOr400(AutoAskBody, body);
    await this.db.insert(chatSettings).values({ id: 1, autoAsk }).onConflictDoUpdate({ target: chatSettings.id, set: { autoAsk } });
    return { autoAsk };
  }

  @Get('chats')
  list() {
    return this.query.list();
  }

  @Get('chats/:id')
  get(@Param('id') id: string) {
    return this.query.get(idParam(id));
  }

  @Patch('chats/:id')
  async updateChat(@Param('id') id: string, @Body() body: unknown) {
    const chatId = idParam(id);
    const { autoAsk } = parseOr400(AutoAskBody, body);
    await this.query.requireChat(chatId);
    await this.db.update(chats).set({ autoAsk }).where(eq(chats.id, chatId));
    return { autoAsk };
  }

  @Post('chats/:id/messages')
  async reply(@CurrentUser() user: SessionUser, @Param('id') id: string, @Body() body: unknown) {
    const chatId = idParam(id);
    const { text } = parseOr400(ReplyBody, body);
    this.limiter.check(`user:${user.id}`);
    await this.query.requireChat(chatId);
    return this.chats.reply(chatId, text, user.id);
  }

  /** Sends a question the AI held back, or tries a failed message again. */
  @Post('chat-messages/:id/send')
  @HttpCode(200)
  async send(@CurrentUser() user: SessionUser, @Param('id') id: string) {
    const messageId = idParam(id);
    this.limiter.check(`user:${user.id}`);
    return this.chats.sendHeld(messageId, user.id);
  }
}
