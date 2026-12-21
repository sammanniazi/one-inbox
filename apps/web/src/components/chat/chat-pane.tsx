"use client";

import { DEPARTMENT_NAMES } from "@one-inbox/shared";
import { SendHorizontal } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Written } from "@/components/ui/bits";
import { api, type ChatDetail, type ChatEntry, errorText } from "@/lib/api";
import { dateTime, HOLD_LABELS, STATUS_LABELS } from "@/lib/format";
import { useLoader } from "@/lib/use-loader";
import { useWorkspace } from "@/lib/workspace";
import { AgentWorking } from "./agent-working";
import { Switch } from "./switch";

/** One WhatsApp conversation: what came in, what the AI asked, and a box to answer yourself. */
export function ChatPane({ chatId }: { chatId: number }) {
  const { notify, whatsapp } = useWorkspace();
  const [detail, setDetail] = useState<ChatDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const connected = whatsapp?.state === "CONNECTED";

  const load = useCallback(async () => {
    try {
      setDetail(await api<ChatDetail>(`/chats/${chatId}`));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, [chatId]);
  const work = detail?.work ?? [];
  // Steps go by quickly, so look more often while there are any.
  useLoader(load, work.length > 0 ? 1_000 : 3_000);

  const count = (detail?.messages.length ?? 0) + work.length + work.reduce((sum, item) => sum + item.steps.length, 0);
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would call as a cleanup.
    void end.current?.scrollIntoView({ block: "end" });
  }, [count]);

  async function attempt(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
      return true;
    } catch (err) {
      notify(errorText(err), "error");
      return false;
    } finally {
      setBusy(false);
      await load();
    }
  }
  async function reply() {
    if (await attempt(() => api(`/chats/${chatId}/messages`, { method: "POST", json: { text: text.trim() } }))) setText("");
  }

  if (error && !detail) return <p role="alert" className="p-8 text-sm text-alert">{error}</p>;
  if (!detail) return <p role="status" className="p-8 text-sm text-ink-2">Loading chat</p>;
  const { chat, messages } = detail;

  return (
    <section aria-label={`Chat with ${chat.name ?? chat.phone ?? "unknown sender"}`} className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-4 border-b border-line px-5 py-3 sm:px-8">
        <div className="min-w-0">
          <h1 className="truncate font-semibold">{chat.name ?? chat.phone ?? "Unknown sender"}</h1>
          <p className="text-xs text-ink-3">{chat.phone ?? "WhatsApp hides this number"}</p>
        </div>
        <div className="ml-auto">
          <Switch
            label="AI asks questions"
            checked={chat.autoAsk}
            disabled={busy}
            onChange={(autoAsk) => void attempt(() => api(`/chats/${chatId}`, { method: "PATCH", json: { autoAsk } }))}
          />
        </div>
      </header>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto bg-canvas">
        <ol className="mx-auto max-w-2xl space-y-3 px-5 py-6 sm:px-8">
          {messages.map((message) => (
            <Bubble key={message.id} message={message} busy={busy || !connected} onSend={() => void attempt(() => api(`/chat-messages/${message.id}/send`, { method: "POST" }))} />
          ))}
          {work.map((item) => <AgentWorking key={item.messageId ?? "waiting"} work={item} />)}
        </ol>
        <div ref={end} />
      </div>

      <form className="border-t border-line bg-surface" onSubmit={(e) => { e.preventDefault(); void reply(); }}>
        <div className="mx-auto flex max-w-2xl items-end gap-2 px-5 py-3 sm:px-8">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Your reply</span>
            <textarea
              dir="auto" rows={1} maxLength={2000} value={text} disabled={!connected}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (text.trim() && !busy) void reply();
              }}
              placeholder={connected ? "Write a WhatsApp reply" : "WhatsApp is not connected"}
              className="field field-sizing-content block max-h-40 resize-none"
            />
          </label>
          <button className="btn bg-copilot text-white hover:bg-copilot-strong" disabled={busy || !connected || !text.trim()}>
            <SendHorizontal className="size-4" aria-hidden /> Send
          </button>
        </div>
      </form>
    </section>
  );
}

function Bubble({ message, busy, onSend }: { message: ChatEntry; busy: boolean; onSend: () => void }) {
  const { open } = useWorkspace();
  const incoming = message.direction === "IN";
  const unsent = message.status === "HELD" || message.status === "FAILED";
  const author = incoming ? null : unsent ? "Not sent" : message.sentBy ?? (message.isQuestion ? "AI" : "From the phone");
  const look = incoming ? "bg-surface border-line" : unsent ? "bg-ask-soft border-ask-line border-dashed" : "bg-copilot-soft border-copilot-line";
  return (
    <li className={`flex flex-col ${incoming ? "items-start" : "items-end"}`}>
      <div className={`max-w-[85%] rounded-2xl border px-4 py-2.5 ${look}`}>
        {message.fileId && message.fileMime?.startsWith("audio/") && <audio controls preload="metadata" src={`/api/attachments/${message.fileId}`} className="h-10 w-64 max-w-full" />}
        {message.fileId && message.fileMime?.startsWith("image/") && (
          <a href={`/api/attachments/${message.fileId}`} target="_blank" rel="noreferrer">
            {/* A private file behind the session cookie, so next/image cannot fetch it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/attachments/${message.fileId}`} alt="Photo from the sender" className="max-h-64 w-auto rounded-lg" />
          </a>
        )}
        {!message.fileId && message.fileMime && <p className="text-sm text-ink-2">{message.fileMime.startsWith("audio/") ? "Voice note" : "Photo"}, being filed</p>}
        {message.text && <Written text={message.text} className="text-[15px] leading-relaxed" />}
      </div>
      <p className="mt-1 px-1 text-xs text-ink-3">
        {message.sentBy && !unsent ? <span className="capitalize">{message.sentBy}, </span> : author && `${author}, `}
        {message.status === "SENDING" ? "Sending" : dateTime(message.sentAt)}
      </p>
      {unsent && message.open && (
        <div className="mt-1 flex max-w-[85%] flex-wrap items-center justify-end gap-3">
          <p className="text-xs text-ask">{message.holdReason ? HOLD_LABELS[message.holdReason] : `Could not be sent: ${message.error ?? "unknown error"}`}</p>
          <button type="button" className="btn-quiet h-8 px-3 text-[13px]" disabled={busy} onClick={onSend}>{message.status === "FAILED" ? "Try again" : "Send"}</button>
        </div>
      )}
      {message.noRecord && (
        <p className={`mt-1 px-1 text-xs ${message.noRecord === "FAILED" ? "text-alert" : "text-ink-3"}`}>
          {message.noRecord === "FAILED" ? "The AI could not read this. Try it again under No record." : "The AI read this. No record needed."}
        </p>
      )}
      {message.records.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-2">
          {message.records.map((record) => (
            <button key={record.id} type="button" onClick={() => open(record.id)} className="btn-quiet h-8 px-3 text-[13px]">
              {DEPARTMENT_NAMES[record.department]}<span className="font-normal text-ink-3">{STATUS_LABELS[record.status]}</span>
            </button>
          ))}
        </div>
      )}
    </li>
  );
}
