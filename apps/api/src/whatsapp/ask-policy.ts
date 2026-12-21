import type { HoldReason } from '@one-inbox/shared';

export const MAX_QUESTIONS = 2;
export const MAX_QUESTIONS_PER_DAY = 6;
const MAX_AGE_MS = 24 * 3_600_000;

export interface AskInput {
  readonly question: string;
  /** Switched on for all chats and for this one. */
  readonly autoAsk: boolean;
  /** The message, or a draft made from it, looks like an attack. */
  readonly suspicious: boolean;
  /** Questions the AI already asked in this thread. */
  readonly askedInThread: number;
  readonly askedToday: number;
  readonly receivedAt: Date;
  readonly now: Date;
  /** Everything the sender said or is known by: messages, transcripts, profile name, number. */
  readonly senderText: string;
  /** Results of the lookups the agent made, from the tool trace. */
  readonly lookups: unknown;
}

/** Null when the AI may send the question by itself; otherwise why a person has to. */
export function reasonToHold(input: AskInput): HoldReason | null {
  if (input.suspicious) return 'POSSIBLE_ATTACK';
  if (!input.autoAsk) return 'AUTO_OFF';
  if (input.now.getTime() - input.receivedAt.getTime() > MAX_AGE_MS) return 'TOO_OLD';
  if (input.askedInThread >= MAX_QUESTIONS) return 'ASKED_ENOUGH';
  if (input.askedToday >= MAX_QUESTIONS_PER_DAY) return 'DAILY_LIMIT';
  if (revealsData(input.question, input.senderText, input.lookups)) return 'REVEALS_DATA';
  return null;
}

const UNIT = String.raw`(?:lac|lakh|crore|cr|k|hazar|hazaar|thousand|million|لاکھ|کروڑ|ہزار)`;
const HAS_URDU = /[؀-ۿ]/;

/**
 * Whether a question tells the sender something our records know and they did not say: an amount,
 * a number or a person's name. Anyone can write to this number, so the AI must not answer for the
 * database. It errs towards holding; staff can still send the question.
 */
export function revealsData(question: string, senderText: string, lookups: unknown): boolean {
  const said = new Set(numbersIn(senderText).map((n) => n.digits));
  if (numbersIn(question).some(({ digits, sensitive }) => sensitive && !said.has(digits))) return true;

  const saidWords = new Set(wordsIn(senderText));
  const unsaid = namesIn(lookups).filter((name) => !wordsIn(name).every((word) => saidWords.has(word)));
  // Our names are in English letters, so in an Urdu-script question they cannot be recognised.
  if (HAS_URDU.test(question)) return unsaid.length > 0;
  const asked = new Set(wordsIn(question));
  return unsaid.some((name) => wordsIn(name).some((word) => !saidWords.has(word) && asked.has(word)));
}

/** Numbers with three or more digits (amounts, plots, phones), and short ones with a unit such as "44 lac". */
function numbersIn(text: string): { digits: string; sensitive: boolean }[] {
  const latin = text.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  return [...latin.matchAll(new RegExp(String.raw`(\d[\d,.\-]*)(\s*${UNIT}(?![a-z]))?`, 'gi'))].map(([, number, unit]) => {
    const digits = number.replaceAll(/\D/g, '');
    return { digits, sensitive: digits.length >= 3 || Boolean(unit) };
  });
}

const wordsIn = (text: string) => text.toLowerCase().match(/[a-z]{3,}/g) ?? [];

/** Every value under a key such as name, owner_name or agent_name, at any depth. */
function namesIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(namesIn);
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, item]) => (typeof item === 'string' ? (/name|owner|dealer|agent/i.test(key) ? [item] : []) : namesIn(item)));
}
