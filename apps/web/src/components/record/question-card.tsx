"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Written } from "@/components/ui/bits";
import { api, errorText } from "@/lib/api";
import { useAiStatus } from "@/lib/use-ai-status";
import { useWorkspace } from "@/lib/workspace";

/** The question to send back, in the sender's language, and a place for the answer. */
export function QuestionCard({ draftId, question }: { draftId: number; question: string }) {
  const { notify, refresh } = useWorkspace();
  const ai = useAiStatus();
  const [answer, setAnswer] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(question);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify("Could not copy. Select the text instead.", "error");
    }
  }

  async function send() {
    setBusy(true);
    try {
      await api(`/drafts/${draftId}/follow-up`, { method: "POST", json: { answer } });
      notify("Drafting the record again with this answer");
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  return (
    <section aria-label="Question for the sender" className="rounded-2xl border border-ask-line bg-ask-soft p-4">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-ask">Ask the sender</p>
          <Written text={question} className="mt-1 text-[15px] leading-relaxed" />
        </div>
        <button type="button" onClick={() => void copy()} className="btn-text shrink-0 hover:bg-surface">
          {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      {ai === "on" && (
        <form className="mt-3 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <label className="min-w-0 flex-1">
            <span className="sr-only">The sender’s answer</span>
            <textarea dir="auto" rows={1} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Paste their answer here" className="field field-sizing-content max-h-40 resize-none border-ask-line" />
          </label>
          <button className="btn-quiet" disabled={busy || !answer.trim()}>{busy ? "Sending" : "Use answer"}</button>
        </form>
      )}
    </section>
  );
}
