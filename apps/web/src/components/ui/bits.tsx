import type { MessageChannel } from "@one-inbox/shared";
import { FileImage, Landmark, Mail, MessageCircle, Mic, ShieldAlert, TriangleAlert, type LucideIcon } from "lucide-react";
import { FLAG_LABELS, hasUrdu, sentenceCase } from "@/lib/format";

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

export function Logo({ className = "size-7" }: { className?: string }) {
  // Six plots on a map, one of them being worked on.
  return (
    <svg viewBox="0 0 28 28" className={className} aria-hidden>
      <rect width="28" height="28" rx="7" fill="var(--color-ink)" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={6 + (i % 3) * 5.75} y={8 + Math.floor(i / 3) * 6.5} width="4.5" height="5.25" rx="1" fill={i === 4 ? "#9d93f5" : "#fff"} />
      ))}
    </svg>
  );
}
