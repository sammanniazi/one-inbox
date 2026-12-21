"use client";

import { CopilotChatConfigurationProvider, CopilotChatMessageView, CopilotKitProvider } from "@copilotkit/react-core/v2";
import { COPILOT_AGENT_ID, DEPARTMENT_NAMES } from "@one-inbox/shared";
import { Eye, RotateCcw, Sparkles, SquarePen, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useAiStatus } from "@/lib/use-ai-status";
import { useCopilot } from "@/lib/use-copilot";
import { useRecordForm, useWorkspace } from "@/lib/workspace";
import { Composer } from "./composer";
import { Starters } from "./starters";
import { useToolViews } from "./tool-views";
import { UserMessage } from "./user-message";

export function CopilotPane() {
  const ai = useAiStatus();
  const [chat, setChat] = useState(0);
  if (ai === "checking") return null;
  if (ai === "off") return <CopilotOff />;
  return (
    // A new key is a new chat: fresh messages and a fresh thread. The workspace state stays.
    <CopilotKitProvider key={chat} runtimeUrl="/api/copilotkit" credentials="same-origin" enableInspector={false} showIntelligenceIndicator={false}>
      <CopilotChatConfigurationProvider agentId={COPILOT_AGENT_ID}>
        <Conversation onNewChat={() => setChat((n) => n + 1)} />
      </CopilotChatConfigurationProvider>
    </CopilotKitProvider>
  );
}

function Conversation({ onNewChat }: { onNewChat: () => void }) {
  useToolViews();
  const { messages, running, error, send, stop, retry } = useCopilot();
  const thread = useRef<HTMLDivElement>(null);
  const empty = messages.length === 0;

  // Follows the conversation as it grows, unless the reader has scrolled up to look at something.
  useEffect(() => {
    const content = thread.current;
    const scroller = content?.parentElement;
    if (!content || !scroller) return;
    let following = true;
    const onScroll = () => { following = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80; };
    const observer = new ResizeObserver(() => { if (following) scroller.scrollTop = scroller.scrollHeight; });
    observer.observe(content);
    observer.observe(scroller);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => { observer.disconnect(); scroller.removeEventListener("scroll", onScroll); };
  }, []);

  // Sending always returns to the newest message.
  useEffect(() => {
    if (running) thread.current?.parentElement?.scrollTo({ top: thread.current.scrollHeight });
  }, [running]);

  return (
    <section aria-label="Copilot" className="flex h-full min-h-0 flex-col">
      <PaneHeader>
        {!empty && (
          <button type="button" disabled={running} onClick={onNewChat} className="icon-btn hover:bg-surface" title="New chat" aria-label="New chat"><SquarePen className="size-4" aria-hidden /></button>
        )}
      </PaneHeader>
      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-5">
        <div ref={thread} className="flex min-h-full flex-col pb-4">
          {empty ? (
            <div className="mt-auto pt-6"><Starters onSend={send} /></div>
          ) : (
            <div data-copilotkit>
              <CopilotChatMessageView
                className="copilot-messages" messages={messages} isRunning={running} toolCallDisplay="separate"
                userMessage={UserMessage as never} assistantMessage={{ toolbarVisible: false }} cursor={Thinking as never}
              />
            </div>
          )}
          {error && !running && (
            <div role="alert" className="mt-4 rounded-xl bg-alert-soft p-3 text-sm text-alert">
              <p>That did not go through. {error}</p>
              <button type="button" onClick={() => void retry()} className="mt-1.5 inline-flex cursor-pointer items-center gap-1.5 font-medium underline-offset-2 hover:underline"><RotateCcw className="size-3.5" aria-hidden />Try again</button>
            </div>
          )}
        </div>
      </div>
      <div className="px-3 pb-3">
        <Looking running={running} onAsk={(text) => send(text)} />
        <Composer running={running} onSend={send} onStop={stop} />
      </div>
    </section>
  );
}

function PaneHeader({ children }: { children?: ReactNode }) {
  const { setCopilotOpen } = useWorkspace();
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 pr-3 pl-5">
      <Sparkles className="size-4 text-copilot" aria-hidden />
      <h2 className="mr-auto text-sm font-semibold">Copilot</h2>
      {children}
      <button type="button" onClick={() => setCopilotOpen(false)} className="icon-btn hover:bg-surface max-lg:hidden" title="Close" aria-label="Close the copilot"><X className="size-4" aria-hidden /></button>
    </header>
  );
}

/** The gap before the first word. Intake shows its own steps, which say more. */
function Thinking() {
  const { state } = useWorkspace();
  if (state.activity?.status === "running") return null;
  return (
    <p role="status" className="flex items-center gap-1" aria-label="Thinking">
      {[0, 160, 320].map((delay) => <span key={delay} className="size-1.5 animate-pulse rounded-full bg-copilot" style={{ animationDelay: `${delay}ms` }} />)}
    </p>
  );
}

/** What the copilot can see right now, and the next thing worth asking about it. */
function Looking({ running, onAsk }: { running: boolean; onAsk: (text: string) => void }) {
  const { detail } = useWorkspace();
  const form = useRecordForm();
  if (!detail || !form) return null;
  const { draft } = detail;
  const plot = typeof form.values.plot === "string" ? form.values.plot : null;
  const unsaved = Object.keys(form.pending).length;
  const asks = [
    form.open && form.missing.length > 0 && "What is missing?",
    plot && `What does ${plot} owe?`,
  ].filter((ask) => typeof ask === "string");

  return (
    <div className="px-2 pb-2">
      <p className="flex items-center gap-1.5 text-xs text-ink-3">
        <Eye className="size-3.5" aria-hidden />
        <span className="truncate">Sees {DEPARTMENT_NAMES[draft.department]}{plot && `, ${plot}`}{unsaved > 0 && <span className="text-copilot"> with {unsaved} unsaved {unsaved === 1 ? "change" : "changes"}</span>}</span>
      </p>
      {!running && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {asks.map((ask) => <button key={ask} type="button" onClick={() => onAsk(ask)} className="cursor-pointer rounded-full border border-copilot-line px-3 py-1 text-[13px] text-copilot-strong transition-colors hover:bg-copilot-soft">{ask}</button>)}
        </div>
      )}
    </div>
  );
}

function CopilotOff() {
  return (
    <section aria-label="Copilot" className="flex h-full flex-col">
      <PaneHeader />
      <div className="mt-auto mb-8 px-5">
        <p className="text-lg leading-snug font-semibold tracking-tight">The copilot is switched off here</p>
        <p className="mt-2 text-sm text-ink-2">This server has no OpenAI key, so it cannot read new messages. You can still search, complete and move every record in the queue.</p>
        <p className="mt-3 text-sm text-ink-2">To switch it on, set <code className="rounded bg-surface px-1 py-0.5 text-[13px]">OPENAI_API_KEY</code> on the API and restart it.</p>
      </div>
    </section>
  );
}
