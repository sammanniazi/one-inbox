"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { useLoader } from "@/lib/use-loader";
import { AppShell } from "@/components/app-shell";
import { ChannelTag, DeptBadge, FlagBadge, StatusBadge } from "@/components/badges";
import { api, ApiError, DEPARTMENT_LABELS, formatPkr, hasUrdu, humanize, timeAgo, type Department, type DraftDetail } from "@/lib/api";
import { fieldsOf, toInput, toValue, type FieldMeta } from "@/lib/fields";
import { useSession } from "@/lib/session";

const DEPARTMENTS = Object.keys(DEPARTMENT_LABELS) as Department[];

export default function DraftPage() {
  return (
    <AppShell>
      <Draft />
    </AppShell>
  );
}

function Draft() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useSession();
  const [data, setData] = useState<DraftDetail | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [answer, setAnswer] = useState("");

  const load = useCallback(async () => {
    try {
      const detail = await api<DraftDetail>(`/drafts/${id}`);
      setData(detail);
      setForm(Object.fromEntries(Object.entries(detail.draft.fields).map(([k, v]) => [k, toInput(v)])));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 404 ? "This draft does not exist or belongs to another department." : "Could not load the draft");
    }
  }, [id]);

  useLoader(load);

  const meta = useMemo(() => (data ? fieldsOf(data.draft.department) : []), [data]);
  const open = data ? ["NEEDS_INFO", "PENDING_REVIEW"].includes(data.draft.status) : false;
  const dirty = data ? meta.some((m) => JSON.stringify(toValue(m, form[m.key] ?? "")) !== JSON.stringify(data.draft.fields[m.key] ?? null)) : false;

  async function act(run: () => Promise<unknown>, success: string, reload = true) {
    setBusy(true);
    setNotice(null);
    setError(null);
    setIssues({});
    try {
      await run();
      setNotice(success);
      if (reload) await load();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        setIssues(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
      } else setError("Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const fieldValues = () => Object.fromEntries(meta.map((m) => [m.key, toValue(m, form[m.key] ?? "")]));
  const save = () => act(() => api(`/drafts/${id}`, { method: "PATCH", json: { fields: fieldValues() } }), "Changes saved");
  const approve = () =>
    act(async () => {
      if (dirty) await api(`/drafts/${id}`, { method: "PATCH", json: { fields: fieldValues() } });
      await api(`/drafts/${id}/approve`, { method: "POST" });
    }, "Approved — saved as a final record");
  const reroute = (department: Department) => {
    const leaving = Boolean(user?.department && user.department !== department);
    return act(async () => {
      // Keep unsaved edits: save them in this department first, then move the draft.
      if (dirty) await api(`/drafts/${id}`, { method: "PATCH", json: { fields: fieldValues() } });
      await api(`/drafts/${id}`, { method: "PATCH", json: { department } });
      if (leaving) router.replace("/");
    }, `Moved to ${DEPARTMENT_LABELS[department]}`, !leaving);
  };

  if (error && !data) return <div className="card p-6 text-sm text-red-700">{error} <Link href="/" className="underline">Back to inbox</Link></div>;
  if (!data) return <p className="text-sm text-gray-500">Loading…</p>;
  const { draft, message, attachments, events, siblings } = data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/" className="text-sm text-gray-500 hover:text-gray-800">← Inbox</Link>
        <h1 className="text-lg font-semibold">Draft #{draft.id}</h1>
        <DeptBadge department={draft.department} />
        <StatusBadge status={draft.status} />
        {draft.flags.map((f) => <FlagBadge key={f} flag={f} />)}
        {draft.confidence !== null && <span className="text-xs text-gray-500">Agent confidence {Math.round(draft.confidence * 100)}%</span>}
      </div>

      {draft.flags.includes("possible_injection") && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          This message contains instructions aimed at the system (for example “approve this” or “ignore the rules”). The agent ignored them; check the request carefully.
        </div>
      )}
      {notice && <div role="status" className="rounded-lg bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{notice}</div>}
      {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Original message */}
        <section className="card space-y-4 p-5" aria-label="Original message">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Original message</h2>
            <div className="flex items-center gap-3 text-xs text-gray-500">
              <ChannelTag channel={message.channel} />
              <span>{message.senderName ?? message.sender ?? "unknown sender"}</span>
              <span>{new Date(message.receivedAt).toLocaleString("en-PK")}</span>
            </div>
          </div>
          {message.rawText && <Bubble text={message.rawText} />}
          {attachments.map((a) =>
            a.mimeType.startsWith("audio/") ? (
              <audio key={a.id} controls src={`/api/attachments/${a.id}`} className="w-full" />
            ) : a.mimeType.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element
              <a key={a.id} href={`/api/attachments/${a.id}`} target="_blank" rel="noreferrer"><img src={`/api/attachments/${a.id}`} alt={a.fileName ?? "attachment"} className="max-h-96 rounded-lg border" /></a>
            ) : null,
          )}
          {message.extractedText && (
            <div>
              <div className="label">{message.channel === "VOICE" ? "Transcript (speech-to-text)" : "Text read from the attachment"}</div>
              <Bubble text={message.extractedText} muted />
            </div>
          )}
          {message.parentId && <p className="text-xs text-gray-500">This is the sender’s answer to a follow-up on message #{message.parentId}.</p>}
          {siblings.length > 0 && (
            <div className="text-sm">
              <div className="label">Other drafts from this message</div>
              <div className="flex flex-wrap gap-2">
                {siblings.map((s) => <Link key={s.id} href={`/drafts/${s.id}`} className="flex items-center gap-1 rounded-md border px-2 py-1 hover:bg-gray-50"><DeptBadge department={s.department} /><StatusBadge status={s.status} /></Link>)}
              </div>
            </div>
          )}
          <ToolTrace trace={draft.toolTrace} model={draft.model} prompt={draft.promptVersion} usage={message.usage} />
        </section>

        {/* Record */}
        <section className="card space-y-4 p-5" aria-label="Record">
          <div>
            <h2 className="font-semibold">{DEPARTMENT_LABELS[draft.department]} record</h2>
            {draft.summary && <p className="text-sm text-gray-600">{draft.summary}</p>}
          </div>

          {draft.status === "NEEDS_INFO" && draft.followUpQuestion && (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <div className="text-xs font-medium text-amber-800">The agent needs more information. Send this to the sender:</div>
              <p dir="auto" className={`text-sm text-amber-900 ${hasUrdu(draft.followUpQuestion) ? "urdu" : ""}`}>{draft.followUpQuestion}</p>
              <button type="button" className="text-xs text-amber-800 underline" onClick={() => void navigator.clipboard?.writeText(draft.followUpQuestion ?? "")}>Copy question</button>
              <label className="label mt-2" htmlFor="answer">Sender’s reply</label>
              <textarea id="answer" dir="auto" rows={2} className="input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Paste the reply; the agent will redraft with it" />
              <button type="button" className="btn-secondary" disabled={busy || !answer.trim()}
                onClick={() => act(async () => {
                  const { messageId } = await api<{ messageId: number }>(`/drafts/${id}/follow-up`, { method: "POST", json: { answer } });
                  setAnswer("");
                  return messageId;
                }, "Reply sent. The agent is redrafting; the new draft will appear in the inbox in a few seconds.")}>Send reply to agent</button>
            </div>
          )}

          <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="grid gap-3 sm:grid-cols-2">
            {meta.map((m) => <Field key={m.key} meta={m} value={form[m.key] ?? ""} disabled={!open} missing={draft.missingFields.includes(m.key)} issue={issues[m.key]} onChange={(v) => setForm((f) => ({ ...f, [m.key]: v }))} />)}
            {open && (
              <div className="flex flex-wrap items-center gap-2 pt-2 sm:col-span-2">
                <button type="button" className="btn-primary" disabled={busy} onClick={() => void approve()}>✓ {dirty ? "Save & approve" : "Approve"}</button>
                <button type="submit" className="btn-secondary" disabled={busy || !dirty}>Save changes</button>
                <button type="button" className="btn-danger" disabled={busy} onClick={() => setRejecting((r) => !r)}>Reject</button>
                <select className="input ml-auto w-auto" value="" aria-label="Move to department" disabled={busy} onChange={(e) => e.target.value && void reroute(e.target.value as Department)}>
                  <option value="">Move to department…</option>
                  {DEPARTMENTS.filter((d) => d !== draft.department).map((d) => <option key={d} value={d}>{DEPARTMENT_LABELS[d]}</option>)}
                </select>
              </div>
            )}
          </form>
          {rejecting && open && (
            <div className="flex gap-2">
              <input className="input" placeholder="Reason (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={() => act(() => api(`/drafts/${id}/reject`, { method: "POST", json: { reason } }), "Rejected")}>Confirm</button>
            </div>
          )}
          {!open && (
            <p className="rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-600">
              {draft.status === "APPROVED" ? "Approved" : "Rejected"} by {draft.reviewer ?? "staff"} {draft.reviewedAt ? timeAgo(draft.reviewedAt) : ""}
              {draft.rejectionReason ? ` — ${draft.rejectionReason}` : ""}. Final records cannot be edited.
            </p>
          )}

          {events.length > 0 && (
            <div>
              <h3 className="label">History</h3>
              <ul className="space-y-1 text-xs text-gray-600">
                {events.map((e) => (
                  <li key={e.id}><span className="font-medium">{e.user ?? "Agent"}</span> changed <code>{e.field.replace("fields.", "")}</code>: {fmt(e.before)} → {fmt(e.after)} <span className="text-gray-400">({timeAgo(e.createdAt)})</span></li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

const fmt = (v: unknown) => (v === null || v === undefined ? "—" : typeof v === "string" ? `“${v}”` : String(v));

function Bubble({ text, muted }: { text: string; muted?: boolean }) {
  return <p dir="auto" className={`whitespace-pre-wrap rounded-lg p-3 text-sm ${muted ? "bg-gray-50 text-gray-700" : "bg-brand-50 text-gray-900"} ${hasUrdu(text) ? "urdu" : ""}`}>{text}</p>;
}

function Field({ meta, value, onChange, disabled, missing, issue }: { meta: FieldMeta; value: string; onChange: (v: string) => void; disabled: boolean; missing: boolean; issue?: string }) {
  const id = `f-${meta.key}`;
  const wide = meta.kind === "longtext";
  const ring = missing || issue ? "border-amber-400 bg-amber-50/40" : "";
  return (
    <div className={wide ? "sm:col-span-2" : ""}>
      <label className="label" htmlFor={id}>
        {humanize(meta.key)} {meta.required && <span className="text-red-600" title="Required to approve">*</span>}
        {meta.key.endsWith("_pkr") && value && <span className="ml-1 font-normal text-gray-400">{formatPkr(Number(value.replaceAll(",", "")))}</span>}
      </label>
      {meta.kind === "enum" ? (
        <select id={id} className={`input ${ring}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
          <option value="">—</option>
          {meta.options.map((o) => <option key={o} value={o}>{humanize(o.toLowerCase())}</option>)}
        </select>
      ) : meta.kind === "longtext" ? (
        <textarea id={id} dir="auto" rows={2} className={`input ${ring} ${hasUrdu(value) ? "urdu" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      ) : (
        <input id={id} dir="auto" type={meta.kind === "date" ? "date" : "text"} inputMode={meta.kind === "number" ? "decimal" : undefined} className={`input ${ring} ${hasUrdu(value) ? "urdu" : ""}`} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} />
      )}
      {(issue || missing) && <p className="mt-0.5 text-xs text-amber-700">{issue ?? "Missing — needed before approval"}</p>}
    </div>
  );
}

function ToolTrace({ trace, model, prompt, usage }: { trace: DraftDetail["draft"]["toolTrace"]; model: string | null; prompt: string | null; usage: DraftDetail["message"]["usage"] }) {
  if (!trace?.length) return null;
  return (
    <details className="rounded-lg border border-gray-200">
      <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
        How the agent got here — {trace.length} tool calls
        <span className="ml-2 text-xs font-normal text-gray-500">{model} · {prompt}{usage?.ms ? ` · ${(usage.ms / 1000).toFixed(1)}s` : ""}{usage?.inputTokens ? ` · ${(usage.inputTokens + (usage.outputTokens ?? 0)).toLocaleString()} tokens` : ""}</span>
      </summary>
      <ol className="space-y-2 border-t border-gray-100 p-3 text-xs">
        {trace.map((t, i) => (
          <li key={i} className="rounded-md bg-gray-50 p-2">
            <div className="flex items-center gap-2">
              <span className="rounded bg-gray-200 px-1.5 font-mono">{t.step}</span>
              <span className="font-mono font-medium">{t.tool}</span>
              {t.error && <span className="text-red-700">error</span>}
              <span className="ml-auto text-gray-400">{t.ms} ms</span>
            </div>
            <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-gray-600">{JSON.stringify(t.input)}</pre>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap text-gray-500">→ {t.error ?? JSON.stringify(t.output)}</pre>
          </li>
        ))}
      </ol>
    </details>
  );
}
