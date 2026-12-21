"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { Written } from "@/components/ui/bits";
import { api, type DraftDetail, errorText } from "@/lib/api";
import { dateTime, HOLD_LABELS } from "@/lib/format";
import { useAiStatus } from "@/lib/use-ai-status";
import { useWorkspace } from "@/lib/workspace";

/** The question to send back, in the sender's language, and a place for the answer. */
export function QuestionCard({ draftId, question, chat }: { draftId: number; question: string; chat: DraftDetail["chat"] }) {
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

  async function sendOnWhatsapp(id: number) {
    setBusy(true);
    try {
      await api(`/chat-messages/${id}/send`, { method: "POST" });
      notify("Sent on WhatsApp");
    } catch (error) {
      notify(errorText(error), "error");
    } finally {
      setBusy(false);
      await refresh();
    }
  }

  const asked = chat?.question;
  const canSend = asked?.status === "HELD" || asked?.status === "FAILED";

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
      {asked?.status === "SENT" && <p className="mt-2 text-xs text-ink-2">Asked on WhatsApp, {dateTime(asked.sentAt)}. The answer will update this record.</p>}
      {asked && canSend && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-quiet" disabled={busy} onClick={() => void sendOnWhatsapp(asked.id)}>Send on WhatsApp</button>
          <p className="min-w-0 flex-1 text-xs text-ink-2">{asked.holdReason ? HOLD_LABELS[asked.holdReason] : "It could not be sent"}.</p>
        </div>
      )}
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
