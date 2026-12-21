"use client";

import { Department, DEPARTMENT_NAMES, type QueueView, type ViewStatus } from "@one-inbox/shared";
import { Search } from "lucide-react";
import { type ReactNode, useState } from "react";
import type { DraftRow } from "@/lib/api";
import { isOpen } from "@/lib/format";
import { useWorkspace } from "@/lib/workspace";
import { ChatList } from "../chat/chat-list";
import { QueueRow } from "./queue-row";
import { Unfiled } from "./unfiled";

const VIEWS: { status: ViewStatus; label: string }[] = [
  { status: "OPEN", label: "Open" },
  { status: "APPROVED", label: "Approved" },
  { status: "REJECTED", label: "Rejected" },
];

export function QueuePane() {
  const { state, rows, stats, queueError, setView, whatsapp, isClerk } = useWorkspace();
  const [showChats, setShowChats] = useState(false);
  const hasChats = whatsapp !== null && whatsapp.state !== "DISABLED";
  const { view } = state;
  // Remembers the view it was opened over: when the copilot changes the view, the queue comes back by itself.
  const [unfiledOver, setUnfiledOver] = useState<QueueView | null>(null);
  const unfiled = unfiledOver === view;
  const openIn = (department: Department | null) =>
    stats.filter((stat) => isOpen(stat.status) && (!department || stat.department === department)).reduce((sum, stat) => sum + stat.count, 0);

  const tabs = hasChats && (
    <div className="mx-3 mt-4 flex gap-0.5 rounded-lg bg-line/70 p-0.5 text-[13px]" role="group" aria-label="Queue or chats">
      <ViewButton active={!showChats} onClick={() => setShowChats(false)}>Records</ViewButton>
      <ViewButton active={showChats} onClick={() => setShowChats(true)}>WhatsApp chats</ViewButton>
    </div>
  );
  if (hasChats && showChats) return <nav aria-label="WhatsApp chats" className="flex h-full min-h-0 flex-col">{tabs}<ChatList /></nav>;

  return (
    <nav aria-label="Queue" className="flex h-full min-h-0 flex-col">
      {tabs}
      <div className={`space-y-2 px-3 pb-2 ${hasChats ? "pt-2" : "pt-4"}`}>
        <label className="relative block">
          <span className="sr-only">Search records</span>
          <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-ink-3" aria-hidden />
          <input type="search" value={view.q} maxLength={100} onChange={(e) => setView({ q: e.target.value })} placeholder="Plot, sender or words" className="field border-line pl-9" />
        </label>
        {isClerk && (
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
        <div className="flex gap-0.5 rounded-lg bg-line/70 p-0.5 text-xs" role="group" aria-label="Show">
          {VIEWS.map(({ status, label }) => (
            <ViewButton key={status} active={!unfiled && view.status === status} onClick={() => setView({ status })}>{label}</ViewButton>
          ))}
          {isClerk && <ViewButton active={unfiled} onClick={() => setUnfiledOver(view)}>No record</ViewButton>}
        </div>
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {unfiled ? <Unfiled /> : <Rows rows={rows} error={queueError} showDepartment={isClerk && !view.department} />}
      </div>
    </nav>
  );
}

function ViewButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`flex-1 cursor-pointer rounded-md px-1 py-1 font-medium whitespace-nowrap transition-colors ${active ? "bg-surface text-copilot shadow-sm" : "text-ink-2 hover:text-ink"}`}>
      {children}
    </button>
  );
}

function Rows({ rows, error, showDepartment }: { rows: DraftRow[] | null; error: string | null; showDepartment: boolean }) {
  const { state, open, isClerk } = useWorkspace();
  if (error && !rows) return <p className="px-3 py-6 text-sm text-alert">{error}</p>;
  if (!rows) return <RowsLoading />;
  if (rows.length === 0) return <EmptyRows view={state.view} />;

  const groups =
    state.view.status === "OPEN"
      ? [
          { title: "Details missing", items: rows.filter((row) => row.status === "NEEDS_INFO") },
          { title: isClerk ? "Sent to the department" : "Ready to review", items: rows.filter((row) => row.status === "PENDING_REVIEW") },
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
  const { isClerk } = useWorkspace();
  if (view.q) return <p className="px-3 py-6 text-sm text-ink-2">Nothing matches “{view.q}”.</p>;
  if (view.status !== "OPEN") return <p className="px-3 py-6 text-sm text-ink-2">No {view.status.toLowerCase()} records yet.</p>;
  return <p className="px-3 py-6 text-sm text-ink-2">Nothing is waiting.{isClerk && " To add a message yourself, open the copilot and paste it."}</p>;
}

function RowsLoading() {
  return (
    <div className="space-y-2 px-3 py-2" role="status" aria-label="Loading records">
      {[0, 1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-line/60" />)}
    </div>
  );
}
