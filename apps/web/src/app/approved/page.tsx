"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { DeptBadge } from "@/components/badges";
import { api, DEPARTMENT_LABELS, formatPkr, humanize, type Department } from "@/lib/api";
import { useSession } from "@/lib/session";

type Approved = { id: number; draftId: number; department: Department; fields: Record<string, unknown>; approvedAt: string; approvedBy: string; summary: string | null };

export default function ApprovedPage() {
  return (
    <AppShell>
      <ApprovedList />
    </AppShell>
  );
}

function ApprovedList() {
  const { user } = useSession();
  const [rows, setRows] = useState<Approved[] | null>(null);
  const [department, setDepartment] = useState<Department | "">("");

  useEffect(() => {
    api<Approved[]>(`/approved${department ? `?department=${department}` : ""}`).then(setRows).catch(() => setRows([]));
  }, [department]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Approved records</h1>
          <p className="text-sm text-gray-500">Final department records. Each was approved by a staff member and can no longer be changed.</p>
        </div>
        {!user?.department && (
          <select className="input w-auto" value={department} onChange={(e) => setDepartment(e.target.value as Department | "")} aria-label="Department">
            <option value="">All departments</option>
            {(Object.keys(DEPARTMENT_LABELS) as Department[]).map((d) => <option key={d} value={d}>{DEPARTMENT_LABELS[d]}</option>)}
          </select>
        )}
      </div>
      <div className="card divide-y divide-gray-100">
        {rows === null && <p className="p-6 text-sm text-gray-500">Loading…</p>}
        {rows?.length === 0 && <p className="p-6 text-sm text-gray-500">No approved records yet.</p>}
        {rows?.map((r) => (
          <div key={r.id} className="p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-mono text-xs text-gray-500">REC-{String(r.id).padStart(5, "0")}</span>
              <DeptBadge department={r.department} />
              <span className="font-medium">{r.summary}</span>
              <span className="ml-auto text-xs text-gray-500">by {r.approvedBy}, {new Date(r.approvedAt).toLocaleString("en-PK")}</span>
              <Link href={`/drafts/${r.draftId}`} className="text-xs text-brand-700 underline">view</Link>
            </div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-4">
              {Object.entries(r.fields).filter(([, v]) => v !== null).map(([k, v]) => (
                <div key={k}><dt className="text-gray-500">{humanize(k)}</dt><dd dir="auto" className="text-gray-900">{k.endsWith("_pkr") ? formatPkr(v) : String(v)}</dd></div>
              ))}
            </dl>
          </div>
        ))}
      </div>
    </div>
  );
}
