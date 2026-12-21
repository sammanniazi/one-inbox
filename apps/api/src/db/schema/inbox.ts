import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import { bigint, check, customType, index, jsonb, numeric, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { createdAt, id, ref } from './columns.js';
import { department, messageChannel, processingStatus, recordStatus } from './enums.js';
import { customers, dealers, owners, plots } from './property.js';
import { staffUsers } from './staff.js';

export const inboundMessages = pgTable(
  'inbound_messages',
  {
    id: id(),
    channel: messageChannel().notNull(),
    /** Phone, email address or SMS short code, exactly as received. */
    sender: text(),
    senderName: text('sender_name'),
    /** Untrusted content: typed text, email body or voice transcript. */
    rawText: text('raw_text'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    /** Set when this message answers a follow-up question on an earlier one. */
    parentId: ref('parent_id').references((): AnyPgColumn => inboundMessages.id),
    /** Text read from attachments (voice transcript, image OCR). Untrusted, like raw_text. */
    extractedText: text('extracted_text'),
    status: processingStatus().notNull().default('QUEUED'),
    /** Server-side flags such as possible_injection, independent of the model. */
    flags: text().array().notNull().default(sql`'{}'`),
    /** Why the agent drafted nothing, or what went wrong. */
    agentNote: text('agent_note'),
    /** Tokens, latency and model of the agent run. */
    usage: jsonb().$type<Record<string, unknown>>(),
    processedAt: timestamp('processed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('inbound_messages_parent_idx').on(t.parentId),
    index('inbound_messages_status_idx').on(t.status),
    index('inbound_messages_received_idx').on(t.receivedAt),
    index('inbound_messages_sender_idx').on(t.sender),
  ],
);

export const attachments = pgTable(
  'attachments',
  {
    id: id(),
    messageId: ref('message_id').notNull().references(() => inboundMessages.id),
    storageKey: text('storage_key').notNull().unique(),
    fileName: text('file_name'),
    mimeType: text('mime_type').notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    sha256: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('attachments_message_idx').on(t.messageId),
    index('attachments_sha256_idx').on(t.sha256),
  ],
);

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array }>({
  dataType: () => 'bytea',
  fromDriver: (value) => Buffer.from(value),
});

/** Attachment bytes, when ATTACHMENT_STORE=db (hosts whose disk is wiped on restart). Keyed like attachments.storage_key. */
export const storedFiles = pgTable('stored_files', {
  key: text().primaryKey(),
  data: bytea().notNull(),
  createdAt: createdAt(),
});

/** Agent output. One message can produce several. */
export const draftRecords = pgTable(
  'draft_records',
  {
    id: id(),
    messageId: ref('message_id').notNull().references(() => inboundMessages.id),
    department: department().notNull(),
    status: recordStatus().notNull().default('PENDING_REVIEW'),
    summary: text(),
    /** Shape: RECORD_SCHEMAS[department] from @one-inbox/shared. */
    fields: jsonb().$type<Record<string, unknown>>().notNull(),
    confidence: numeric({ mode: 'number' }),
    followUpQuestion: text('follow_up_question'),
    flags: text().array().notNull().default(sql`'{}'`),
    toolTrace: jsonb('tool_trace').$type<unknown[]>().notNull().default([]),
    model: text(),
    promptVersion: text('prompt_version'),
    plotId: ref('plot_id').references(() => plots.id),
    ownerId: ref('owner_id').references(() => owners.id),
    dealerId: ref('dealer_id').references(() => dealers.id),
    customerId: ref('customer_id').references(() => customers.id),
    reviewedBy: ref('reviewed_by').references(() => staffUsers.id),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    rejectionReason: text('rejection_reason'),
    /** The newer draft that replaced this one after the sender answered. Set without a reviewer. */
    supersededBy: ref('superseded_by').references((): AnyPgColumn => draftRecords.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('draft_records_inbox_idx').on(t.department, t.status, t.createdAt),
    index('draft_records_message_idx').on(t.messageId),
    index('draft_records_plot_idx').on(t.plotId),
    index('draft_records_owner_idx').on(t.ownerId),
    index('draft_records_dealer_idx').on(t.dealerId),
    index('draft_records_customer_idx').on(t.customerId),
    index('draft_records_reviewed_by_idx').on(t.reviewedBy),
    index('draft_records_superseded_by_idx').on(t.supersededBy),
    check('draft_records_confidence_range', sql`${t.confidence} between 0 and 1`),
    check('draft_records_needs_info_has_question',
      sql`${t.status} <> 'NEEDS_INFO' or coalesce(trim(${t.followUpQuestion}), '') <> ''`),
    check('draft_records_decision_has_reviewer',
      sql`${t.status} not in ('APPROVED', 'REJECTED') or (${t.reviewedBy} is not null and ${t.reviewedAt} is not null)
        or (${t.status} = 'REJECTED' and ${t.supersededBy} is not null)`),
    check('draft_records_rejection_has_reason',
      sql`${t.status} <> 'REJECTED' or coalesce(trim(${t.rejectionReason}), '') <> ''`),
  ],
);

/** Audit trail, one row per changed field. Append-only (trigger). */
export const recordEvents = pgTable(
  'record_events',
  {
    id: id(),
    draftId: ref('draft_id').notNull().references(() => draftRecords.id),
    field: text().notNull(),
    before: jsonb(),
    after: jsonb(),
    /** Null when the agent made the change, e.g. after a follow-up answer. */
    userId: ref('user_id').references(() => staffUsers.id),
    createdAt: createdAt(),
  },
  (t) => [
    index('record_events_draft_idx').on(t.draftId, t.createdAt),
    index('record_events_user_idx').on(t.userId),
  ],
);

/** The final records. Written only by the approve endpoint; append-only (trigger). */
export const approvedRecords = pgTable(
  'approved_records',
  {
    id: id(),
    draftId: ref('draft_id').notNull().unique().references(() => draftRecords.id),
    department: department().notNull(),
    fields: jsonb().$type<Record<string, unknown>>().notNull(),
    approvedBy: ref('approved_by').notNull().references(() => staffUsers.id),
    approvedAt: timestamp('approved_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('approved_records_department_idx').on(t.department, t.approvedAt),
    index('approved_records_approved_by_idx').on(t.approvedBy),
  ],
);
