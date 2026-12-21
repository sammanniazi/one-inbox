"use client";

import type { AbstractAgent, InputContent, StateDeltaEvent } from "@ag-ui/client";
import { useAgent, useCopilotKit } from "@copilotkit/react-core/v2";
import { COPILOT_AGENT_ID } from "@one-inbox/shared";
import type { Operation } from "fast-json-patch";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useWorkspace } from "./workspace";

export interface Upload {
  url: string;
  mimeType: string;
}

export async function uploadFile(file: File): Promise<Upload> {
  const body = new FormData();
  body.append("file", file);
  return api<Upload>("/copilot/uploads", { method: "POST", body });
}

/**
 * Keeps the workspace and the copilot in step, in both directions. The workspace store is the
 * source of truth: it is pushed to the agent on every change, and the agent's deltas are applied
 * to the store, not to the agent's own copy. That way staff can keep typing during a run.
 */
function useSharedState(agent: AbstractAgent, onError: (message: string | null) => void) {
  const { state, applyDelta, refresh } = useWorkspace();
  const latest = useRef({ applyDelta, refresh });

  useEffect(() => {
    latest.current = { applyDelta, refresh };
  }, [applyDelta, refresh]);

  useEffect(() => {
    agent.setState(state);
  }, [agent, state]);

  useEffect(() => {
    const { unsubscribe } = agent.subscribe({
      onRunInitialized: () => onError(null),
      onStateDeltaEvent: ({ event }: { event: StateDeltaEvent }) => {
        latest.current.applyDelta(event.delta as Operation[]);
        return { stopPropagation: true };
      },
      // A tool may have drafted a record: show it now, not when the whole answer is done.
      onToolCallResultEvent: () => void latest.current.refresh(),
      onRunErrorEvent: ({ event }) => onError(event.message),
      onRunFailed: ({ error }) => onError(error.message),
      onRunFinalized: () => void latest.current.refresh(),
    });
    return unsubscribe;
  }, [agent, onError]);
}

export function useCopilot() {
  const { agent, isReady } = useAgent({ agentId: COPILOT_AGENT_ID, throttleMs: 40 });
  const { copilotkit } = useCopilotKit();
  const { state } = useWorkspace();
  const [error, setError] = useState<string | null>(null);
  useSharedState(agent, setError);

  const run = useCallback(async () => {
    setError(null);
    try {
      await copilotkit.runAgent({ agent });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
  }, [agent, copilotkit]);

  const send = useCallback((text: string, uploads: Upload[] = []) => {
    const parts: InputContent[] = uploads.map(({ url, mimeType }) => ({
      type: mimeType.startsWith("audio/") ? "audio" : "image",
      source: { type: "url", value: url, mimeType },
    }));
    if (text.trim()) parts.unshift({ type: "text", text: text.trim() });
    if (parts.length === 0) return;
    agent.setState(state);
    agent.addMessage({ id: crypto.randomUUID(), role: "user", content: uploads.length > 0 ? parts : text.trim() });
    void run();
  }, [agent, run, state]);

  const stop = useCallback(() => copilotkit.stopAgent({ agent }), [agent, copilotkit]);

  return { messages: agent.messages, running: agent.isRunning, ready: isReady, error, send, stop, retry: run };
}
