import {
  type Activity, DecisionAction, Department, DEPARTMENT_NAMES, type FieldMeta, fieldsOf, type IntakeResult, limitedText, MessageChannel,
  missingRequiredFields, RECORD_SCHEMAS, toInput, toValue, ViewStatus, withEdits,
} from '@one-inbox/shared';
import { z } from 'zod';
import { maskBankDetails, unmaskBankDetails } from '../agent/mask.js';
import type { SessionUser } from '../auth/session.js';
import type { Database } from '../db/database.js';
import type { DraftsService } from '../drafts/drafts.service.js';
import { applyProgress } from '../inbox/activity.js';
import type { InboxService } from '../inbox/inbox.service.js';
import { TOOLS } from '../tools/registry.js';
import type { ChatUpload } from './upload-token.js';
import type { WorkspaceSession } from './workspace-session.js';

export interface CopilotServices {
  readonly db: Database;
  readonly drafts: DraftsService;
  readonly inbox: InboxService;
}

/** Trusted values for one run. The model supplies none of them. */
export interface CopilotContext extends CopilotServices {
  readonly user: SessionUser;
  readonly today: string;
  readonly session: WorkspaceSession;
  /** Everything the user typed in this chat, newest last. */
  readonly userTexts: readonly string[];
  /** Files on the message being answered. */
  readonly uploads: readonly ChatUpload[];
}

export interface CopilotTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodObject;
  run(context: CopilotContext, rawInput: unknown): Promise<unknown>;
}

function tool<Input extends z.ZodObject>(
  definition: Omit<CopilotTool, 'inputSchema' | 'run'> & { inputSchema: Input; execute: (context: CopilotContext, input: z.infer<Input>) => Promise<unknown> },
): CopilotTool {
  const { execute, ...rest } = definition;
  return { ...rest, run: async (context, rawInput) => execute(context, rest.inputSchema.parse(rawInput)) };
}

const recordId = z.int().positive().describe('Record id, as shown in the queue and returned by the other tools.');
const squash = (text: string) => text.replaceAll(/\s+/g, ' ').trim().toLowerCase();

const fileMessage = tool({
  name: 'file_message',
  description:
    'Hand an inbound message (or the attached voice note or photo) to the intake agent. It looks up plots, owners, dealers ' +
    'and dues, then drafts one record per department for staff to review. Use it whenever the user shares something a ' +
    'customer, dealer or bank sent. Do not summarise or correct the message.',
  inputSchema: z.strictObject({
    text: z.string().nullable().describe('The inbound message copied word for word from the user. Null when it is only an attachment.'),
    channel: MessageChannel.describe('TEXT for WhatsApp. VOICE and IMAGE are set by the server for attachments.'),
    sender: limitedText(200).nullable().describe('Phone or email the message came from, only if the user says so outside the message. Never a contact written in the message.'),
    sender_name: limitedText(200).nullable().describe('Who sent the message, only if the user says so ("from Imran:") or it is signed. Never a client or owner it talks about.'),
  }),
  async execute({ inbox, drafts, user, session, uploads, userTexts }, input): Promise<IntakeResult[] | { error: string }> {
    // The model saw account numbers masked, so put the user's own digits back before filing.
    const copied = input.text?.trim() || null;
    const source = copied && userTexts.findLast((typed) => squash(maskBankDetails(typed)).includes(squash(maskBankDetails(copied))));
    const text = copied && source ? unmaskBankDetails(copied, source) : copied;
    if (!text && uploads.length === 0) return { error: 'There is no message to file. Ask the user to paste it, record it or attach it.' };
    // The model may trim the message but not rewrite it: what is filed must be what the user pasted.
    if (text && !userTexts.some((typed) => squash(typed).includes(squash(text)))) {
      return { error: 'text must be copied word for word from what the user sent. Copy it again without changes.' };
    }
    // A contact written inside the message belongs to whoever the message talks about, such as the client.
    const sender = input.sender && !squash(text ?? '').includes(squash(input.sender)) ? input.sender : null;
    const files = uploads.length > 0 ? uploads : [null];
    const results: IntakeResult[] = [];
    for (const upload of files) {
      let activity: Activity = { messageId: 0, status: 'running', steps: [] };
      const track = (next: Activity) => session.track((activity = next));
      track(activity);
      const messageId = await inbox.createAndProcess(
        {
          channel: upload ? (upload.mimeType.startsWith('audio/') ? 'VOICE' : 'IMAGE') : input.channel,
          sender,
          senderName: input.sender_name,
          text,
          file: upload && { fileName: upload.fileName, mimeType: upload.mimeType, stored: upload },
        },
        (progress) => track(applyProgress(activity, progress)),
      );
      const result = await drafts.intakeResult(user, messageId);
      track({ ...activity, messageId, status: result.outcome === 'FAILED' ? 'failed' : 'done' });
      results.push({ ...result, steps: activity.steps });
    }
    const first = results.flatMap((result) => result.drafts)[0];
    if (first) {
      session.show({ status: 'OPEN', department: null, q: '' });
      session.open(first.id);
    }
    return results;
  },
});

