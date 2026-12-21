import { CreateDraftInput, CreateDraftOutput, missingRequiredFields, type DraftFlag } from '@one-inbox/shared';
import { and, eq, gt, inArray, ne, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import type { Database } from '../db/database.js';
import { customers, dealers, draftRecords, owners, plots } from '../db/schema/index.js';
import { byName } from './matching.js';
import { conversationOf, onlyStated, unaskedProblems, unstatedProblems } from './stated.js';
import { defineTool } from './tool.js';

type Draft = z.infer<typeof CreateDraftInput>;
type PlotRow = { code: string; ownerId: number | null; status: string } | undefined;

export const createDraft = defineTool({
  name: 'create_draft',
  description:
    'Save one draft record for staff to review. This never approves or finalises anything. ' +
    'Call the lookup tools first and pass the ids they returned. Call it once per department the message concerns. ' +
    'Use null for anything the message does not state; if something required is missing or unclear, set follow_up_question. ' +
    'result "rejected" means nothing was saved: fix the listed problems and call it again.',
  inputSchema: CreateDraftInput,
  outputSchema: CreateDraftOutput,
  readOnly: false,
  async execute({ db, messageId }, proposed): Promise<z.input<typeof CreateDraftOutput>> {
    if (messageId === null) throw new Error('create_draft needs an inbound message to attach the draft to');

    const conversation = await conversationOf(db, messageId);
    const input: Draft = { ...proposed, record: onlyStated(proposed.record, conversation) };
    const { record, follow_up_question } = input;
    const missing = missingRequiredFields(record.department, record.fields);
    const [plot, people] = await Promise.all([loadPlot(db, input.plot_id), checkPeople(db, input)]);
    const problems = [...unstatedProblems(input, conversation), ...fieldProblems(input, missing), ...unaskedProblems(input, missing), ...questionProblems(input, missing, plot), ...plotProblems(input, plot), ...people.problems];
    if (problems.length > 0) {
      return { result: 'rejected', draft_id: null, status: null, flags: [], missing_fields: missing, problems };
    }

    // The model sometimes repeats a call that already worked. The same record twice is one record.
    const [same] = await db
      .select({ id: draftRecords.id, status: draftRecords.status, flags: draftRecords.flags })
      .from(draftRecords)
      .where(and(eq(draftRecords.messageId, messageId), eq(draftRecords.department, record.department), sql`${draftRecords.fields} = ${JSON.stringify(record.fields)}::jsonb`,
        sql`(${draftRecords.followUpQuestion}, ${draftRecords.plotId}, ${draftRecords.ownerId}, ${draftRecords.dealerId}, ${draftRecords.customerId}) is not distinct from
          (${follow_up_question}::text, ${input.plot_id}::bigint, ${input.owner_id}::bigint, ${input.dealer_id}::bigint, ${input.customer_id}::bigint)`))
      .limit(1);
    if (same && (same.status === 'NEEDS_INFO' || same.status === 'PENDING_REVIEW')) {
      return { result: 'created', draft_id: same.id, status: same.status, flags: same.flags as DraftFlag[], missing_fields: missing, problems: [] };
    }

    const status = follow_up_question === null ? 'PENDING_REVIEW' : 'NEEDS_INFO';
    const twins = await samePaymentDrafts(db, messageId, input);
    const flags = [...new Set([...input.flags, ...serverFlags(input, plot, people.namesMatch), ...(twins.length > 0 ? ['possible_duplicate' as const] : [])])];
    const [draft] = await db
      .insert(draftRecords)
      .values({
        messageId,
        department: record.department,
        status,
        summary: input.summary,
        fields: record.fields,
        confidence: input.confidence,
        followUpQuestion: follow_up_question,
        flags,
        plotId: input.plot_id,
        ownerId: input.owner_id,
        dealerId: input.dealer_id,
        customerId: input.customer_id,
      })
      .returning({ id: draftRecords.id });
    if (twins.length > 0) {
      // Flag the earlier drafts too, so whichever one staff open first shows the warning.
      await db
        .update(draftRecords)
        .set({ flags: sql`array(select distinct unnest(${draftRecords.flags} || array['possible_duplicate']))` })
        .where(inArray(draftRecords.id, twins));
    }
    return { result: 'created', draft_id: draft.id, status, flags, missing_fields: missing, problems: [] };
  },
});

const DUPLICATE_PAYMENT_DAYS = 14;

/**
 * The same payment often arrives twice: a voice note saying "I paid", then the deposit slip.
 * Another live or approved Finance draft from a different message, for the same plot and amount
 * in the last two weeks, is probably the same money.
 */
async function samePaymentDrafts(db: Database, messageId: number, { record, plot_id }: Draft): Promise<number[]> {
  const amount = (record.fields as { amount_pkr?: number | null }).amount_pkr;
  if (record.department !== 'FINANCE' || plot_id === null || amount == null) return [];
  const rows = await db
    .select({ id: draftRecords.id })
    .from(draftRecords)
    .where(
      and(
        eq(draftRecords.department, 'FINANCE'),
        eq(draftRecords.plotId, plot_id),
        ne(draftRecords.messageId, messageId),
        ne(draftRecords.status, 'REJECTED'),
        // Not the draft this one replaces, now that the sender has answered.
        sql`not (${draftRecords.status} = 'NEEDS_INFO' and ${draftRecords.messageId} = coalesce((select m.parent_id from inbound_messages m where m.id = ${messageId}), 0))`,
        sql`(${draftRecords.fields}->>'amount_pkr')::bigint = ${amount}`,
        gt(draftRecords.createdAt, new Date(Date.now() - DUPLICATE_PAYMENT_DAYS * 86_400_000)),
      ),
    );
  return rows.map((r) => r.id);
}

async function loadPlot(db: Database, plotId: number | null): Promise<PlotRow> {
  if (plotId === null) return undefined;
  const [plot] = await db
    .select({ code: plots.code, ownerId: plots.ownerId, status: plots.status })
    .from(plots)
    .where(eq(plots.id, plotId));
  return plot;
}

function fieldProblems({ follow_up_question }: Draft, missing: string[]): string[] {
  if (missing.length === 0 || follow_up_question !== null) return [];
  return [`Missing required fields: ${missing.join(', ')}. Ask the sender with follow_up_question; never guess.`];
}

/** A complete record goes straight to its department, so a question about optional details must not hold it back. */
function questionProblems({ record, follow_up_question, question_reason }: Draft, missing: string[], plot: PlotRow): string[] {
  if (follow_up_question === null) return [];
  const drop = 'If nothing else is unclear, set follow_up_question and question_reason to null and call create_draft again.';
  if (missing.length === 0 && (question_reason === null || question_reason === 'missing_details')) {
    return [`No required field is missing, and optional details are never asked for. ${drop}`];
  }
  if (missing.length === 0 && question_reason === 'not_available') {
    // Possession, transfer, payments and complaints are about plots that are already sold.
    if (record.department !== 'SALES') return [`A booked or sold plot is normal for ${record.department}. ${drop}`];
    if (plot?.status === 'AVAILABLE') return [`Plot ${plot.code} is AVAILABLE. ${drop}`];
  }
  return [];
}

function plotProblems({ record, plot_id, follow_up_question }: Draft, plot: PlotRow): string[] {
  // Undefined for departments whose records have no plot field.
  const code = 'plot' in record.fields ? record.fields.plot : undefined;
  if (plot_id !== null) {
    if (!plot) return [`plot_id ${plot_id} does not exist. Use the id returned by find_plot.`];
    return code !== undefined && code !== plot.code
      ? [`plot_id ${plot_id} is plot ${plot.code}, but fields.plot is ${code}.`]
      : [];
  }
  return code != null && follow_up_question === null
    ? [`Pass the plot_id of ${code} from find_plot, or set follow_up_question if it was not found.`]
    : [];
}

/** Checks that each id exists, and that its name is the one in the draft. */
async function checkPeople(db: Database, { record, owner_id, dealer_id, customer_id }: Draft) {
  const fields: Record<string, unknown> = record.fields;
  const check = async (
    key: string,
    table: typeof owners | typeof dealers | typeof customers,
    id: number | null,
    names: [AnyPgColumn, unknown][],
  ) => {
    if (id === null) return { problems: [], sameName: true };
    const matches = names.flatMap(([column, name]) =>
      typeof name === 'string' && name.trim() ? [byName(column, name.trim()).where] : [],
    );
    const [row] = await db
      .select({ sameName: sql<boolean>`${and(...matches) ?? sql`true`}` })
      .from(table)
      .where(eq(table.id, id));
    return row
      ? { problems: [], sameName: row.sameName }
      : { problems: [`${key} ${id} does not exist. Use an id returned by a lookup tool, or null.`], sameName: true };
  };
  const checks = await Promise.all([
    check('owner_id', owners, owner_id, [[owners.name, fields.owner_name]]),
    check('dealer_id', dealers, dealer_id, [
      [dealers.agencyName, fields.dealer],
      [dealers.agentName, fields.dealer_agent],
    ]),
    check('customer_id', customers, customer_id, []),
  ]);
  return {
    problems: checks.flatMap((result) => result.problems),
    namesMatch: checks.every((result) => result.sameName),
  };
}

/** Doubts the staff member should see; none of them blocks the draft. */
function serverFlags({ record, owner_id, dealer_id }: Draft, plot: PlotRow, namesMatch: boolean): DraftFlag[] {
  const fields: Record<string, unknown> = record.fields;
  const flags: DraftFlag[] = [];
  if (fields.owner_name != null && owner_id === null) flags.push('unverified_owner');
  if ((fields.dealer ?? fields.dealer_agent) != null && dealer_id === null) flags.push('unverified_dealer');
  if (plot && owner_id !== null && plot.ownerId !== owner_id) flags.push('owner_mismatch');
  if (!namesMatch) flags.push('name_mismatch');
  return flags;
}
