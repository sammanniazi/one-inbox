import type { ChatMessage, LlmClient } from './llm.js';

/**
 * Hides bank account, IBAN, card and CNIC numbers before any text goes to the model provider.
 * The last four digits stay, so staff can still match a payment. Phone numbers, amounts, dates and
 * payment references stay readable, because the records need them.
 */
const DIGIT = '[0-9٠-٩۰-۹]';
const NOT_INSIDE_NUMBER = `(?<!${DIGIT}|\\*|${DIGIT}[-/])`;
const END = `(?!${DIGIT})`;
const ACCOUNT_WORD = 'a\\s?\\/\\s?c|acc(?:oun)?t|acc|khat[ae]|iban|card|cnic|shanakhti\\s*card|اکا?ؤنٹ|کھاتہ|کارڈ|شناختی\\s*کارڈ|آئی\\s*بین';
const NUMBER_WORD = 'no|num(?:ber)?|nmbr|#|نمبر';

const IBAN = /\bPK\d{2}[A-Z]{4}[0-9A-Z]{16}(?![0-9A-Z])|\bPK[\s-]?\d{2}[\s-]?[A-Z]{4}(?:[\s-]?\d){8,20}(?!\d)/gi;
const CARD = new RegExp(`${NOT_INSIDE_NUMBER}${DIGIT}{4}(?:[ -]${DIGIT}{4}){3}${END}`, 'g');
/** "account number: 123456", "A/C # 0102 0105 8943". Shorter than an unlabelled one, since the label says what it is. */
const LABELLED = new RegExp(
  `(?<![a-z])((?:${ACCOUNT_WORD})["'\\s_.:=-]*(?:(?:${NUMBER_WORD})["'\\s_.:#=-]*(?:(?:is|hai|ہے)[\\s:]*)?))(${DIGIT}(?:[ -]?${DIGIT}){4,23})${END}`,
  'gi',
);
const LONG = new RegExp(`${NOT_INSIDE_NUMBER}${DIGIT}(?:-?${DIGIT}){9,23}${END}`, 'g');

const REFERENCE_WORD = /(?:ref(?:erence)?|t(?:ra)?nx|txn|tid|trx|transaction|stan|voucher|receipt|slip|rrn|حوالہ|رسید|ٹرانزیکشن)[^0-9\n]{0,25}$/i;
const ACCOUNT_BEFORE = new RegExp(`(?:${ACCOUNT_WORD})[^0-9\\n]{0,25}$`, 'i');
const DATE_FIRST = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}-\d{1,2}-\d{4})/;
const MOBILE = /^(?:0|92|0092)?3\d{9}$/;
const LANDLINE = /^0\d{2,3}-\d{7,8}$/;

const latin = (text: string) =>
  text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
const isPhone = (number: string) => MOBILE.test(latin(number).replaceAll(/\D/g, '')) || (LANDLINE.test(latin(number)) && latin(number).replaceAll('-', '').length === 11);

function replaceNumbers(text: string, hide: (number: string) => string): string {
  return text
    .replace(IBAN, hide)
    .replace(CARD, hide)
    .replace(LABELLED, (all, label: string, number: string) => (isPhone(number) ? all : label + hide(number)))
    .replace(LONG, (number, offset: number, whole: string) => {
      const before = whole.slice(Math.max(0, offset - 40), offset);
      const isReference = REFERENCE_WORD.test(before) && !ACCOUNT_BEFORE.test(before);
      return isPhone(number) || isReference || DATE_FIRST.test(latin(number)) ? number : hide(number);
    });
}

const hidden = (number: string) => `****${latin(number).replaceAll(/[\s-]/g, '').slice(-4)}`;

export const maskBankDetails = (text: string): string => replaceNumbers(text, hidden);

/** Puts back what was hidden, when the model repeats a message the user typed and we need the original. */
export function unmaskBankDetails(masked: string, original: string): string {
  const numbers: string[] = [];
  replaceNumbers(original, (number) => {
    numbers.push(number);
    return hidden(number);
  });
  return masked.replace(/\*{4}[0-9A-Z]{4}/gi, (mask) => {
    const index = numbers.findIndex((number) => hidden(number) === mask);
    return index === -1 ? mask : numbers.splice(index, 1)[0];
  });
}

function maskMessage(message: ChatMessage): ChatMessage {
  switch (message.role) {
    case 'system':
    case 'tool':
      return { ...message, content: maskBankDetails(message.content) };
    case 'user':
      return {
        ...message,
        content: typeof message.content === 'string'
          ? maskBankDetails(message.content)
          : message.content.map((part) => (part.type === 'text' ? { ...part, text: maskBankDetails(part.text) } : part)),
      };
    case 'assistant':
      return {
        ...message,
        content: message.content === null ? null : maskBankDetails(message.content),
        toolCalls: message.toolCalls.map((call) => ({ ...call, arguments: maskBankDetails(call.arguments) })),
      };
  }
}

/** Every conversation with the model goes through this: the inbox agent, the copilot and their tool results. */
export const withMaskedBankDetails = (llm: LlmClient): LlmClient => ({
  model: llm.model,
  chat: (messages, tools, options) => llm.chat(messages.map(maskMessage), tools, options),
});
