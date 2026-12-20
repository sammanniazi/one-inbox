"use client";

import Link from "next/link";
import { useCallback, useMemo, useRef, useState } from "react";
import { useLoader } from "@/lib/use-loader";
import { AppShell } from "@/components/app-shell";
import { ChannelTag, DeptBadge, FlagBadge, StatusBadge } from "@/components/badges";
import { api, DEPARTMENT_LABELS, DEPARTMENT_SHORT, hasUrdu, STATUS_LABELS, timeAgo, type Department, type DraftRow, type RecordStatus } from "@/lib/api";
import { useSession } from "@/lib/session";

const DEPARTMENTS = Object.keys(DEPARTMENT_LABELS) as Department[];
const OPEN_STATUSES: RecordStatus[] = ["PENDING_REVIEW", "NEEDS_INFO"];

export default function InboxPage() {
  return (
    <AppShell>
      <Inbox />
    </AppShell>
  );
}

function Inbox() {
  const { user } = useSession();
  const [drafts, setDrafts] = useState<DraftRow[] | null>(null);
  const [stats, setStats] = useState<{ department: Department; status: RecordStatus; count: number }[]>([]);
  const [department, setDepartment] = useState<Department | "">("");
  const [status, setStatus] = useState<RecordStatus | "OPEN" | "">("OPEN");
  const [q, setQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const params = new URLSearchParams({ limit: "200" });
      if (department) params.set("department", department);
      if (status) params.set("status", status);
      if (q.trim()) params.set("q", q.trim());
      const [rows, counts] = await Promise.all([api<DraftRow[]>(`/drafts?${params}`), api<typeof stats>("/drafts/stats")]);
      if (request !== latest.current) return; // a newer search or poll has started
      setDrafts(rows);
      setStats(counts);
      setError(null);
    } catch (err) {
      if (request === latest.current) setError(err instanceof Error ? err.message : "Could not load the inbox");
    }
  }, [department, status, q]);

  useLoader(load, 6000);

  const count = (filter: (s: (typeof stats)[number]) => boolean) => stats.filter(filter).reduce((n, s) => n + s.count, 0);
  const visibleDepts = user?.department ? [user.department] : DEPARTMENTS;
  const totals = useMemo(
    () => ({
      review: count((s) => s.status === "PENDING_REVIEW"),
      info: count((s) => s.status === "NEEDS_INFO"),
      approved: count((s) => s.status === "APPROVED"),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stats],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold">{user?.department ? `${DEPARTMENT_LABELS[user.department]} inbox` : "All departments"}</h1>
          <p className="text-sm text-gray-500">Drafts made by the agent. Nothing is saved as a record until you approve it.</p>
        </div>
        <Link href="/new" className="btn-primary">+ New message</Link>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:max-w-xl">
        <Stat label="To review" value={totals.review} tone="sky" onClick={() => setStatus("PENDING_REVIEW")} />
        <Stat label="Needs info" value={totals.info} tone="amber" onClick={() => setStatus("NEEDS_INFO")} />
        <Stat label="Approved" value={totals.approved} tone="emerald" onClick={() => setStatus("APPROVED")} />
      </div>

      {!user?.department && (
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Department">
          <Tab active={department === ""} onClick={() => setDepartment("")}>All</Tab>
          {visibleDepts.map((d) => (
            <Tab key={d} active={department === d} onClick={() => setDepartment(d)}>
              {DEPARTMENT_SHORT[d]}
              <span className="ml-1.5 rounded-full bg-white/70 px-1.5 text-xs text-gray-600">{count((s) => s.department === d && OPEN_STATUSES.includes(s.status))}</span>
            </Tab>
          ))}
        </div>
      )}

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 p-3">
          <input className="input max-w-xs" placeholder="Search summary, sender, plot…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
          <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} aria-label="Status">
            <option value="OPEN">Open (to review + needs info)</option>
            <option value="">All statuses</option>
            {(Object.keys(STATUS_LABELS) as RecordStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
          <span className="ml-auto text-xs text-gray-400">Updates every few seconds</span>
        </div>

        {error && <p className="p-4 text-sm text-red-700">{error}</p>}
        {drafts === null && !error && <p className="p-6 text-sm text-gray-500">Loading…</p>}
        {drafts?.length === 0 && (
          <div className="p-10 text-center text-sm text-gray-500">
            Nothing here. <Link className="text-brand-700 underline" href="/new">Send a message</Link> to see the agent work.
          </div>
        )}
        <ul className="divide-y divide-gray-100">
          {drafts?.map((d) => (
            <li key={d.id}>
              <Link href={`/drafts/${d.id}`} className="flex flex-col gap-1.5 px-4 py-3 hover:bg-gray-50 sm:flex-row sm:items-center sm:gap-4">
                <div className="flex shrink-0 items-center gap-2 sm:w-56">
                  <StatusBadge status={d.status} />
                  <DeptBadge department={d.department} />
                  {d.plot && <span className="font-mono text-xs text-gray-600">{d.plot}</span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm text-gray-900 ${hasUrdu(d.summary) ? "urdu" : ""}`}>{d.summary ?? "(no summary)"}</p>
                  {d.status === "NEEDS_INFO" && d.followUpQuestion && (
                    <p dir="auto" className={`truncate text-xs text-amber-700 ${hasUrdu(d.followUpQuestion) ? "urdu" : ""}`}>Ask: {d.followUpQuestion}</p>
                  )}
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                  {d.flags.map((f) => <FlagBadge key={f} flag={f} />)}
                  <ChannelTag channel={d.channel} />
                  <span className="text-xs text-gray-500">{d.senderName ?? d.sender ?? "unknown"}</span>
                  <span className="w-16 text-right text-xs text-gray-400">{timeAgo(d.receivedAt)}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Stat({ label, value, tone, onClick }: { label: string; value: number; tone: "sky" | "amber" | "emerald"; onClick: () => void }) {
  const tones = { sky: "text-sky-700", amber: "text-amber-700", emerald: "text-emerald-700" };
  return (
    <button onClick={onClick} className="card px-4 py-3 text-left hover:border-gray-300">
      <div className={`text-2xl font-semibold ${tones[tone]}`}>{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </button>
  );
}

function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button role="tab" aria-selected={active} onClick={onClick} className={`rounded-full px-3 py-1.5 text-sm ${active ? "bg-brand-600 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50"}`}>
      {children}
    </button>
  );
}
