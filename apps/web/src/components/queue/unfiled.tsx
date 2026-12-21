"use client";

import { RotateCcw } from "lucide-react";
import { useCallback, useState } from "react";
import { Channel, Written } from "@/components/ui/bits";
import { api, errorText, type MessageRow } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useLoader } from "@/lib/use-loader";
import { useWorkspace } from "@/lib/workspace";

const STATE_TEXT: Partial<Record<MessageRow["status"], string>> = { NO_ACTION: "No record needed", FAILED: "Could not be read" };

/** Messages that produced no record, so nothing a customer sent can disappear quietly. For the clerk only. */
export function Unfiled() {
  const { notify } = useWorkspace();
  const [messages, setMessages] = useState<MessageRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMessages((await api<MessageRow[]>("/messages")).filter((message) => message.status !== "DRAFTED"));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useLoader(load, 10_000);

  async function retry(id: number) {
    try {
      await api(`/messages/${id}/retry`, { method: "POST" });
      notify("Reading the message again");
    } catch (err) {
      notify(errorText(err), "error");
    }
    await load();
  }

  if (error) return <p className="px-3 py-6 text-sm text-alert">{error}</p>;
  if (messages?.length === 0) return <p className="px-3 py-6 text-sm text-ink-2">Every message became a record.</p>;
  return (
    <ul className="space-y-1">
      {messages?.map((message) => (
        <li key={message.id} className="rounded-xl px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-xs text-ink-3">
            <Channel channel={message.channel} iconOnly />
            <span className="truncate font-medium text-ink-2">{message.senderName ?? message.sender ?? "Unknown sender"}</span>
            <span className="ml-auto shrink-0">{timeAgo(message.receivedAt)}</span>
          </div>
          <Written text={message.rawText ?? message.extractedText ?? "Attachment"} className="mt-1 line-clamp-3 text-sm leading-snug" />
          <div className="mt-1.5 flex items-center gap-2 text-xs">
            <span className={message.status === "FAILED" ? "font-medium text-alert" : "text-ink-3"}>{STATE_TEXT[message.status] ?? "Being read"}</span>
            {message.status === "FAILED" && (
              <button type="button" onClick={() => void retry(message.id)} className="ml-auto inline-flex cursor-pointer items-center gap-1 font-medium underline-offset-2 hover:underline">
                <RotateCcw className="size-3" aria-hidden /> Try again
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
