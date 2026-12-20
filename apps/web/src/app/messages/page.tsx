"use client";

import { useCallback, useState } from "react";
import { useLoader } from "@/lib/use-loader";
import { AppShell } from "@/components/app-shell";
import { ChannelTag, FlagBadge } from "@/components/badges";
import { api, hasUrdu, timeAgo, type MessageChannel } from "@/lib/api";

type Row = { id: number; channel: MessageChannel; sender: string | null; senderName: string | null; rawText: string | null; extractedText: string | null; status: string; flags: string[]; agentNote: string | null; receivedAt: string };

const STATUS_STYLE: Record<string, string> = {
  DRAFTED: "bg-emerald-50 text-emerald-700", NO_ACTION: "bg-gray-100 text-gray-700", FAILED: "bg-red-50 text-red-700",
  QUEUED: "bg-sky-50 text-sky-700", PROCESSING: "bg-sky-50 text-sky-700 animate-pulse",
};

export default function MessagesPage() {
  return (
    <AppShell>
      <Messages />
    </AppShell>
  );
}

function Messages() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api<Row[]>("/messages").then(setRows).catch((e: Error) => setError(e.message)), []);
  useLoader(load, 6000);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold">All inbound messages</h1>
        <p className="text-sm text-gray-500">Every message, including spam, greetings and blocked instructions that produced no draft.</p>
      </div>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <div className="card divide-y divide-gray-100">
        {rows?.map((m) => (
          <div key={m.id} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:gap-4">
            <div className="flex w-44 shrink-0 items-center gap-2">
              <span className="font-mono text-xs text-gray-400">#{m.id}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[m.status] ?? ""}`}>{m.status.replace("_", " ")}</span>
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              {m.rawText && <p dir="auto" className={`line-clamp-2 text-sm ${hasUrdu(m.rawText) ? "urdu" : ""}`}>{m.rawText}</p>}
              {m.extractedText && (
                <p dir="auto" className={`line-clamp-2 text-sm text-gray-600 ${hasUrdu(m.extractedText) ? "urdu" : ""}`}>
                  <span className="mr-1 text-xs text-gray-400">{m.channel === "VOICE" ? "Transcript:" : "Read from image:"}</span>{m.extractedText}
                </p>
              )}
              {!m.rawText && !m.extractedText && <p className="text-sm text-gray-400">(attachment only)</p>}
              {m.agentNote && <p className="text-xs text-gray-500">Agent: {m.agentNote}</p>}
              <div className="flex flex-wrap gap-1">{m.flags.map((f) => <FlagBadge key={f} flag={f} />)}</div>
            </div>
            <div className="flex shrink-0 items-center gap-3 text-xs text-gray-500">
              <ChannelTag channel={m.channel} />
              <span>{m.senderName ?? m.sender ?? "unknown"}</span>
              <span>{timeAgo(m.receivedAt)}</span>
              {m.status === "FAILED" && <button className="btn-secondary px-2 py-1 text-xs" onClick={() => api(`/messages/${m.id}/retry`, { method: "POST" }).then(load).catch((e: Error) => setError(e.message))}>Retry</button>}
            </div>
          </div>
        ))}
        {rows?.length === 0 && <p className="p-6 text-sm text-gray-500">No messages yet.</p>}
      </div>
    </div>
  );
}
