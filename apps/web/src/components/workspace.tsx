"use client";

import { FileText, Inbox, Sparkles, type LucideIcon } from "lucide-react";
import dynamic from "next/dynamic";
import { type KeyboardEvent as ReactKeyboardEvent, type ReactNode, useEffect, useState } from "react";
import { useWorkspace, WorkspaceProvider } from "@/lib/workspace";
import { AppHeader } from "./app-header";
import { ChatPane } from "./chat/chat-pane";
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

/** Queue and record side by side on a desk, with the copilot when it is asked for. One pane at a time on a phone. */
function Panes() {
  const { state, chatId, isClerk, copilotOpen, setCopilotOpen } = useWorkspace();
  const [pane, setPane] = useState<Pane>("queue");
  const target = chatId ? `chat-${chatId}` : state.recordId;
  const [shown, setShown] = useState(target);
  // Loaded when first opened, then only hidden: closing the panel keeps the conversation and any work in progress.
  const [started, setStarted] = useState(false);
  if (!started && (copilotOpen || pane === "copilot")) setStarted(true);
  useShortcuts();

  useEffect(() => {
    if (copilotOpen) document.getElementById("copilot-input")?.focus();
  }, [copilotOpen]);

  function closeOnEscape(event: ReactKeyboardEvent) {
    if (event.key !== "Escape" || event.nativeEvent.isComposing || !copilotOpen) return;
    setCopilotOpen(false);
    document.getElementById("copilot-toggle")?.focus();
  }

  // On a phone, choosing a record in the queue goes to it. From the copilot it stays put: the chat goes on.
  if (shown !== target) {
    setShown(target);
    if (pane === "queue" && target !== null) setPane("record");
  }

  const visible = (name: Pane) => (pane === name ? "" : "max-lg:hidden");
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader />
      <main className={`grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)] ${copilotOpen ? "lg:grid-cols-[18.5rem_minmax(0,1fr)_23rem] 2xl:grid-cols-[21rem_minmax(0,1fr)_28rem]" : "lg:grid-cols-[18.5rem_minmax(0,1fr)] 2xl:grid-cols-[21rem_minmax(0,1fr)]"}`}>
        <Column className={visible("queue")}><QueuePane /></Column>
        <Column className={`bg-surface lg:border-x lg:border-line ${visible("record")}`}>{chatId ? <ChatPane key={chatId} chatId={chatId} /> : <RecordPane />}</Column>
        {isClerk && <div id="copilot-panel" onKeyDown={closeOnEscape} className={`relative min-h-0 min-w-0 overflow-hidden ${visible("copilot")} ${copilotOpen ? "" : "lg:hidden"}`}>{started && <CopilotPane />}</div>}
      </main>
      <nav aria-label="Panes" className="flex border-t border-line bg-surface lg:hidden">
        {TABS.filter((tab) => isClerk || tab.pane !== "copilot").map(({ pane: name, label, icon: Icon }) => (
          <button key={name} type="button" aria-pressed={pane === name} onClick={() => setPane(name)} className={`flex flex-1 cursor-pointer flex-col items-center gap-0.5 py-2 text-xs font-medium ${pane === name ? "text-copilot" : "text-ink-3"}`}>
            <Icon className="size-5" aria-hidden />{label}
          </button>
        ))}
      </nav>
    </div>
  );
}

const Column = ({ className, children }: { className: string; children: ReactNode }) => <div className={`relative min-h-0 min-w-0 overflow-hidden ${className}`}>{children}</div>;

/** J and K walk the queue, / opens the copilot for the clerk. */
function useShortcuts() {
  const { rows, state, open, isClerk, setCopilotOpen } = useWorkspace();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.ctrlKey || event.metaKey || event.altKey || target.closest("input, textarea, select")) return;
      if (event.key === "/" && isClerk) {
        event.preventDefault();
        setCopilotOpen(true);
        document.getElementById("copilot-input")?.focus();
        return;
      }
      const step = { j: 1, k: -1 }[event.key];
      if (!step || !rows?.length) return;
      // In the order the queue shows them: the clerk's own work comes first.
      const [asking, complete] = [rows.filter((row) => row.status === "NEEDS_INFO"), rows.filter((row) => row.status !== "NEEDS_INFO")];
      const ordered = isClerk ? [...asking, ...complete] : complete;
      const index = ordered.findIndex((row) => row.id === state.recordId);
      open(ordered[Math.min(Math.max(index + step, 0), ordered.length - 1)].id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, state.recordId, open, isClerk, setCopilotOpen]);
}
