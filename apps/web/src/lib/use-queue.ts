"use client";

import type { QueueView } from "@one-inbox/shared";
import { useCallback, useRef, useState } from "react";
import { api, type DraftRow, errorText, type Stat } from "./api";
import { useLoader } from "./use-loader";

const REFRESH_MS = 10_000;

/** The records matching the current view, refreshed as colleagues and the agent work. */
export function useQueue(view: QueueView) {
  const [rows, setRows] = useState<DraftRow[] | null>(null);
  const [stats, setStats] = useState<Stat[]>([]);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);
  const { status, department, q } = view;

  const load = useCallback(async () => {
    const request = ++latest.current;
    const params = new URLSearchParams({ limit: "200", status });
    if (department) params.set("department", department);
    if (q.trim()) params.set("q", q.trim());
    try {
      const [records, counts] = await Promise.all([api<DraftRow[]>(`/drafts?${params}`), api<Stat[]>("/drafts/stats")]);
      if (request !== latest.current) return; // a newer search or refresh has started
      setRows(records);
      setStats(counts);
      setError(null);
    } catch (err) {
      if (request === latest.current) setError(errorText(err));
    }
  }, [status, department, q]);

  useLoader(load, REFRESH_MS);
  return { rows, stats, error, reload: load };
}