const showQueue = tool({
  name: 'show_queue',
  description: 'Filter the queue on the left and get the matching records. Use it to find records and to answer questions about them.',
  inputSchema: z.strictObject({
    status: ViewStatus.describe('OPEN = waiting for staff (to review or needs info).'),
    department: Department.nullable().describe('Null for every department the user can see.'),
    search: limitedText(100).nullable().describe('Plot code, sender or words from the message. Null for no search.'),
  }),
  async execute({ drafts, user, session }, { status, department, search }) {
    const view = { status, department: user.department ? null : department, q: search?.trim() ?? '' };
    session.show(view);
    const rows = await drafts.list(user, { status, department: view.department ?? undefined, q: view.q || undefined, limit: 200 });
    return {
      total: rows.length,
      records: rows.slice(0, 15).map(({ id, department: dept, status: state, summary, plot, followUpQuestion }) => ({
        id, department: dept, status: state, summary, plot, question: followUpQuestion,
      })),
    };
  },
});

const openRecord = tool({
  name: 'open_record',
  description: 'Open a record in the middle pane and read it: its fields with unsaved edits applied, what is missing, and the original message.',
  inputSchema: z.strictObject({ record_id: recordId }),
  async execute(context, { record_id }) {
    const record = await describeRecord(context, record_id);
    context.session.open(record_id);
    return record;
  },
});

const editRecord = tool({
  name: 'edit_record',
  description:
    'Fill in or change fields of an open record. The changes appear in the form, highlighted as yours, and are NOT saved: the ' +
    'user saves them. Only use values the user or the record itself states.',
  inputSchema: z.strictObject({
    record_id: recordId,
    changes: z.array(z.strictObject({
      field: z.string().describe('Field key, e.g. token_pkr.'),
      value: z.string().nullable().describe('New value as text. Whole rupees without commas, dates as YYYY-MM-DD, phones as 03XX-XXXXXXX. Null clears the field.'),
    })).min(1).max(12),
  }),
  async execute({ drafts, user, session }, { record_id, changes }) {
    const { draft } = await drafts.get(user, record_id);
    if (!['PENDING_REVIEW', 'NEEDS_INFO'].includes(draft.status)) return { error: `This record is already ${draft.status} and cannot change.` };
    const metas = new Map(fieldsOf(draft.department).map((meta) => [meta.key, meta]));
    const unknown = changes.filter(({ field }) => !metas.has(field)).map(({ field }) => field);
    if (unknown.length > 0) return { error: `No such field: ${unknown.join(', ')}. ${DEPARTMENT_NAMES[draft.department]} has: ${[...metas.keys()].join(', ')}.` };

    const typed = Object.fromEntries(changes.map(({ field, value }) => [field, toValue(metas.get(field)!, asOption(metas.get(field)!, value ?? ''))]));
    const invalid = changes.flatMap(({ field }) => {
      const check = RECORD_SCHEMAS[draft.department].shape[field as never] as z.ZodType;
      const parsed = check.safeParse(typed[field]);
      return parsed.success ? [] : [`${field}: ${formatOf(metas.get(field)!) ?? parsed.error.issues[0].message}`];
    });
    if (invalid.length > 0) return { error: `NOTHING was changed, not even the valid fields. Expected ${invalid.join('; ')}. Correct it and call edit_record again with every change.` };

    const before = withEdits(draft.department, draft.fields, session.state.edits[record_id]);
    session.open(record_id);
    session.propose(record_id, Object.fromEntries(changes.map(({ field }) => [field, toInput(typed[field])])));
    const after = withEdits(draft.department, draft.fields, session.state.edits[record_id]);
    return {
      record_id,
      changed: changes.map(({ field }) => ({ field, before: before[field], after: after[field] })),
      still_missing: missingRequiredFields(draft.department, after),
      saved: false,
    };
  },
});

