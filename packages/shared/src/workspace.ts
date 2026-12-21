import { z } from 'zod';
import { Department, RecordStatus } from './enums.js';
import { fieldsOf, toInput, toValue } from './form.js';
import { limitedText } from './records.js';

/**
 * The state the web app and the copilot share. The web app owns it and sends it with every run;
 * the copilot answers with JSON Patch deltas. Nothing here is saved: edits are proposals until a
 * staff member saves or approves the record.
 */
export const COPILOT_AGENT_ID = 'default';

export const ViewStatus = z.enum(['OPEN', 'APPROVED', 'REJECTED']);
export type ViewStatus = z.infer<typeof ViewStatus>;

export const QueueView = z.strictObject({
  status: ViewStatus,
  department: Department.nullable(),
  q: limitedText(100),
});
export type QueueView = z.infer<typeof QueueView>;

export const EditAuthor = z.enum(['copilot', 'staff']);
/** An unsaved change to one field, as the form shows it. */
export const FieldEdit = z.strictObject({ value: limitedText(2000), by: EditAuthor });
export type FieldEdit = z.infer<typeof FieldEdit>;

export const ActivityStep = z.strictObject({
  id: z.string(),
  label: z.string(),
  detail: z.string().nullable(),
  status: z.enum(['running', 'done', 'failed']),
});
export type ActivityStep = z.infer<typeof ActivityStep>;

/** What the intake agent is doing right now, shown live while a message is read. */
export const Activity = z.strictObject({
  messageId: z.int(),
  status: z.enum(['running', 'done', 'failed']),
  steps: z.array(ActivityStep),
});
export type Activity = z.infer<typeof Activity>;

export const WorkspaceState = z.strictObject({
  view: QueueView,
  recordId: z.int().positive().nullable(),
  /** Record id → field → unsaved edit. Keyed by record, so switching records loses nothing. */
  edits: z.record(z.string(), z.record(z.string(), FieldEdit)),
  activity: Activity.nullable(),
});
export type WorkspaceState = z.infer<typeof WorkspaceState>;

export const INITIAL_WORKSPACE: WorkspaceState = {
  view: { status: 'OPEN', department: null, q: '' },
  recordId: null,
  edits: {},
  activity: null,
};

export type Fields = Record<string, unknown>;
export type RecordEdits = Readonly<Record<string, FieldEdit>>;

/** Saved fields with the unsaved edits on top, typed. */
export function withEdits(department: Department, saved: Fields, edits: RecordEdits | undefined): Fields {
  return Object.fromEntries(
    fieldsOf(department).map((meta) => [meta.key, edits?.[meta.key] ? toValue(meta, edits[meta.key].value) : (saved[meta.key] ?? null)]),
  );
}

/** Edits that still differ from what is saved. */
export function pendingEdits(department: Department, saved: Fields, edits: RecordEdits | undefined): Record<string, FieldEdit> {
  return Object.fromEntries(
    fieldsOf(department).flatMap((meta) => {
      const edit = edits?.[meta.key];
      return edit && toInput(toValue(meta, edit.value)) !== toInput(saved[meta.key]) ? [[meta.key, edit]] : [];
    }),
  );
}

export const DecisionAction = z.enum(['approve', 'reject', 'move']);
export type DecisionAction = z.infer<typeof DecisionAction>;

/** Tool results the web app renders as cards in the chat. */
export const DraftCard = z.strictObject({
  id: z.int(),
  department: Department,
  status: RecordStatus,
  summary: z.string().nullable(),
  question: z.string().nullable(),
});
export type DraftCard = z.infer<typeof DraftCard>;

export const IntakeResult = z.strictObject({
  messageId: z.int(),
  outcome: z.enum(['DRAFTED', 'NO_ACTION', 'FAILED']),
  note: z.string().nullable(),
  flags: z.array(z.string()),
  /** Text heard or read in the attachment. */
  extractedText: z.string().nullable(),
  steps: z.array(ActivityStep),
  drafts: z.array(DraftCard),
  /** Drafts that went to departments this user cannot open. */
  routedElsewhere: z.int(),
});
export type IntakeResult = z.infer<typeof IntakeResult>;
