"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { DeptBadge, FlagBadge, StatusBadge } from "@/components/badges";
import { api, ApiError, CHANNEL_LABELS, hasUrdu, type Department, type MessageChannel, type RecordStatus } from "@/lib/api";

type Mode = "TEXT" | "SMS" | "EMAIL" | "VOICE" | "IMAGE";
type Sample = { id: string; tags: string[]; channel: MessageChannel; sender: string | null; senderName: string | null; text: string };
type Status = { id: number; status: string; agentNote: string | null; flags: string[]; drafts: { id: number; department: Department; status: RecordStatus; summary: string | null }[] };

const MODES: { mode: Mode; label: string; hint: string }[] = [
  { mode: "TEXT", label: "WhatsApp text", hint: "English, Roman Urdu or Urdu" },
  { mode: "VOICE", label: "Voice note", hint: ".ogg, .mp3, .m4a, .wav" },
  { mode: "IMAGE", label: "Receipt / slip photo", hint: ".jpg, .png, .webp" },
  { mode: "SMS", label: "Bank SMS", hint: "Paste the SMS" },
  { mode: "EMAIL", label: "Email", hint: "Paste it or upload .eml" },
];

export default function NewMessagePage() {
  return (
    <AppShell>
      <Composer />
    </AppShell>
  );
}

