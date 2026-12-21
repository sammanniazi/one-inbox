"use client";

import { Department, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { Check } from "lucide-react";
import { useState } from "react";
import { fieldLabel } from "@/lib/format";
import { useWorkspace } from "@/lib/workspace";

interface Props {
  recordId: number;
  department: Department;
  missing: string[];
  unsaved: number;
}

/** With the copilot's card, the only place where a record becomes final. Always a person's click. */
export function DecisionBar({ recordId, department, missing, unsaved }: Props) {
  const { decide, save, discard } = useWorkspace();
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
              <span className="sr-only">Reason for rejecting</span>
              <input autoFocus value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Why is this rejected?" className="field" />
            </label>
            <button className="btn bg-alert text-white" disabled={busy || reason.trim().length < 3}>Reject record</button>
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
          <button type="button" className="btn-confirm" disabled={busy || missing.length > 0} onClick={() => void run(() => decide({ recordId, action: "approve" }))}>
            <Check className="size-4" aria-hidden /> {unsaved > 0 ? "Save and approve" : "Approve"}
          </button>
          {unsaved > 0 && (
            <>
              <button type="button" className="btn-quiet" disabled={busy} onClick={() => void run(save)}>Save</button>
              <button type="button" className="btn-text" disabled={busy} onClick={discard}>Discard</button>
            </>
          )}
          {missing.length > 0 && <p className="text-xs text-ask">Needs {missing.map((key) => fieldLabel(key).toLowerCase()).join(", ")}</p>}
          <div className="ml-auto flex">
            <button type="button" className="btn-text" aria-expanded={panel === "move"} onClick={() => setPanel(panel === "move" ? null : "move")}>Move</button>
            <button type="button" className="btn-text" aria-expanded={panel === "reject"} onClick={() => setPanel(panel === "reject" ? null : "reject")}>Reject</button>
          </div>
        </div>
      </div>
    </div>
  );
}
