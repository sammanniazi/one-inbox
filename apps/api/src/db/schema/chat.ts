import { CHAT_MESSAGE_STATUSES, HOLD_REASONS } from '@one-inbox/shared';
import { sql } from 'drizzle-orm';
import { bigint, boolean, check, index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';
import { createdAt, id, ref } from './columns.js';
import { inboundMessages } from './inbox.js';
import { staffUsers } from './staff.js';

export const chatDirection = pgEnum('chat_direction', ['IN', 'OUT']);
export const chatMessageStatus = pgEnum('chat_message_status', CHAT_MESSAGE_STATUSES);
export const holdReason = pgEnum('hold_reason', HOLD_REASONS);

/** One WhatsApp conversation with one person. Groups are never stored. */
export const chats = pgTable('chats', {
  id: id(),
  /** The address replies go to, exactly as WhatsApp gave it (a phone id or an opaque "lid"). */
  address: text().notNull().unique(),
  phone: text(),
  name: text(),
  /** Staff can stop the AI from asking questions in one chat. */
  autoAsk: boolean('auto_ask').notNull().default(true),
  lastMessageAt: timestamp('last_message_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: createdAt(),
}, (t) => [index('chats_last_message_idx').on(t.lastMessageAt)]);

/** Every message of a chat, both ways. What the agent works on is copied to inbound_messages. */
export const chatMessages = pgTable('chat_messages', {
  id: id(),
  chatId: ref('chat_id').notNull().references(() => chats.id),
  direction: chatDirection().notNull(),
  status: chatMessageStatus().notNull(),
  /** WhatsApp's id. Null while a question is held. */
  externalId: text('external_id'),
  text: text(),
  /** WhatsApp's id of the message this one quotes. */
  quotedId: text('quoted_id'),
  /** IN: a file that waits to be filed, already in storage. */
  fileKey: text('file_key'),
  fileName: text('file_name'),
  fileMime: text('file_mime'),
  fileSha256: text('file_sha256'),
  fileSize: bigint('file_size', { mode: 'number' }),
  /** IN: the inbound message it was filed as; several quick texts become one. */
  inboundMessageId: ref('inbound_message_id').references(() => inboundMessages.id),
  /** OUT: the inbound message this question is about. */
  asksMessageId: ref('asks_message_id').references(() => inboundMessages.id),
  /** OUT: how many questions the AI has asked in this thread, this one included. */
  askNumber: integer('ask_number'),
  holdReason: holdReason('hold_reason'),
  /** OUT: the staff member who sent it. Null when the AI did, or when it was typed on the phone itself. */
  sentBy: ref('sent_by').references(() => staffUsers.id),
  error: text(),
  sentAt: timestamp('sent_at', { withTimezone: true }).notNull().defaultNow(),
}, (t) => [
  // WhatsApp delivers some messages twice, e.g. after reconnecting.
  uniqueIndex('chat_messages_external_idx').on(t.chatId, t.externalId),
  // One question per message, however often the agent runs on it.
  uniqueIndex('chat_messages_asks_idx').on(t.asksMessageId).where(sql`${t.asksMessageId} is not null`),
  index('chat_messages_chat_idx').on(t.chatId, t.sentAt),
  index('chat_messages_sent_by_idx').on(t.sentBy),
  index('chat_messages_inbound_idx').on(t.inboundMessageId),
  index('chat_messages_waiting_idx').on(t.chatId).where(sql`${t.status} = 'WAITING'`),
  check('chat_messages_held_has_reason', sql`${t.status} <> 'HELD' or ${t.holdReason} is not null`),
]);

/** One row: the switch for all chats. */
export const chatSettings = pgTable('chat_settings', {
  id: integer().primaryKey().default(1),
  autoAsk: boolean('auto_ask').notNull().default(true),
}, (t) => [check('chat_settings_one_row', sql`${t.id} = 1`)]);