function Composer() {
  const [mode, setMode] = useState<Mode>("TEXT");
  const [text, setText] = useState("");
  const [sender, setSender] = useState("");
  const [senderName, setSenderName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [samples, setSamples] = useState<Sample[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Status | null>(null);
  const [pollTick, setPollTick] = useState(0);
  const [aiReady, setAiReady] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Sample[]>("/samples").then(setSamples).catch(() => setSamples([]));
    // A deployment without an OpenAI key still runs; say so up front instead of after the first failure.
    api<{ model: string }>("/health").then((h) => setAiReady(h.model !== "not-configured")).catch(() => undefined);
  }, []);

  // Poll until the agent has finished with the message.
  useEffect(() => {
    if (!result || !["QUEUED", "PROCESSING"].includes(result.status)) return;
    const timer = setTimeout(() => {
      // On a network error, try again on the next tick instead of stopping.
      api<Status>(`/messages/${result.id}`).then(setResult).catch(() => setPollTick((n) => n + 1));
    }, 1500);
    return () => clearTimeout(timer);
  }, [result, pollTick]);

  function pickSample(id: string) {
    const sample = samples.find((s) => s.id === id);
    if (!sample) return;
    setMode(sample.channel === "VOICE" || sample.channel === "IMAGE" ? "TEXT" : (sample.channel as Mode));
    setText(sample.text);
    setSender(sample.sender ?? "");
    setSenderName(sample.senderName ?? "");
    setFile(null);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const form = new FormData();
      form.set("channel", mode);
      if (text.trim()) form.set("text", text.trim());
      if (sender.trim()) form.set("sender", sender.trim());
      if (senderName.trim()) form.set("senderName", senderName.trim());
      if (file) form.set("file", file);
      const created = await api<{ id: number; flags: string[] }>("/messages", { method: "POST", body: form });
      setResult({ id: created.id, status: "QUEUED", agentNote: null, flags: created.flags, drafts: [] });
      setText("");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not send the message");
    } finally {
      setBusy(false);
    }
  }

  const needsFile = mode === "VOICE" || mode === "IMAGE";
  const accept = mode === "VOICE" ? "audio/*" : mode === "IMAGE" ? "image/*" : mode === "EMAIL" ? ".eml,message/rfc822" : undefined;

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <form onSubmit={submit} className="card space-y-5 p-5">
        <div>
          <h1 className="text-xl font-semibold">New inbound message</h1>
          <p className="text-sm text-gray-500">Paste or upload what arrived. The agent reads it, looks up plots, owners, dealers and dues, and drafts records for review.</p>
        </div>

        {!aiReady && (
          <div role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200">
            <strong>AI is not switched on for this deployment.</strong> No OpenAI API key is set on the server, so messages are
            saved but the agent cannot read them. To try the agent, run the app locally with your own key, or ask for your key
            to be added here (see the README). Logins, the inbox and review screens all work.
          </div>
        )}

        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Message type">
          {MODES.map((m) => (
            <button type="button" key={m.mode} role="radio" aria-checked={mode === m.mode} onClick={() => { setMode(m.mode); setFile(null); }}
              className={`rounded-lg px-3 py-2 text-left text-sm ring-1 ${mode === m.mode ? "bg-brand-50 text-brand-800 ring-brand-600" : "bg-white ring-gray-200 hover:bg-gray-50"}`}>
              <div className="font-medium">{m.label}</div>
              <div className="text-xs text-gray-500">{m.hint}</div>
            </button>
          ))}
        </div>

        {samples.length > 0 && (
          <div>
            <label className="label" htmlFor="sample">Or load a sample message</label>
            <select id="sample" className="input" defaultValue="" onChange={(e) => pickSample(e.target.value)}>
              <option value="" disabled>Choose one of {samples.length} samples…</option>
              {samples.map((s) => <option key={s.id} value={s.id}>{s.id} — {CHANNEL_LABELS[s.channel]} — {s.text.slice(0, 60)}</option>)}
            </select>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sender">Sender phone / email</label>
            <input id="sender" className="input" value={sender} onChange={(e) => setSender(e.target.value)} placeholder="0321-4455667" />
          </div>
          <div>
            <label className="label" htmlFor="senderName">Sender name (optional)</label>
            <input id="senderName" className="input" value={senderName} onChange={(e) => setSenderName(e.target.value)} />
          </div>
        </div>

        {(needsFile || mode === "EMAIL") && (
          <div>
            <label className="label" htmlFor="file">{mode === "VOICE" ? "Voice note" : mode === "IMAGE" ? "Photo of receipt or deposit slip" : "Email file (.eml) — optional"}</label>
            <input id="file" ref={fileInput} type="file" accept={accept} className="input" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required={needsFile} />
          </div>
        )}

        <div>
          <label className="label" htmlFor="text">{needsFile ? "Caption (optional)" : mode === "EMAIL" ? "Email (subject and body)" : "Message"}</label>
          <textarea id="text" dir="auto" rows={needsFile ? 2 : 7} className={`input ${hasUrdu(text) ? "urdu" : ""}`} value={text} onChange={(e) => setText(e.target.value)}
            placeholder={mode === "SMS" ? "PKR 300,000.00 credited to A/C ..." : "AoA sir. Plot A-118 5 marla book kar dein..."} required={!needsFile && !file} />
        </div>

        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <button className="btn-primary" disabled={busy}>{busy ? "Sending…" : "Send to agent"}</button>
      </form>

      <aside className="card h-fit p-5" aria-live="polite">
        <h2 className="font-semibold">Agent result</h2>
        {!result && <p className="mt-2 text-sm text-gray-500">Send a message to see what the agent drafts.</p>}
        {result && (
          <div className="mt-3 space-y-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-gray-500">Message #{result.id}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${["QUEUED", "PROCESSING"].includes(result.status) ? "animate-pulse bg-sky-50 text-sky-700" : result.status === "DRAFTED" ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-700"}`}>
                {result.status === "PROCESSING" ? "Agent working…" : result.status}
              </span>
            </div>
            {result.flags.length > 0 && <div className="flex flex-wrap gap-1">{result.flags.map((f) => <FlagBadge key={f} flag={f} />)}</div>}
            {result.agentNote && <p className="text-gray-600">{result.agentNote}</p>}
            <ul className="space-y-2">
              {result.drafts.map((d) => (
                <li key={d.id}>
                  <Link href={`/drafts/${d.id}`} className="block rounded-lg border border-gray-200 p-3 hover:bg-gray-50">
                    <div className="mb-1 flex gap-2"><DeptBadge department={d.department} /><StatusBadge status={d.status} /></div>
                    <div>{d.summary}</div>
                    <div className="mt-1 text-xs text-brand-700">Review →</div>
                  </Link>
                </li>
              ))}
            </ul>
            {result.status === "DRAFTED" && result.drafts.length === 0 && <p className="text-xs text-gray-500">Drafts went to departments you can’t see.</p>}
          </div>
        )}
      </aside>
    </div>
  );
}
