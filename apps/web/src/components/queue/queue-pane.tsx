"use client";

import { Department, DEPARTMENT_NAMES, type QueueView, type ViewStatus } from "@one-inbox/shared";
import { LogOut, Search } from "lucide-react";
import { type ReactNode, useState } from "react";
import { Logo } from "@/components/ui/bits";
import type { DraftRow } from "@/lib/api";
import { isOpen } from "@/lib/format";
import { useSession } from "@/lib/session";
import { useWorkspace } from "@/lib/workspace";
import { QueueRow } from "./queue-row";
import { Unfiled } from "./unfiled";

const VIEWS: { status: ViewStatus; label: string }[] = [
  { status: "OPEN", label: "Open" },
  { status: "APPROVED", label: "Approved" },
  { status: "REJECTED", label: "Rejected" },
];

export function QueuePane() {
  const { user, logout } = useSession();
  const { state, rows, stats, queueError, setView } = useWorkspace();
  const { view } = state;
  // Remembers the view it was opened over: when the copilot changes the view, the queue comes back by itself.
  const [unfiledOver, setUnfiledOver] = useState<QueueView | null>(null);
  const unfiled = unfiledOver === view;
  const isAdmin = !user?.department;
  const openIn = (department: Department | null) =>
    stats.filter((stat) => isOpen(stat.status) && (!department || stat.department === department)).reduce((sum, stat) => sum + stat.count, 0);

  return (
    <nav aria-label="Queue" className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
        <Logo />
        <div className="min-w-0 leading-tight">
          <p className="text-[15px] font-semibold tracking-tight">One Inbox</p>
          <p className="truncate text-xs text-ink-3">{user?.department ? DEPARTMENT_NAMES[user.department] : "All departments"}</p>
        </div>
        <button type="button" onClick={() => void logout()} className="icon-btn ml-auto hover:bg-surface" title={`Sign out ${user?.name ?? ""}`} aria-label="Sign out">
          <LogOut className="size-4" aria-hidden />
        </button>
      </div>

      <div className="space-y-2 px-3 pb-2">
        <label className="relative block">
          <span className="sr-only">Search records</span>
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-3" aria-hidden />
          <input type="search" value={view.q} maxLength={100} onChange={(e) => setView({ q: e.target.value })} placeholder="Plot, sender or words" className="field border-line pl-9" />
        </label>
        {isAdmin && (
          <label className="block">
            <span className="sr-only">Department</span>
            <select value={view.department ?? ""} onChange={(e) => setView({ department: (e.target.value || null) as Department | null })} className="field cursor-pointer border-line">
              <option value="">All departments ({openIn(null)})</option>
              {Department.options.map((department) => (
                <option key={department} value={department}>{DEPARTMENT_NAMES[department]} ({openIn(department)})</option>
              ))}
            </select>
          </label>
        )}
        <div className="flex gap-0.5 rounded-lg bg-line/70 p-0.5 text-[13px]" role="group" aria-label="Show">
          {VIEWS.map(({ status, label }) => (
            <ViewButton key={status} active={!unfiled && view.status === status} onClick={() => setView({ status })}>{label}</ViewButton>
          ))}
          {isAdmin && <ViewButton active={unfiled} onClick={() => setUnfiledOver(view)}>No record</ViewButton>}
        </div>
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {unfiled ? <Unfiled /> : <Rows rows={rows} error={queueError} showDepartment={isAdmin && !view.department} />}
      </div>
    </nav>
  );
}

function ViewButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`flex-1 cursor-pointer rounded-md px-1 py-1 font-medium whitespace-nowrap transition-colors ${active ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>
      {children}
    </button>
  );
}

function Rows({ rows, error, showDepartment }: { rows: DraftRow[] | null; error: string | null; showDepartment: boolean }) {
  const { state, open } = useWorkspace();
  if (error && !rows) return <p className="px-3 py-6 text-sm text-alert">{error}</p>;
  if (!rows) return <RowsLoading />;
  if (rows.length === 0) return <EmptyRows view={state.view} />;

  const groups =
    state.view.status === "OPEN"
      ? [
          { title: "Ready to review", items: rows.filter((row) => row.status === "PENDING_REVIEW") },
          { title: "Waiting for an answer", items: rows.filter((row) => row.status === "NEEDS_INFO") },
        ].filter(({ items }) => items.length > 0)
      : [{ title: null, items: rows }];

  return groups.map(({ title, items }) => (
    <section key={title ?? "all"} aria-label={title ?? "Records"} className="mb-3">
      {title && <h2 className="flex justify-between px-3 pt-2 pb-1 text-xs font-medium text-ink-3">{title}<span>{items.length}</span></h2>}
      <ul className="space-y-0.5">
        {items.map((row) => (
          <li key={row.id} className="animate-arrive">
            <QueueRow row={row} selected={row.id === state.recordId} unsaved={Object.keys(state.edits[row.id] ?? {}).length > 0} showDepartment={showDepartment} onOpen={() => open(row.id)} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

function EmptyRows({ view }: { view: QueueView }) {
  if (view.q) return <p className="px-3 py-6 text-sm text-ink-2">Nothing matches “{view.q}”.</p>;
  if (view.status !== "OPEN") return <p className="px-3 py-6 text-sm text-ink-2">No {view.status.toLowerCase()} records yet.</p>;
  return <p className="px-3 py-6 text-sm text-ink-2">Nothing is waiting. Paste a message into the copilot to file one.</p>;
}

function RowsLoading() {
  return (
    <div className="space-y-2 px-3 py-2" role="status" aria-label="Loading records">
      {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-line/60" />)}
    </div>
  );
}
