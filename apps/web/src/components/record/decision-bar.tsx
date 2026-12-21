"use client";

import { Department, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { Check, SendHorizontal } from "lucide-react";
import { useState } from "react";
import { fieldLabel } from "@/lib/format";
import { useWorkspace } from "@/lib/workspace";

interface Props {
  recordId: number;
  department: Department;
  /** With its department. Until then the clerk is still gathering details. */
  complete: boolean;
  missing: string[];
  unsaved: number;
}

/** The only place where a record becomes final, always by a click in its own department. The clerk completes and sends. */
export function DecisionBar({ recordId, department, complete, missing, unsaved }: Props) {
  const { decide, save, send, discard, isClerk } = useWorkspace();
  const sending = isClerk && !complete;
  const mayReject = !isClerk || sending;
  const [panel, setPanel] = useState<"reject" | "move" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<boolean>) {
    setBusy(true);
    if (await work()) setPanel(null);
    setBusy(false);
  }

  return (
    <div className="border-t border-line bg-surface">
      <div className="mx-auto max-w-2xl px-5 py-3 sm:px-8">
        {panel === "reject" && (
          <form className="animate-arrive flex gap-2 pb-3" onSubmit={(e) => { e.preventDefault(); void run(() => decide({ recordId, action: "reject", reason })); }}>
            <label className="min-w-0 flex-1">
              <span className="sr-only">{isClerk ? "Reason for closing" : "Reason for rejecting"}</span>
              <input autoFocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder={isClerk ? "Why close it? For example, no answer" : "Why is this rejected?"} className="field" />
            </label>
            <button className="btn bg-alert text-white" disabled={busy || reason.trim().length < 3}>{isClerk ? "Close request" : "Reject record"}</button>
          </form>
        )}
        {panel === "move" && (
          <div className="animate-arrive flex flex-wrap gap-2 pb-3" role="group" aria-label="Move to">
            {Department.options.filter((other) => other !== department).map((other) => (
              <button key={other} type="button" disabled={busy} onClick={() => void run(() => decide({ recordId, action: "move", department: other }))} className="btn-quiet h-8 px-3 text-[13px]">
                {DEPARTMENT_NAMES[other]}
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          {!isClerk && (
            <button type="button" className="btn-confirm" disabled={busy || missing.length > 0} onClick={() => void run(() => decide({ recordId, action: "approve" }))}>
              <Check className="size-4" aria-hidden /> {unsaved > 0 ? "Save and approve" : "Approve"}
            </button>
          )}
          {sending && (
            <button type="button" className="btn bg-copilot text-white hover:bg-copilot-strong" disabled={busy || missing.length > 0} onClick={() => void run(send)}>
              <SendHorizontal className="size-4" aria-hidden /> Send to {DEPARTMENT_NAMES[department]}
            </button>
          )}
          {isClerk && complete && unsaved === 0 && <p className="text-sm text-ink-2">With {DEPARTMENT_NAMES[department]}, who will approve or reject it.</p>}
          {unsaved > 0 && (
            <>
              <button type="button" className="btn-quiet" disabled={busy || (!isClerk && missing.length > 0)} onClick={() => void run(save)}>Save</button>
              <button type="button" className="btn-text" disabled={busy} onClick={discard}>Discard</button>
            </>
          )}
          {missing.length > 0 && <p className="text-xs text-ask">Needs {missing.map((key) => fieldLabel(key).toLowerCase()).join(", ")}</p>}
          <div className="ml-auto flex">
            <button type="button" className="btn-text" aria-expanded={panel === "move"} onClick={() => setPanel(panel === "move" ? null : "move")}>Move</button>
            {mayReject && <button type="button" className="btn-text" aria-expanded={panel === "reject"} onClick={() => setPanel(panel === "reject" ? null : "reject")}>{isClerk ? "Close" : "Reject"}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
