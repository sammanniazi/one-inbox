"use client";

import { useCallback, useState } from "react";
import { api } from "./api";
import { useLoader } from "./use-loader";

type AiStatus = "checking" | "on" | "off";
/** Fixed while the server runs, so it is asked for once per page load. */
let known: AiStatus = "checking";

/** Whether this deployment has an OpenAI key. Reviewing works either way. */
export function useAiStatus(): AiStatus {
  const [status, setStatus] = useState(known);
  const load = useCallback(async () => {
    if (known === "checking") {
      const health = await api<{ model: string }>("/health").catch(() => null);
      if (health) known = health.model === "not-configured" ? "off" : "on";
    }
    setStatus(known === "checking" ? "on" : known);
  }, []);
  useLoader(load);
  return status;
}
