import { DEPARTMENT_NAMES } from "@one-inbox/shared";
import { TriangleAlert } from "lucide-react";
import { Channel } from "@/components/ui/bits";
import type { DraftRow } from "@/lib/api";
import { FLAG_LABELS, hasUrdu, timeAgo } from "@/lib/format";

interface Props {
  row: DraftRow;
  selected: boolean;
  unsaved: boolean;
  showDepartment: boolean;
  onOpen: () => void;
}

export function QueueRow({ row, selected, unsaved, showDepartment, onOpen }: Props) {
  const place = [showDepartment && DEPARTMENT_NAMES[row.department], row.plot].filter(Boolean).join(", ");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? "true" : undefined}
      className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors ${selected ? "border-copilot bg-surface shadow-lift" : "border-transparent hover:bg-surface"}`}
    >
      <span className="flex items-center gap-1.5 text-xs text-ink-3">
        <Channel channel={row.channel} iconOnly />
        <span className="truncate font-medium text-ink-2">{row.senderName ?? row.sender ?? "Unknown sender"}</span>
        <span className="ml-auto shrink-0">{timeAgo(row.receivedAt)}</span>
      </span>
      <span dir="auto" className={`mt-1 line-clamp-2 text-sm leading-snug ${hasUrdu(row.summary) ? "urdu" : ""}`}>{row.summary ?? "No summary"}</span>
      <span className="mt-1 flex items-center gap-2 text-xs text-ink-3">
        <span className="truncate">{place}</span>
        {unsaved && <span className="shrink-0 font-medium text-copilot">Unsaved</span>}
        {row.flags.length > 0 && (
          <span className="ml-auto shrink-0 text-ask" title={row.flags.map((flag) => FLAG_LABELS[flag] ?? flag).join(", ")}>
            <TriangleAlert className="size-3.5" aria-hidden />
            <span className="sr-only">Has warnings</span>
          </span>
        )}
      </span>
    </button>
  );
}
