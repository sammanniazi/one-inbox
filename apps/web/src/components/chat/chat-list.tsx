"use client";

import { LoaderCircle } from "lucide-react";
import { useCallback, useState } from "react";
import { api, type ChatRow, errorText } from "@/lib/api";
import { hasUrdu, timeAgo } from "@/lib/format";
import { useLoader } from "@/lib/use-loader";
import { useWorkspace } from "@/lib/workspace";

export function ChatList() {
  const { chatId, openChat, whatsapp } = useWorkspace();
  const [chats, setChats] = useState<ChatRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setChats(await api<ChatRow[]>("/chats"));
      setError(null);
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useLoader(load, chats?.some((chat) => chat.working) ? 2_000 : 4_000);

  if (error && !chats) return <p role="alert" className="px-6 py-6 text-sm text-alert">{error}</p>;
  if (!chats) return <p role="status" className="px-6 py-6 text-sm text-ink-2">Loading chats</p>;
  if (chats.length === 0) {
    return <p className="px-6 py-6 text-sm text-ink-2">{whatsapp?.state === "CONNECTED" ? "No messages yet. New WhatsApp messages appear here." : "WhatsApp is not connected yet."}</p>;
  }
  return (
    <ul className="thin-scroll min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pt-3 pb-4">
      {chats.map((chat) => (
        <li key={chat.id}>
          <button
            type="button"
            onClick={() => openChat(chat.id)}
            aria-current={chat.id === chatId ? "true" : undefined}
            className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 text-left transition-colors ${chat.id === chatId ? "border-copilot bg-surface shadow-lift" : "border-transparent hover:bg-surface"}`}
          >
            <span className="flex items-center gap-2 text-sm">
              <span className="truncate font-medium">{chat.name ?? chat.phone ?? "Unknown sender"}</span>
              <span className="ml-auto shrink-0 text-xs text-ink-3">{timeAgo(chat.lastMessageAt)}</span>
            </span>
            <span dir="auto" className={`mt-0.5 line-clamp-1 text-sm text-ink-2 ${hasUrdu(chat.lastText) ? "urdu" : ""}`}>{chat.lastText ?? "Attachment"}</span>
            {chat.working && <span className="mt-1 flex items-center gap-1.5 text-xs font-medium text-copilot"><LoaderCircle className="size-3 animate-spin" aria-hidden />AI is working</span>}
            {chat.held > 0 && <span className="mt-1 block text-xs font-medium text-ask">{chat.held === 1 ? "A question waits for you to send it" : `${chat.held} questions wait for you to send them`}</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
