import type {
  AgentWork, ChatMessageStatus, Department, HoldReason, MessageChannel, ProcessingStatus, RecordStatus, WhatsappState } from "@one-inbox/shared";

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
    supersededBy: number | null;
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
  /** What was said before this message, oldest first, for a record made from an answer. */
  earlier: {
    id: number;
    rawText: string | null;
    extractedText: string | null;
    question: string | null;
    attachments: { id: number; fileName: string | null; mimeType: string }[];
  }[];
  siblings: { id: number; department: Department; status: RecordStatus }[];
  /** Set for the clerk when the message came from WhatsApp. */
  chat: { id: number; question: { id: number; status: ChatMessageStatus; holdReason: HoldReason | null; sentAt: string } | null } | null;
}

export interface WhatsappStatus {
  state: WhatsappState;
  /** QR code as an image, for the clerk while a phone is being linked. */
  qr: string | null;
  phone: string | null;
  autoAsk: boolean;
}

export interface ChatRow {
  id: number;
  name: string | null;
  phone: string | null;
  autoAsk: boolean;
  lastMessageAt: string;
  lastText: string | null;
  /** Questions that a person has to send. */
  held: number;
  /** The AI is reading something from this chat now. */
  working: boolean;
}

export interface ChatEntry {
  id: number;
  direction: "IN" | "OUT";
  status: ChatMessageStatus;
  text: string | null;
  holdReason: HoldReason | null;
  error: string | null;
  sentAt: string;
  sentBy: string | null;
  isQuestion: boolean;
  /** False once the record behind a question no longer waits for an answer. */
  open: boolean;
  fileId: number | null;
  fileMime: string | null;
  noRecord: "NO_ACTION" | "FAILED" | null;
  records: { id: number; department: Department; status: RecordStatus }[];
}

export interface ChatDetail {
  chat: { id: number; name: string | null; phone: string | null; autoAsk: boolean };
  messages: ChatEntry[];
  /** What the AI is doing with this chat now, oldest first. */
  work: AgentWork[];
}

/** A message as the clerk sees it, including the ones that produced no record. */
export interface MessageRow {
  id: number;
  channel: MessageChannel;
  sender: string | null;
  senderName: string | null;
  rawText: string | null;
  extractedText: string | null;
  status: ProcessingStatus;
  flags: string[];
  agentNote: string | null;
  receivedAt: string;
}

export interface Stat {
  department: Department;
  status: RecordStatus;
  count: number;
}

export const errorText = (error: unknown) => (error instanceof ApiError ? error.message : "Could not reach the server. Check your connection and try again.");
