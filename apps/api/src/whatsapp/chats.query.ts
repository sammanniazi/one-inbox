import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import type { AgentWork } from '@one-inbox/shared';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { attachments, chatMessages, chats, draftRecords, inboundMessages, staffUsers } from '../db/schema/index.js';
import { InboxService } from '../inbox/inbox.service.js';

const SHOWN_MESSAGES = 200;

/** A staff reply has no question behind it; a question matters while its record still waits. */
const stillOpen = sql`(${chatMessages.asksMessageId} is null or exists (select 1 from draft_records d where d.message_id = ${chatMessages.asksMessageId} and d.status = 'NEEDS_INFO'))`;

/** The AI has not finished with this message yet. */
const inProgress = sql<boolean>`(${chatMessages.status} = 'WAITING' or ${inboundMessages.status} in ('QUEUED', 'PROCESSING'))`;

/** The chats as the clerk reads them. */
@Injectable()
export class ChatsQuery {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(InboxService) private readonly inbox: InboxService,
  ) {}

  async list() {
    const latest = this.db
      .selectDistinctOn([chatMessages.chatId], {
        chatId: chatMessages.chatId,
        text: sql<string | null>`coalesce(${chatMessages.text}, ${chatMessages.fileName})`.as('last_text'),
        sentAt: chatMessages.sentAt,
      })
      .from(chatMessages)
      .orderBy(chatMessages.chatId, desc(chatMessages.sentAt), desc(chatMessages.id))
      .as('latest');
    /** Questions a person has to send. */
    const held = this.db
      .select({ chatId: chatMessages.chatId, count: sql<number>`count(*)::int`.as('held_count') })
      .from(chatMessages)
      .where(and(inArray(chatMessages.status, ['HELD', 'FAILED']), stillOpen))
      .groupBy(chatMessages.chatId)
      .as('held');
    const working = this.db
      .selectDistinct({ chatId: chatMessages.chatId })
      .from(chatMessages)
      .leftJoin(inboundMessages, eq(inboundMessages.id, chatMessages.inboundMessageId))
      .where(inProgress)
      .as('working');
    return this.db
      .select({
        id: chats.id, name: chats.name, phone: chats.phone, autoAsk: chats.autoAsk,
        lastMessageAt: latest.sentAt, lastText: latest.text, held: sql<number>`coalesce(${held.count}, 0)`,
        working: sql<boolean>`${working.chatId} is not null`,
      })
      .from(chats)
      .innerJoin(latest, eq(latest.chatId, chats.id))
      .leftJoin(held, eq(held.chatId, chats.id))
      .leftJoin(working, eq(working.chatId, chats.id))
      .orderBy(desc(latest.sentAt))
      .limit(100);
  }

  async get(id: number) {
    const [chat] = await this.db.select({ id: chats.id, name: chats.name, phone: chats.phone, autoAsk: chats.autoAsk }).from(chats).where(eq(chats.id, id));
    const rows = await this.db
      .select({
        id: chatMessages.id, direction: chatMessages.direction, status: chatMessages.status, text: chatMessages.text, holdReason: chatMessages.holdReason,
        error: chatMessages.error, sentAt: chatMessages.sentAt, inboundMessageId: chatMessages.inboundMessageId, asksMessageId: chatMessages.asksMessageId,
        sentBy: staffUsers.name, open: sql<boolean>`${stillOpen}`, fileId: attachments.id, fileMime: chatMessages.fileMime,
        processing: inboundMessages.status,
      })
      .from(chatMessages)
      .leftJoin(staffUsers, eq(staffUsers.id, chatMessages.sentBy))
      .leftJoin(inboundMessages, eq(inboundMessages.id, chatMessages.inboundMessageId))
      .leftJoin(attachments, and(eq(attachments.messageId, chatMessages.inboundMessageId), eq(attachments.storageKey, chatMessages.fileKey)))
      .where(eq(chatMessages.chatId, id))
      .orderBy(desc(chatMessages.sentAt), desc(chatMessages.id))
      .limit(SHOWN_MESSAGES);
    if (!chat) throw new NotFoundException('Chat not found');

    const filed = [...new Set(rows.flatMap((row) => row.inboundMessageId ?? []))];
    const drafts = filed.length === 0 ? [] : await this.db
      .select({ id: draftRecords.id, messageId: draftRecords.messageId, department: draftRecords.department, status: draftRecords.status })
      .from(draftRecords)
      .where(and(
        inArray(draftRecords.messageId, filed),
        sql`${draftRecords.supersededBy} is null`,
      ))
      .orderBy(asc(draftRecords.id));
    const work = this.workOn(rows);
    const messages = rows.reverse().map(({ inboundMessageId, asksMessageId, processing, ...row }, index, all) => {
      // Texts filed together share their records, shown once under the last of them.
      const last = inboundMessageId !== null && all.findLastIndex((other) => other.inboundMessageId === inboundMessageId) === index;
      return {
        ...row,
        isQuestion: asksMessageId !== null,
        /** Why a message that is finished has no record. */
        noRecord: last && (processing === 'NO_ACTION' || processing === 'FAILED') ? processing : null,
        records: last ? drafts.filter((draft) => draft.messageId === inboundMessageId).map(({ id: draftId, department, status }) => ({ id: draftId, department, status })) : [],
      };
    });
    return { chat, messages, work };
  }

  private workOn(rows: { status: string; inboundMessageId: number | null; processing: string | null }[]): AgentWork[] {
    const running = new Set(rows.flatMap((row) => (row.processing === 'QUEUED' || row.processing === 'PROCESSING' ? row.inboundMessageId ?? [] : [])));
    const work = [...running].sort((a, b) => a - b).map((messageId): AgentWork => {
      const activity = this.inbox.liveActivity(messageId);
      return { phase: activity ? 'WORKING' : 'QUEUED', messageId, steps: activity?.steps ?? [] };
    });
    return rows.some((row) => row.status === 'WAITING') ? [...work, { phase: 'WAITING', messageId: null, steps: [] }] : work;
  }

  async requireChat(id: number) {
    const [row] = await this.db.select({ id: chats.id }).from(chats).where(eq(chats.id, id));
    if (!row) throw new NotFoundException('Chat not found');
  }
}
