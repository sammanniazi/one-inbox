import type { MessageChannel, RecordStatus } from "@one-inbox/shared";
import { FileImage, Landmark, Mail, MessageCircle, Mic, ShieldAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import { FLAG_LABELS, hasUrdu, sentenceCase, STATUS_LABELS } from "@/lib/format";

const CHANNELS: Record<MessageChannel, { label: string; icon: LucideIcon }> = {
  TEXT: { label: "WhatsApp", icon: MessageCircle },
  VOICE: { label: "Voice note", icon: Mic },
  IMAGE: { label: "Photo", icon: FileImage },
  SMS: { label: "Bank SMS", icon: Landmark },
  EMAIL: { label: "Email", icon: Mail },
};

export function Channel({ channel, iconOnly = false }: { channel: MessageChannel; iconOnly?: boolean }) {
  const { label, icon: Icon } = CHANNELS[channel];
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5" title={label}>
      <Icon className="size-3.5" aria-hidden />
      <span className={iconOnly ? "sr-only" : ""}>{label}</span>
    </span>
  );
}

export function Flag({ flag }: { flag: string }) {
  const danger = flag === "possible_injection";
  const Icon = danger ? ShieldAlert : TriangleAlert;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium ${danger ? "bg-alert-soft text-alert" : "bg-ask-soft text-ask"}`}>
      <Icon className="size-3.5" aria-hidden />
      {FLAG_LABELS[flag] ?? sentenceCase(flag)}
    </span>
  );
}

/** Text written by people: right-to-left and Nastaliq when it is Urdu. */
export function Written({ text, className = "" }: { text: string; className?: string }) {
  return (
    <p dir="auto" className={`break-words whitespace-pre-wrap ${className} ${hasUrdu(text) ? "urdu" : ""}`}>
      {text}
    </p>
  );
}

const PILLS: Record<RecordStatus, string> = {
  PENDING_REVIEW: "bg-copilot-soft text-copilot-strong",
  NEEDS_INFO: "bg-ask-soft text-ask",
  APPROVED: "bg-confirm-soft text-confirm-strong",
  REJECTED: "bg-canvas text-ink-2",
};

export const StatusPill = ({ status }: { status: RecordStatus }) => (
  <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${PILLS[status]}`}>{STATUS_LABELS[status]}</span>
);
