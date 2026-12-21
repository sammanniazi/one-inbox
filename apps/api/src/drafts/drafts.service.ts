import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { Department, type IntakeResult, missingRequiredFields, RECORD_SCHEMAS, RecordStatus } from '@one-inbox/shared';
import { and, desc, eq, ilike, inArray, isNotNull, or, sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import type { SessionUser } from '../auth/session.js';
import type { Database } from '../db/database.js';
import { approvedRecords, attachments, chatMessages, draftRecords, inboundMessages, plots, recordEvents, staffUsers } from '../db/schema/index.js';
import { InboxService } from '../inbox/inbox.service.js';
import { ancestorsOf, SUPERSEDED } from '../inbox/thread.js';

export const ListQuery = z.object({
  department: Department.optional(),
  status: z.union([RecordStatus, z.literal('OPEN')]).optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const UpdateBody = z.strictObject({
  department: Department.optional(),
  fields: z.record(z.string(), z.unknown()).optional(),
});

const OPEN: ('NEEDS_INFO' | 'PENDING_REVIEW')[] = ['NEEDS_INFO', 'PENDING_REVIEW'];

/**
 * The clerk sees every record. A department sees its own once they are complete: until then the
 * clerk is still gathering the details. Out-of-scope drafts look like 404s.
 */
function scope(user: SessionUser): SQL | undefined {
  if (!user.department) return undefined;
  return and(
    eq(draftRecords.department, user.department),
    sql`${draftRecords.status} <> 'NEEDS_INFO'`,
    sql`${draftRecords.rejectionReason} is distinct from ${SUPERSEDED}`,
  );
}

@Injectable()
export class DraftsService {
  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(InboxService) private readonly inbox: InboxService,
  ) {}

  async list(user: SessionUser, query: z.infer<typeof ListQuery>) {
    const search = query.q
      ? or(ilike(draftRecords.summary, `%${query.q}%`), ilike(inboundMessages.rawText, `%${query.q}%`), ilike(inboundMessages.sender, `%${query.q}%`), ilike(plots.code, `%${query.q}%`))
      : undefined;
    return this.db
      .select({
        id: draftRecords.id,
        department: draftRecords.department,
        status: draftRecords.status,
        summary: draftRecords.summary,
        confidence: draftRecords.confidence,
        flags: draftRecords.flags,
        followUpQuestion: draftRecords.followUpQuestion,
        createdAt: draftRecords.createdAt,
        plot: plots.code,
        messageId: inboundMessages.id,
        channel: inboundMessages.channel,
        sender: inboundMessages.sender,
        senderName: inboundMessages.senderName,
        receivedAt: inboundMessages.receivedAt,
      })
      .from(draftRecords)
      .innerJoin(inboundMessages, eq(inboundMessages.id, draftRecords.messageId))
      .leftJoin(plots, eq(plots.id, draftRecords.plotId))
      .where(and(scope(user), query.department ? eq(draftRecords.department, query.department) : undefined, query.status === 'OPEN' ? inArray(draftRecords.status, ['PENDING_REVIEW', 'NEEDS_INFO']) : query.status ? eq(draftRecords.status, query.status) : undefined, search))
      .orderBy(desc(draftRecords.createdAt))
      .limit(query.limit);
  }

  async get(user: SessionUser, id: number) {
    const [draft] = await this.db.select().from(draftRecords).where(and(eq(draftRecords.id, id), scope(user)));
    if (!draft) throw new NotFoundException('Draft not found');
    const [message] = await this.db.select().from(inboundMessages).where(eq(inboundMessages.id, draft.messageId));
    const files = await this.db
      .select({ id: attachments.id, fileName: attachments.fileName, mimeType: attachments.mimeType, sizeBytes: attachments.sizeBytes })
      .from(attachments)
      .where(eq(attachments.messageId, draft.messageId));
    const events = await this.db
      .select({ id: recordEvents.id, field: recordEvents.field, before: recordEvents.before, after: recordEvents.after, createdAt: recordEvents.createdAt, user: staffUsers.name })
      .from(recordEvents)
      .leftJoin(staffUsers, eq(staffUsers.id, recordEvents.userId))
      .where(eq(recordEvents.draftId, id))
      .orderBy(recordEvents.createdAt);
    const siblings = await this.db
      .select({ id: draftRecords.id, department: draftRecords.department, status: draftRecords.status })
      .from(draftRecords)
      .where(and(eq(draftRecords.messageId, draft.messageId), sql`${draftRecords.id} <> ${id}`));
    const earlier = await this.earlierTurns(draft.department, message.parentId);
    // WhatsApp is the clerk's; a department reads the exchange on the record itself.
    const chat = user.department ? null : await this.chatOf(draft.messageId);
    const [reviewer] = draft.reviewedBy
      ? await this.db.select({ name: staffUsers.name }).from(staffUsers).where(eq(staffUsers.id, draft.reviewedBy))
      : [];
    return {
      draft: { ...draft, missingFields: missingRequiredFields(draft.department, draft.fields), reviewer: reviewer?.name ?? null },
      message,
      earlier,
      attachments: files,
      events,
      siblings,
      chat,
    };
  }

  /** What was said before the message a record is made from, oldest first, with what we asked in between. */
  private async earlierTurns(department: Department, parentId: number | null) {
    const chain = await ancestorsOf(this.db, parentId);
    if (chain.length === 0) return [];
    const ids = chain.map((message) => message.id);
    const files = await this.db
      .select({ id: attachments.id, messageId: attachments.messageId, fileName: attachments.fileName, mimeType: attachments.mimeType })
      .from(attachments)
      .where(inArray(attachments.messageId, ids));
    const questions = await this.db
      .select({ messageId: draftRecords.messageId, text: draftRecords.followUpQuestion })
      .from(draftRecords)
      .where(and(inArray(draftRecords.messageId, ids), eq(draftRecords.department, department), isNotNull(draftRecords.followUpQuestion)));
    return chain.map(({ id, rawText, extractedText }) => ({
      id, rawText, extractedText,
      attachments: files.filter((file) => file.messageId === id),
      question: questions.find((question) => question.messageId === id)?.text ?? null,
    }));
  }

  /** The WhatsApp chat a message came from, and what became of the question about it. */
  private async chatOf(messageId: number) {
    const [source] = await this.db.select({ id: chatMessages.chatId }).from(chatMessages).where(eq(chatMessages.inboundMessageId, messageId)).limit(1);
    if (!source) return null;
    const [question] = await this.db
      .select({ id: chatMessages.id, status: chatMessages.status, holdReason: chatMessages.holdReason, sentAt: chatMessages.sentAt })
      .from(chatMessages)
      .where(eq(chatMessages.asksMessageId, messageId));
    return { id: source.id, question: question ?? null };
  }

  /**
   * Corrections. Every changed field is written to the append-only audit trail. What is complete goes
   * to its department; what is not goes to the clerk, who asks for the rest.
   */
  async update(user: SessionUser, id: number, body: z.infer<typeof UpdateBody>) {
    return this.db.transaction(async (tx) => {
      const [draft] = await tx.select().from(draftRecords).where(and(eq(draftRecords.id, id), scope(user))).for('update');
      if (!draft) throw new NotFoundException('Draft not found');
      if (!OPEN.includes(draft.status as (typeof OPEN)[number])) throw new ConflictException(`Draft is already ${draft.status}`);

      const department = body.department ?? draft.department;
      const schema = RECORD_SCHEMAS[department];
      // Re-routing keeps the fields both departments share and blanks the rest.
      const base = Object.fromEntries(Object.keys(schema.shape).map((key) => [key, draft.fields[key] ?? null]));
      const parsed = schema.safeParse({ ...base, ...(body.fields ?? {}) });
      if (!parsed.success) {
        throw new BadRequestException({
          message: 'Some fields are invalid',
          issues: parsed.error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
        });
      }
      const fields = parsed.data as Record<string, unknown>;
      const missing = missingRequiredFields(department, fields);
      const moved = department !== draft.department;
      if (user.department && !moved && missing.length > 0) {
        throw new BadRequestException({ message: `Fill in before saving: ${missing.join(', ')}`, missing });
      }
      const status = missing.length === 0 ? 'PENDING_REVIEW' : 'NEEDS_INFO';
      // Another department needs other details, so the old question no longer fits.
      const followUpQuestion = missing.length > 0 && (moved || !draft.followUpQuestion)
        ? `Please send us: ${missing.map((key) => key.replace(/_pkr$/, '').replaceAll('_', ' ')).join(', ')}.`
        : draft.followUpQuestion;

      const changes: { field: string; before: unknown; after: unknown }[] = [];
      if (moved) changes.push({ field: 'department', before: draft.department, after: department });
      for (const key of new Set([...Object.keys(draft.fields), ...Object.keys(fields)])) {
        const before = draft.fields[key] ?? null;
        const after = fields[key] ?? null;
        if (JSON.stringify(before) !== JSON.stringify(after)) changes.push({ field: `fields.${key}`, before, after });
      }
      if (status !== draft.status) changes.push({ field: 'status', before: draft.status, after: status });
      if (changes.length === 0) return { id, changed: 0, status };

      await tx.update(draftRecords).set({ department, fields, status, followUpQuestion }).where(eq(draftRecords.id, id));
      await tx.insert(recordEvents).values(changes.map((change) => ({ draftId: id, userId: user.id, ...change })));
      return { id, changed: changes.length, status };
    });
  }

  /** The only path to a final record: the record's own department, with every required field filled in. */
  async approve(user: SessionUser, id: number) {
    if (!user.department) throw new ForbiddenException('Only the department can approve a record');
    return this.db.transaction(async (tx) => {
      const [draft] = await tx.select().from(draftRecords).where(and(eq(draftRecords.id, id), scope(user))).for('update');
      if (!draft) throw new NotFoundException('Draft not found');
      if (!OPEN.includes(draft.status as (typeof OPEN)[number])) throw new ConflictException(`Draft is already ${draft.status}`);
      const missing = missingRequiredFields(draft.department, draft.fields);
      if (missing.length > 0) throw new BadRequestException({ message: `Fill in before approving: ${missing.join(', ')}`, missing });

      const now = new Date();
      await tx.update(draftRecords).set({ status: 'APPROVED', reviewedBy: user.id, reviewedAt: now }).where(eq(draftRecords.id, id));
      const [record] = await tx
        .insert(approvedRecords)
        .values({ draftId: id, department: draft.department, fields: draft.fields, approvedBy: user.id, approvedAt: now })
        .returning({ id: approvedRecords.id });
      await tx.insert(recordEvents).values({ draftId: id, userId: user.id, field: 'status', before: draft.status, after: 'APPROVED' });
      return { id, status: 'APPROVED' as const, approvedRecordId: record.id };
    });
  }

  /** A department rejects a record it was sent. The clerk can only close one that never got complete. */
  async reject(user: SessionUser, id: number, reason: string) {
    return this.db.transaction(async (tx) => {
      const [draft] = await tx.select().from(draftRecords).where(and(eq(draftRecords.id, id), scope(user))).for('update');
      if (!draft) throw new NotFoundException('Draft not found');
      if (!OPEN.includes(draft.status as (typeof OPEN)[number])) throw new ConflictException(`Draft is already ${draft.status}`);
      if (!user.department && draft.status !== 'NEEDS_INFO') throw new ForbiddenException('This record is with its department, which approves or rejects it');
      await tx
        .update(draftRecords)
        .set({ status: 'REJECTED', reviewedBy: user.id, reviewedAt: new Date(), rejectionReason: reason })
        .where(eq(draftRecords.id, id));
      await tx.insert(recordEvents).values({ draftId: id, userId: user.id, field: 'status', before: draft.status, after: 'REJECTED' });
      return { id, status: 'REJECTED' as const };
    });
  }

  /**
   * Staff paste the sender's answer to a follow-up question. It becomes a new message in the
   * same thread; the agent drafts again with both, and this draft is closed as superseded.
   */
  async answerFollowUp(user: SessionUser, id: number, answer: string) {
    const { draft, message } = await this.get(user, id);
    if (draft.status !== 'NEEDS_INFO') throw new ConflictException('Only drafts waiting for information take an answer');
    // Rejecting first locks the draft and re-checks its status, so a double submit cannot start two redrafts.
    await this.reject(user, id, SUPERSEDED);
    const created = await this.inbox.create({
      channel: message.channel,
      sender: message.sender,
      senderName: message.senderName,
      text: answer,
      parentId: message.id,
    });
    return { messageId: created.id };
  }

  /** What the agent made of a message, limited to the drafts this user may open. */
  async intakeResult(user: SessionUser, messageId: number): Promise<Omit<IntakeResult, 'steps'>> {
    const [message] = await this.db.select().from(inboundMessages).where(eq(inboundMessages.id, messageId));
    if (!message) throw new NotFoundException('Message not found');
    const all = await this.db
      .select({ id: draftRecords.id, department: draftRecords.department, status: draftRecords.status, summary: draftRecords.summary, question: draftRecords.followUpQuestion })
      .from(draftRecords)
      .where(eq(draftRecords.messageId, messageId))
      .orderBy(draftRecords.id);
    const visible = user.department ? all.filter((draft) => draft.department === user.department && draft.status !== 'NEEDS_INFO') : all;
    const outcome = message.status === 'DRAFTED' || message.status === 'NO_ACTION' ? message.status : 'FAILED';
    return {
      messageId, outcome, flags: message.flags, extractedText: message.extractedText, drafts: visible,
      routedElsewhere: all.length - visible.length,
      // The note can quote another department's records, so it is dropped when all drafts went elsewhere.
      note: all.length > 0 && visible.length === 0 ? null : message.agentNote,
    };
  }

  async stats(user: SessionUser) {
    const rows = await this.db
      .select({ department: draftRecords.department, status: draftRecords.status, count: sql<number>`count(*)::int` })
      .from(draftRecords)
      .where(scope(user))
      .groupBy(draftRecords.department, draftRecords.status);
    return rows;
  }

  async approved(user: SessionUser, department?: z.infer<typeof Department>) {
    const dept = user.department ?? department;
    return this.db
      .select({
        id: approvedRecords.id,
        draftId: approvedRecords.draftId,
        department: approvedRecords.department,
        fields: approvedRecords.fields,
        approvedAt: approvedRecords.approvedAt,
        approvedBy: staffUsers.name,
        summary: draftRecords.summary,
      })
      .from(approvedRecords)
      .innerJoin(draftRecords, eq(draftRecords.id, approvedRecords.draftId))
      .innerJoin(staffUsers, eq(staffUsers.id, approvedRecords.approvedBy))
      .where(dept ? eq(approvedRecords.department, dept) : undefined)
      .orderBy(desc(approvedRecords.approvedAt))
      .limit(200);
  }

  /** Whether the user may see a message (and its attachments). */
  async canSeeMessage(user: SessionUser, messageId: number): Promise<boolean> {
    if (!user.department) return true;
    // Also the messages its record answers: the photo may have come first and the name later.
    const [row] = await this.db
      .select({ id: draftRecords.id })
      .from(draftRecords)
      .where(and(scope(user), sql`${draftRecords.messageId} in (
        with recursive thread(id) as (
          select ${messageId}::bigint
          union select m.id from inbound_messages m join thread on m.parent_id = thread.id
        ) select id from thread)`))
      .limit(1);
    return Boolean(row);
  }

  messagesByIds(ids: number[]) {
    return ids.length ? this.db.select().from(inboundMessages).where(inArray(inboundMessages.id, ids)) : Promise.resolve([]);
  }
}
