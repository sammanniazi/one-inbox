"use client";

import { useCallback, useState } from "react";
import { api, type WhatsappStatus } from "./api";
import { useLoader } from "./use-loader";

/** The WhatsApp connection, for the clerk only. Checked often while a phone is being linked, because the QR code changes. */
export function useWhatsapp(allowed: boolean) {
  const [status, setStatus] = useState<WhatsappStatus | null>(null);
  const load = useCallback(async () => {
    if (!allowed) return;
    const next = await api<WhatsappStatus>("/whatsapp").catch(() => null);
    if (next) setStatus(next);
  }, [allowed]);
  const linking = status?.state === "CONNECTING" || status?.state === "SCAN_QR";
  useLoader(load, linking ? 2_000 : 15_000);
  return { status, reload: load };
}