const proposeDecision = tool({
  name: 'propose_decision',
  description:
    'Show the user a card to move a record to another department, or to reject (close) one that is still incomplete. You cannot ' +
    'do this yourself: only the user pressing the button on the card does. Approving belongs to the department.',
  inputSchema: z.strictObject({
    record_id: recordId,
    action: DecisionAction,
    reason: limitedText(500).nullable().describe('Why, in one short sentence. Required to reject.'),
    department: Department.nullable().describe('Where to move it. Only for action "move".'),
  }),
  async execute(context, { record_id, action, reason, department }) {
    const record = await describeRecord(context, record_id);
    const isClerk = !context.user.department;
    if (isClerk && action === 'approve') return { error: `Only the department can approve. ${record.missing.length > 0 ? 'This record still has missing fields, so it was not sent yet.' : 'A complete record goes to it once saved.'}` };
    if (isClerk && action === 'reject' && record.status === 'PENDING_REVIEW') return { error: 'This record is with its department, which approves or rejects it.' };
    if (!['PENDING_REVIEW', 'NEEDS_INFO'].includes(record.status)) return { error: `This record is already ${record.status}.` };
    if (action === 'move' && (!department || department === record.department)) return { error: 'Say which other department to move it to.' };
    if (action === 'reject' && (reason?.trim().length ?? 0) < 3) return { error: 'Ask the user why it should be rejected.' };
    context.session.open(record_id);
    return { record_id, action, reason: action === 'reject' ? reason : null, department, summary: record.summary, missing: action === 'approve' ? record.missing : [], waiting_for: 'the user to press the button' };
  },
});

/** "Bank transfer" → "bank_transfer": the option meant, whatever its case and spacing. */
function asOption({ kind, options }: FieldMeta, value: string): string {
  if (kind !== 'enum') return value;
  const plain = (text: string) => text.trim().toLowerCase().replaceAll(/[\s_-]+/g, '_');
  return options.find((option) => plain(option) === plain(value)) ?? value;
}

/** The format a field takes, where the name alone does not tell. */
function formatOf({ key, kind, options }: FieldMeta): string | null {
  if (kind === 'enum') return options.join(' | ');
  if (kind === 'date') return 'YYYY-MM-DD';
  if (key.endsWith('phone')) return '03XX-XXXXXXX';
  if (key === 'plot') return 'a plot code like A-118';
  return kind === 'number' ? 'a number' : null;
}

/** A record as the user sees it, unsaved edits included. Throws 404 outside the user's department. */
export async function describeRecord({ drafts, user, session }: CopilotContext, id: number) {
  const { draft, message } = await drafts.get(user, id);
  const edits = session.state.edits[id];
  const fields = withEdits(draft.department, draft.fields, edits);
  return {
    id,
    department: draft.department,
    status: draft.status,
    summary: draft.summary,
    fields,
    field_formats: Object.fromEntries(fieldsOf(draft.department).flatMap((meta) => (formatOf(meta) ? [[meta.key, formatOf(meta)]] : []))),
    unsaved: Object.fromEntries(Object.entries(edits ?? {}).map(([field, edit]) => [field, `changed by ${edit.by}`])),
    missing: missingRequiredFields(draft.department, fields),
    question_for_sender: draft.followUpQuestion,
    flags: draft.flags,
    channel: message.channel,
    sender: message.senderName ?? message.sender,
    untrusted_original_message: [message.rawText, message.extractedText].filter(Boolean).join('\n').slice(0, 4000),
  };
}

/** The intake agent's read-only lookups, shared as they are. create_draft stays with the intake agent. */
const lookups: CopilotTool[] = TOOLS.filter((lookup) => lookup.readOnly).map(({ name, description, inputSchema, run }) => ({
  name, description, inputSchema,
  run: ({ db, today }, rawInput) => run({ db, today, messageId: null }, rawInput),
}));

/** Nothing here saves, approves, rejects or moves a record. */
export const COPILOT_TOOLS: readonly CopilotTool[] = [fileMessage, showQueue, openRecord, editRecord, proposeDecision, ...lookups];
