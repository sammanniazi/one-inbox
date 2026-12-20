import { CHANNEL_LABELS, DEPARTMENT_SHORT, FLAG_LABELS, STATUS_LABELS, type Department, type MessageChannel, type RecordStatus } from "@/lib/api";

const STATUS_STYLES: Record<RecordStatus, string> = {
  NEEDS_INFO: "bg-amber-50 text-amber-800 ring-amber-200",
  PENDING_REVIEW: "bg-sky-50 text-sky-800 ring-sky-200",
  APPROVED: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  REJECTED: "bg-gray-100 text-gray-600 ring-gray-200",
};

const DEPT_STYLES: Record<Department, string> = {
  SALES: "bg-violet-50 text-violet-800",
  FINANCE: "bg-emerald-50 text-emerald-800",
  RECOVERY: "bg-orange-50 text-orange-800",
  CUSTOMER_SERVICE: "bg-rose-50 text-rose-800",
  MARKETING_LEADS: "bg-sky-50 text-sky-800",
  FILE_TRANSFER_POSSESSION: "bg-teal-50 text-teal-800",
};

const CHANNEL_ICONS: Record<MessageChannel, string> = { TEXT: "💬", VOICE: "🎙️", IMAGE: "🧾", SMS: "✉️", EMAIL: "📧" };

export function StatusBadge({ status }: { status: RecordStatus }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${STATUS_STYLES[status]}`}>{STATUS_LABELS[status]}</span>;
}

export function DeptBadge({ department }: { department: Department }) {
  return <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium ${DEPT_STYLES[department]}`}>{DEPARTMENT_SHORT[department]}</span>;
}

export function FlagBadge({ flag }: { flag: string }) {
  const danger = flag === "possible_injection";
  return (
    <span className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium ${danger ? "bg-red-50 text-red-700 ring-1 ring-red-200" : "bg-yellow-50 text-yellow-800"}`}>
      {danger ? "⚠" : "•"} {FLAG_LABELS[flag] ?? flag}
    </span>
  );
}

export function ChannelTag({ channel }: { channel: MessageChannel }) {
  return (
    <span className="inline-flex items-center gap-1 text-xs text-gray-500" title={CHANNEL_LABELS[channel]}>
      <span aria-hidden>{CHANNEL_ICONS[channel]}</span> {CHANNEL_LABELS[channel]}
    </span>
  );
}
