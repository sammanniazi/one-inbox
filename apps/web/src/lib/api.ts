import type { Department, MessageChannel, RecordStatus } from "@one-inbox/shared";

export type { Department, MessageChannel, RecordStatus };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly issues: { path: string; message: string }[] = [],
  ) {
    super(message);
  }
}

/** Calls the Nest API through the same-origin /api rewrite. */
export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    cache: "no-store",
    ...rest,
    headers: { ...(json !== undefined && { "Content-Type": "application/json" }), ...headers },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const message = Array.isArray(body?.message) ? body.message.join(", ") : (body?.message ?? res.statusText);
    throw new ApiError(res.status, message, body?.issues ?? []);
  }
  return body as T;
}

export interface SessionUser {
  id: number;
  email: string;
  name: string;
  role: "STAFF" | "ADMIN";
  department: Department | null;
}

export interface DraftRow {
  id: number;
  department: Department;
  status: RecordStatus;
  summary: string | null;
  confidence: number | null;
  flags: string[];
  followUpQuestion: string | null;
  createdAt: string;
  plot: string | null;
  messageId: number;
  channel: MessageChannel;
  sender: string | null;
  senderName: string | null;
  receivedAt: string;
}

export interface TraceEntry {
  step: number;
  tool: string;
  input: unknown;
  output?: unknown;
  error?: string;
  ms: number;
}

export interface DraftDetail {
  draft: {
    id: number;
    messageId: number;
    department: Department;
    status: RecordStatus;
    summary: string | null;
    fields: Record<string, unknown>;
    confidence: number | null;
    followUpQuestion: string | null;
    flags: string[];
    toolTrace: TraceEntry[];
    model: string | null;
    promptVersion: string | null;
    rejectionReason: string | null;
    reviewedAt: string | null;
    reviewer: string | null;
    missingFields: string[];
    createdAt: string;
  };
  message: {
    id: number;
    channel: MessageChannel;
    sender: string | null;
    senderName: string | null;
    rawText: string | null;
    extractedText: string | null;
    receivedAt: string;
    flags: string[];
    parentId: number | null;
    usage: { inputTokens?: number; outputTokens?: number; ms?: number; model?: string } | null;
  };
  attachments: { id: number; fileName: string | null; mimeType: string; sizeBytes: number }[];
  events: { id: number; field: string; before: unknown; after: unknown; createdAt: string; user: string | null }[];
  siblings: { id: number; department: Department; status: RecordStatus }[];
}

export const DEPARTMENT_LABELS: Record<Department, string> = {
  SALES: "Sales",
  FINANCE: "Finance",
  RECOVERY: "Recovery",
  CUSTOMER_SERVICE: "Customer Service & Complaints",
  MARKETING_LEADS: "Marketing & Leads",
  FILE_TRANSFER_POSSESSION: "File Transfer & Possession",
};

export const DEPARTMENT_SHORT: Record<Department, string> = {
  SALES: "Sales",
  FINANCE: "Finance",
  RECOVERY: "Recovery",
  CUSTOMER_SERVICE: "Complaints",
  MARKETING_LEADS: "Leads",
  FILE_TRANSFER_POSSESSION: "Transfer",
};

export const STATUS_LABELS: Record<RecordStatus, string> = {
  NEEDS_INFO: "Needs info",
  PENDING_REVIEW: "To review",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};

export const FLAG_LABELS: Record<string, string> = {
  possible_injection: "Hidden instructions",
  possible_duplicate: "Possible duplicate",
  unverified_owner: "Owner not verified",
  unverified_dealer: "Dealer not verified",
  owner_mismatch: "Owner ≠ plot owner",
  name_mismatch: "Name mismatch",
};

export const CHANNEL_LABELS: Record<MessageChannel, string> = {
  TEXT: "WhatsApp",
  VOICE: "Voice note",
  IMAGE: "Image",
  SMS: "SMS",
  EMAIL: "Email",
};

export const hasUrdu = (text: string | null | undefined) => /[؀-ۿ]/.test(text ?? "");

export function timeAgo(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString("en-PK", { day: "numeric", month: "short" });
}

export const humanize = (key: string) =>
  key.replace(/_pkr$/, "").replaceAll("_", " ").replace(/^\w/, (c) => c.toUpperCase()) + (key.endsWith("_pkr") ? " (PKR)" : "");

export const formatPkr = (value: unknown) => (typeof value === "number" ? `Rs ${value.toLocaleString("en-PK")}` : "—");
