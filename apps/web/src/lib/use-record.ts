"use client";

import { useCallback, useRef, useState } from "react";
import { api, ApiError, type DraftDetail, errorText } from "./api";
import { useLoader } from "./use-loader";

type Loaded = { id: number; detail: DraftDetail | null; error: string | null };

/** The open record as saved on the server; unsaved edits live in the shared state. */
export function useRecord(id: number | null) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    if (id === null) return;
    try {
      const detail = await api<DraftDetail>(`/drafts/${id}`);
      if (request === latest.current) setLoaded({ id, detail, error: null });
    } catch (err) {
      const gone = err instanceof ApiError && err.status === 404;
      if (request === latest.current) setLoaded({ id, detail: null, error: gone ? "This record belongs to another department, or was removed." : errorText(err) });
    }
  }, [id]);

  useLoader(load);
  // While the next record loads, show nothing instead of the previous one under the new selection.
  const current = loaded?.id === id ? loaded : null;
  return { detail: current?.detail ?? null, error: current?.error ?? null, reload: load };
}
