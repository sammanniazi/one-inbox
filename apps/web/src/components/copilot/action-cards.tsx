"use client";

import { DecisionAction, Department, DEPARTMENT_NAMES, stepDetail, stepLabel } from "@one-inbox/shared";
import { ArrowRight, Check, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { displayValue, fieldLabel, parseJson } from "@/lib/format";
import { useRecordForm, useWorkspace } from "@/lib/workspace";

const EditResult = z.object({
  record_id: z.number(),
  changed: z.array(z.object({ field: z.string(), before: z.unknown(), after: z.unknown() })),
});

/** What the copilot changed in the form. The form shows the same edits, in the same violet. */
export function EditCard({ result }: { result: string | undefined }) {
  const parsed = EditResult.safeParse(parseJson(result));
  if (!parsed.success) return null;
  return (
    <ul className="animate-arrive space-y-1 rounded-xl bg-copilot-soft px-3 py-2.5 text-sm">
      {parsed.data.changed.map(({ field, before, after }) => (
        <li key={field} className="flex flex-wrap items-center gap-x-1.5">
          <span className="text-ink-2">{fieldLabel(field)}</span>
          <span className="text-ink-3 line-through decoration-ink-3/50">{displayValue(field, before)}</span>
          <ArrowRight className="size-3 text-copilot" aria-label="to" />
          <span className="font-medium text-copilot-strong">{displayValue(field, after)}</span>
        </li>
      ))}
    </ul>
  );
}

const Proposal = z.object({
  record_id: z.number(),
  action: DecisionAction,
  reason: z.string().nullable(),
  department: Department.nullable(),
  summary: z.string().nullable(),
  missing: z.array(z.string()),
});

const TITLES: Record<DecisionAction, string> = { approve: "Approve this record?", reject: "Reject this record?", move: "Move this record?" };
const OUTCOMES: Record<DecisionAction, string> = { approve: "You approved this record", reject: "You rejected this record", move: "You moved this record" };

/** The copilot can only ask. The button here is the person deciding. */
export function DecisionCard({ result }: { result: string | undefined }) {
  const { detail, decide, decided } = useWorkspace();
  const form = useRecordForm();
  const [state, setState] = useState<"open" | "busy" | "dismissed">("open");
  const parsed = Proposal.safeParse(parseJson(result));
  if (!parsed.success) return null;
  const { record_id: recordId, action, reason, department, summary } = parsed.data;

  const outcome = decided[recordId];
  if (outcome) return <p className="flex items-center gap-1.5 text-sm font-medium text-confirm"><Check className="size-4" aria-hidden />{OUTCOMES[outcome]}</p>;
  if (state === "dismissed") return <p className="text-sm text-ink-3">Left as it was.</p>;

  // The open form knows better than the proposal: staff may have filled the gap since.
  const live = detail?.draft.id === recordId ? form : null;
  const missing = action !== "approve" ? [] : (live?.missing ?? parsed.data.missing);
  const unsaved = action === "approve" && live ? Object.keys(live.pending).length : 0;
  const label = action === "move" && department ? `Move to ${DEPARTMENT_NAMES[department]}` : action === "reject" ? "Reject" : unsaved > 0 ? "Save and approve" : "Approve";

  async function confirm() {
    setState("busy");
    await decide({ recordId, action, reason, department });
    setState("open");
  }

  return (
    <div className="animate-arrive rounded-xl border border-line-strong bg-surface p-3.5 shadow-lift">
      <p className="text-sm font-semibold">{TITLES[action]}</p>
      <p dir="auto" className="mt-0.5 text-sm text-ink-2">{summary}</p>
      {reason && <p dir="auto" className="mt-1 text-sm">Reason: {reason}</p>}
      {unsaved > 0 && <p className="mt-2 text-xs text-copilot">Includes {unsaved} unsaved {unsaved === 1 ? "change" : "changes"}</p>}
      {missing.length > 0 && <p className="mt-2 text-xs text-ask">Needs {missing.map((key) => fieldLabel(key).toLowerCase()).join(", ")} first</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => void confirm()} disabled={state === "busy" || missing.length > 0} className={action === "reject" ? "btn bg-alert text-white" : "btn-confirm"}>{label}</button>
        <button type="button" onClick={() => setState("dismissed")} disabled={state === "busy"} className="btn-text">Not now</button>
      </div>
    </div>
  );
}

/** Any other tool: one quiet line saying what was checked and what came back. */
export function LookupLine({ name, input, result, done }: { name: string; input: unknown; result: string | undefined; done: boolean }) {
  const label = LABELS[name]?.(input as Record<string, unknown>) ?? stepLabel(name, input);
  const Icon = done ? Check : LoaderCircle;
  return (
    <p className="flex items-baseline gap-1.5 text-sm text-ink-3">
      <Icon className={`size-3.5 shrink-0 translate-y-0.5 text-copilot ${done ? "" : "animate-spin"}`} aria-hidden />
      <span>{label}{done && <span className="ml-1.5 text-xs">{detailOf(name, parseJson(result))}</span>}</span>
    </p>
  );
}

const LABELS: Record<string, (input: Record<string, unknown>) => string> = {
  show_queue: ({ search }) => (search ? `Search for ${String(search)}` : "Filter the queue"),
  open_record: () => "Open the record",
};

function detailOf(tool: string, output: unknown): string | null {
  if (output !== null && typeof output === "object" && "error" in output) return "Did not work";
  if (tool === "show_queue") {
    const total = (output as { total?: number } | null)?.total ?? 0;
    return total === 1 ? "1 record" : `${total} records`;
  }
  return stepDetail({ tool, output });
}
