import type { Department, HoldReason, RecordStatus } from "@one-inbox/shared";

const FIELD_LABELS: Record<string, string> = {
  size_marla: "Size (marla)",
  price_pkr: "Price",
  token_pkr: "Token",
  token_method: "Token paid by",
  installment_years: "Installment years",
  dealer_agent: "Dealer's agent",
  amount_pkr: "Amount",
  reference_no: "Reference no.",
  promise_amount_pkr: "Promised amount",
  budget_pkr: "Budget",
  budget_min_pkr: "Budget from",
  budget_max_pkr: "Budget to",
  since: "Going on since",
};

export const sentenceCase = (text: string) => text.toLowerCase().replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase());
export const fieldLabel = (key: string) => FIELD_LABELS[key] ?? sentenceCase(key);
export const optionLabel = (value: string) => (value === "NDC" ? "NDC" : sentenceCase(value));

export const STATUS_LABELS: Record<RecordStatus, string> = {
  NEEDS_INFO: "Waiting for an answer",
  PENDING_REVIEW: "Ready to review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const isOpen = (status: RecordStatus) => status === "PENDING_REVIEW" || status === "NEEDS_INFO";

export const FLAG_LABELS: Record<string, string> = {
  possible_injection: "Contains hidden instructions",
  possible_duplicate: "Possible duplicate",
  unverified_owner: "Owner not found in our records",
  unverified_dealer: "Dealer not found in our records",
  owner_mismatch: "Not the owner we have for this plot",
  name_mismatch: "Name differs from our records",
};

/** Why the AI left a question for a person to send. */
export const HOLD_LABELS: Record<HoldReason, string> = {
  AUTO_OFF: "Automatic questions are off",
  POSSIBLE_ATTACK: "The message contains hidden instructions, so check it before you answer",
  ASKED_ENOUGH: "The AI has already asked twice",
  REVEALS_DATA: "It mentions something from our records that the sender did not say",
  TOO_OLD: "The message is more than a day old",
  DAILY_LIMIT: "The AI has asked this person enough for today",
};

/** 4400000 → "44 lac", the way staff say it. */
export function inLac(value: number): string | null {
  const round = (n: number) => String(Number(n.toFixed(2)));
  if (value >= 10_000_000) return `${round(value / 10_000_000)} crore`;
  return value >= 100_000 ? `${round(value / 100_000)} lac` : null;
}

export const formatPkr = (value: number) => `Rs ${value.toLocaleString("en-PK")}`;

/** A field value as people read it, for changes and history. */
export function displayValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "empty";
  if (key.endsWith("_pkr") && Number.isFinite(Number(value))) return formatPkr(Number(value));
  return optionLike(value) ? optionLabel(String(value)) : String(value);
}
const optionLike = (value: unknown) => typeof value === "string" && /^[A-Z]+(_[A-Z]+)+$/.test(value);

export const hasUrdu = (text: string | null | undefined) => /[؀-ۿ]/.test(text ?? "");

export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short" });
}

export const dateTime = (iso: string) => new Date(iso).toLocaleString("en-PK", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export const parseJson = (text: string | undefined): unknown => {
  try {
    return JSON.parse(text ?? "");
  } catch {
    return null;
  }
};

export type { Department };
