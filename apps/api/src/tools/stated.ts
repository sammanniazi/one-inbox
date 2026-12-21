import type { CreateDraftInput } from '@one-inbox/shared';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Database } from '../db/database.js';
import { inboundMessages } from '../db/schema/index.js';
import { ancestorsOf } from '../inbox/thread.js';

type Draft = z.infer<typeof CreateDraftInput>;
export interface Conversation {
  /** Everything the sender wrote or said in this thread, with Urdu digits as 0-9. */
  readonly text: string;
  readonly sender: string | null;
}

const PHONE = /(?:\+?92|0)?3\d{2}[\s-]?\d{7}/g;
const SIZE = /marl|kanal|size|مرل|کنال|سائز/i;
const MONEY = /\d\s*(?:lac|lakh|crore|cr\b|million|k\b|hazar|لاکھ|کروڑ|ہزار)|(?:lac|lakh|crore|لاکھ|کروڑ)|\d[\d,]{5,}/i;
const ASKS_PHONE = /number|phone|mobile|contact|rabta|raabta|نمبر|فون|موبائل|رابطہ/i;
const ASKS_NAME = /na+m|name|نام/i;
const ASKS_PRICE = /price|qee?mat|keemat|rate|amount|raqam|kitne|lac|lakh|قیمت|رقم|ریٹ|لاکھ/i;

const OPTIONAL_BOOKING_DETAIL = /token|instal+ment|qist|ٹوکن|قسط/i;

const latinDigits = (text: string) =>
  text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
/** The ten digits after 0 or +92, so every way of writing a number compares equal. */
const phoneKey = (text: string) => text.replaceAll(/\D/g, '').slice(-10);

export async function conversationOf(db: Database, messageId: number): Promise<Conversation> {
  const [message] = await db.select().from(inboundMessages).where(eq(inboundMessages.id, messageId));
  const turns = message ? [...(await ancestorsOf(db, message.parentId)), message] : [];
  return {
    text: latinDigits(turns.flatMap((turn) => [turn.rawText, turn.extractedText]).filter(Boolean).join('\n')),
    sender: message?.sender ?? null,
  };
}

const letters = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]/g, '');

/** Our plot list and payment records know more than the sender wrote; the record only repeats what they wrote. */
export function onlyStated(record: Draft['record'], conversation: Conversation): Draft['record'] {
  return record.department === 'FINANCE' ? onlyStatedPayment(record, conversation) : onlyStatedSize(record, conversation);
}

/** A reference number the sender never gave was copied from an earlier payment, and so were its bank and method. */
function onlyStatedPayment(record: Extract<Draft['record'], { department: 'FINANCE' }>, { text }: Conversation): Draft['record'] {
  const { reference_no, bank } = record.fields;
  const said = letters(text);
  if (reference_no === null || said.includes(letters(reference_no))) return record;
  const bankSaid = bank !== null && said.includes(letters(bank.split(' ')[0]));
  const copied = { reference_no: null, ...(!bankSaid && { bank: null, payment_method: null }) };
  return { ...record, fields: { ...record.fields, ...copied } };
}

function onlyStatedSize(record: Draft['record'], { text }: Conversation): Draft['record'] {
  if (!('size_marla' in record.fields) || record.fields.size_marla === null || SIZE.test(text)) return record;
  return { ...record, fields: { ...record.fields, size_marla: null } } as Draft['record'];
}

/** Required booking details the model took from somewhere other than the sender's words. */
export function unstatedProblems({ record }: Draft, { text, sender }: Conversation): string[] {
  if (record.department !== 'SALES') return [];
  const { client_phone, price_pkr } = record.fields;
  const said = (text.match(PHONE) ?? []).map(phoneKey);
  const problems: string[] = [];
  if (client_phone && sender && phoneKey(client_phone) === phoneKey(sender) && !said.includes(phoneKey(client_phone))) {
    problems.push("client_phone is the sender's own number, which they did not give as the client's. Set it to null and ask for the client's number.");
  }
  if (price_pkr !== null && !MONEY.test(text.replaceAll(PHONE, ' '))) {
    problems.push('The sender did not state a price. Set price_pkr to null and ask for it; do not copy it from find_plot.');
  }
  return problems;
}

/** The sender should be asked once, for everything required and nothing optional. */
export function unaskedProblems({ record, follow_up_question: question, question_reason: reason }: Draft, missing: string[]): string[] {
  if (question === null) return [];
  if (record.department === 'SALES' && reason !== 'contradiction' && OPTIONAL_BOOKING_DETAIL.test(question)) {
    return ['Token and installments are optional: take them out of follow_up_question.'];
  }
  const unasked = missing.filter((key) =>
    (key.endsWith('phone') && !ASKS_PHONE.test(question)) ||
    (key.endsWith('name') && !ASKS_NAME.test(question)) ||
    (key === 'price_pkr' && !ASKS_PRICE.test(question)));
  return unasked.length > 0 ? [`follow_up_question does not ask for ${unasked.join(' or ')}. Ask for every missing required field in one question: ${missing.join(', ')}.`] : [];
}
