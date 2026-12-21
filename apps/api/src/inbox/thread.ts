import { and, eq, inArray, isNotNull, or, sql } from 'drizzle-orm';
import type { AgentMessage } from '../agent/agent.js';
import type { Database } from '../db/database.js';
import { draftRecords, inboundMessages } from '../db/schema/index.js';

export const SUPERSEDED = "Superseded by the sender's answer";
const MAX_TURNS = 6;

/** The messages an answer belongs to, oldest first: the original one, then each earlier answer. */
export async function ancestorsOf(db: Pick<Database, 'select'>, parentId: number | null) {
  const chain: (typeof inboundMessages.$inferSelect)[] = [];
  for (let id = parentId; id !== null && chain.length < MAX_TURNS; ) {
    const [message] = await db.select().from(inboundMessages).where(eq(inboundMessages.id, id));
    if (!message) break;
    chain.unshift(message);
    id = message.parentId;
  }
  return chain;
}

/** Everything the agent needs to understand an answer: the original message, earlier turns and the open question. */
export async function threadOf(db: Database, parentId: number | null): Promise<AgentMessage['thread']> {
  const chain = await ancestorsOf(db, parentId);
  if (chain.length === 0) return null;
  const drafts = await db
    .select({ messageId: draftRecords.messageId, department: draftRecords.department, question: draftRecords.followUpQuestion })
    .from(draftRecords)
    .where(and(
      inArray(draftRecords.messageId, chain.map((message) => message.id)),
      isNotNull(draftRecords.followUpQuestion),
      or(eq(draftRecords.status, 'NEEDS_INFO'), eq(draftRecords.rejectionReason, SUPERSEDED)),
    ))
    .orderBy(draftRecords.id);
  const questionOn = (id: number) => [...new Set(drafts.filter((draft) => draft.messageId === id).map((draft) => draft.question))].join('\n');

  const originalText = chain.map((message, index) => {
    const text = [message.rawText, message.extractedText].filter(Boolean).join('\n');
    return index === 0 ? text : `We asked: ${questionOn(chain[index - 1].id)}\nThey answered: ${text}`;
  }).join('\n');
  const last = chain[chain.length - 1].id;
  return {
    originalText,
    question: questionOn(last),
    waitingFor: [...new Set(drafts.filter((draft) => draft.messageId === last).map((draft) => draft.department))],
  };
}

/**
 * Closes the drafts that waited for an answer once the agent has drafted them again. Drafts a staff
 * member has edited stay open: their work is never closed by the agent.
 */
export async function supersedeAnswered(tx: Pick<Database, 'select' | 'update'>, parentId: number, newDraftIds: readonly number[]) {
  if (newDraftIds.length === 0) return;
  const fresh = await tx.select({ id: draftRecords.id, department: draftRecords.department }).from(draftRecords).where(inArray(draftRecords.id, [...newDraftIds]));
  for (const { id, department } of fresh) {
    await tx
      .update(draftRecords)
      .set({ status: 'REJECTED', rejectionReason: SUPERSEDED, supersededBy: id })
      .where(and(
        eq(draftRecords.messageId, parentId),
        eq(draftRecords.department, department),
        eq(draftRecords.status, 'NEEDS_INFO'),
        sql`not exists (select 1 from record_events e where e.draft_id = ${draftRecords.id})`,
      ));
  }
}
