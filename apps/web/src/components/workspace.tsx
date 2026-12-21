"use client";

import { FileText, Inbox, Sparkles, type LucideIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useState } from "react";
import { useWorkspace, WorkspaceProvider } from "@/lib/workspace";
import { AppHeader } from "./app-header";
import { QueuePane } from "./queue/queue-pane";
import { RecordPane } from "./record/record-pane";
import { Toast } from "./ui/toast";

// The chat library is the heaviest part of the page; the queue and the record should not wait for it.
const CopilotPane = dynamic(() => import("./copilot/copilot-pane").then((module) => module.CopilotPane), { ssr: false });

type Pane = "queue" | "record" | "copilot";
const TABS: { pane: Pane; label: string; icon: LucideIcon }[] = [
  { pane: "queue", label: "Queue", icon: Inbox },
  { pane: "record", label: "Record", icon: FileText },
  { pane: "copilot", label: "Copilot", icon: Sparkles },
];

export function Workspace() {
  return (
    <WorkspaceProvider>
      <Panes />
      <Toast />
    </WorkspaceProvider>
  );
}

/** Three panes side by side on a desk, one at a time on a phone. */
function Panes() {
  const { state } = useWorkspace();
  const [pane, setPane] = useState<Pane>("queue");
  const [shown, setShown] = useState(state.recordId);
  useShortcuts();

  // On a phone, choosing a record in the queue goes to it. From the copilot it stays put: the chat goes on.
  if (shown !== state.recordId) {
    setShown(state.recordId);
    if (pane === "queue" && state.recordId !== null) setPane("record");
  }

  const visible = (name: Pane) => (pane === name ? "" : "max-lg:hidden");
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader />
      <main className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] lg:grid-cols-[18.5rem_minmax(0,1fr)_23rem] 2xl:grid-cols-[21rem_minmax(0,1fr)_28rem]">
        <Column className={visible("queue")}><QueuePane /></Column>
        <Column className={`bg-surface lg:border-x lg:border-line ${visible("record")}`}><RecordPane /></Column>
        <Column className={visible("copilot")}><CopilotPane /></Column>
      </main>
      <nav aria-label="Panes" className="flex border-t border-line bg-surface lg:hidden">
        {TABS.map(({ pane: name, label, icon: Icon }) => (
          <button key={name} type="button" aria-pressed={pane === name} onClick={() => setPane(name)} className={`flex flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-xs font-medium ${pane === name ? "text-copilot" : "text-ink-3"}`}>
            <Icon className="size-5" aria-hidden />{label}
          </button>
        ))}
      </nav>
    </div>
  );
}

const Column = ({ className, children }: { className: string; children: ReactNode }) => <div className={`relative min-h-0 min-w-0 overflow-hidden ${className}`}>{children}</div>;

/** J and K walk the queue, / jumps to the copilot. */
function useShortcuts() {
  const { rows, state, open } = useWorkspace();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest("input, textarea, select")) return;
      if (event.key === "/") {
        event.preventDefault();
        document.getElementById("copilot-input")?.focus();
        return;
      }
      const step = { j: 1, k: -1 }[event.key];
      if (!step || !rows?.length) return;
      const ordered = [...rows.filter((row) => row.status !== "NEEDS_INFO"), ...rows.filter((row) => row.status === "NEEDS_INFO")];
      const index = ordered.findIndex((row) => row.id === state.recordId);
      open(ordered[Math.min(Math.max(index + step, 0), ordered.length - 1)].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, state.recordId, open]);
}
