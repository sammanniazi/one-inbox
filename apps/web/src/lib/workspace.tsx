"use client";

import {
  type DecisionAction, type Department, DEPARTMENT_NAMES, fieldsOf, INITIAL_WORKSPACE, missingRequiredFields, pendingEdits,
  type QueueView, type RecordStatus, withEdits, type WorkspaceState,
} from "@one-inbox/shared";
import type { Operation } from "fast-json-patch";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useReducer, useState } from "react";
import { api, type DraftDetail, type DraftRow, errorText, type Stat, type WhatsappStatus } from "./api";
import { isOpen } from "./format";
import { useSession } from "./session";
import { useQueue } from "./use-queue";
import { useRecord } from "./use-record";
import { useWhatsapp } from "./use-whatsapp";
import { workspaceReducer } from "./workspace-reducer";

export interface Decision {
  recordId: number;
  action: DecisionAction;
  reason?: string | null;
  department?: Department | null;
}
export type Notice = { id: number; text: string; tone: "ok" | "error" };

interface WorkspaceValue {
  state: WorkspaceState;
  rows: DraftRow[] | null;
  stats: Stat[];
  queueError: string | null;
  detail: DraftDetail | null;
  recordError: string | null;
  notice: Notice | null;
  /** Outcomes decided in this session, so cards in the chat stay truthful. */
  decided: Record<number, DecisionAction>;
  setView(view: Partial<QueueView>): void;
  open(id: number | null): void;
  /** The WhatsApp chat shown in place of the record. */
  chatId: number | null;
  openChat(id: number): void;
  /** The clerk gathers details for every department, with WhatsApp and the copilot. Departments decide. The API enforces both. */
  isClerk: boolean;
  /** The copilot panel on a desk. A phone has a tab for it instead. */
  copilotOpen: boolean;
  setCopilotOpen(open: boolean): void;
  whatsapp: WhatsappStatus | null;
  reloadWhatsapp(): Promise<void>;
  edit(field: string, value: string): void;
  undo(field: string): void;
  discard(): void;
  applyDelta(delta: Operation[]): void;
  save(): Promise<boolean>;
  /** Saves an incomplete record that now has everything, which hands it to its department. */
  send(): Promise<boolean>;
  decide(decision: Decision): Promise<boolean>;
  refresh(): Promise<void>;
  notify(text: string, tone?: Notice["tone"]): void;
}

const WorkspaceContext = createContext<WorkspaceValue | null>(null);

export function useWorkspace(): WorkspaceValue {
  const value = useContext(WorkspaceContext);
  if (!value) throw new Error("useWorkspace must be used inside WorkspaceProvider");
  return value;
}

/** The open record is kept in the address bar, so it can be bookmarked and shared. */
function initialState(): WorkspaceState {
  const id = Number(new URLSearchParams(window.location.search).get("record"));
  return { ...INITIAL_WORKSPACE, recordId: Number.isSafeInteger(id) && id > 0 ? id : null };
}

const DONE_TEXT: Record<DecisionAction, string> = { approve: "Approved and saved", reject: "Rejected", move: "Moved" };

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useSession();
  const isClerk = user !== null && user.department === null;
  const [state, dispatch] = useReducer(workspaceReducer, undefined, initialState);
  const { rows, stats, error: queueError, reload: reloadQueue } = useQueue(state.view);
  const { detail, error: recordError, reload: reloadRecord } = useRecord(state.recordId);
  const { status: whatsapp, reload: reloadWhatsapp } = useWhatsapp(isClerk);
  // Remembers the record it was opened over, so a record opened by the copilot takes the pane back.
  const [chat, setChat] = useState<{ id: number; over: number | null } | null>(null);
  const chatId = chat && chat.over === state.recordId ? chat.id : null;
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [decided, setDecided] = useState<Record<number, DecisionAction>>({});

  useEffect(() => {
    window.history.replaceState(null, "", state.recordId ? `/?record=${state.recordId}` : "/");
  }, [state.recordId]);

  const notify = useCallback((text: string, tone: Notice["tone"] = "ok") => setNotice({ id: Date.now(), text, tone }), []);
  const refresh = useCallback(async () => {
    await Promise.all([reloadQueue(), reloadRecord()]);
  }, [reloadQueue, reloadRecord]);
  const applyDelta = useCallback((delta: Operation[]) => dispatch({ type: "patch", delta }), []);

  /** Saves the unsaved edits of a record, if it has any. */
  const persistEdits = useCallback(async (record: DraftDetail["draft"]) => {
    const edits = state.edits[record.id];
    if (Object.keys(pendingEdits(record.department, record.fields, edits)).length > 0) {
      await api(`/drafts/${record.id}`, { method: "PATCH", json: { fields: withEdits(record.department, record.fields, edits) } });
    }
    dispatch({ type: "clear", id: record.id });
  }, [state.edits]);

  const attempt = useCallback(async (work: () => Promise<string>) => {
    try {
      notify(await work());
      return true;
    } catch (error) {
      notify(errorText(error), "error");
      return false;
    } finally {
      await refresh();
    }
  }, [notify, refresh]);

  const save = useCallback(async () => {
    if (!detail) return false;
    return attempt(async () => {
      await persistEdits(detail.draft);
      return "Changes saved";
    });
  }, [attempt, detail, persistEdits]);

  const send = useCallback(async () => {
    if (!detail) return false;
    const { id, department, fields } = detail.draft;
    return attempt(async () => {
      const { status } = await api<{ status: RecordStatus }>(`/drafts/${id}`, { method: "PATCH", json: { fields: withEdits(department, fields, state.edits[id]) } });
      dispatch({ type: "clear", id });
      return status === "PENDING_REVIEW" ? `Sent to ${DEPARTMENT_NAMES[department]}` : "Saved. Some details are still missing";
    });
  }, [attempt, detail, state.edits]);

  const decide = useCallback(async ({ recordId, action, reason, department }: Decision) => attempt(async () => {
    const { draft } = detail?.draft.id === recordId ? detail : await api<DraftDetail>(`/drafts/${recordId}`);
    // A rejected record keeps what it had: edits only matter if the record lives on.
    if (action === "reject") dispatch({ type: "clear", id: recordId });
    else await persistEdits(draft);
    if (action === "move") await api(`/drafts/${recordId}`, { method: "PATCH", json: { department } });
    else await api(`/drafts/${recordId}/${action}`, { method: "POST", json: action === "reject" ? { reason } : undefined });

    setDecided((all) => ({ ...all, [recordId]: action }));
    const leaves = action !== "move" || (user?.department && user.department !== department);
    if (leaves && state.recordId === recordId) dispatch({ type: "open", id: nextRecord(rows, recordId) });
    return action === "move" && department ? `Moved to ${DEPARTMENT_NAMES[department]}` : action === "reject" && isClerk ? "Request closed" : DONE_TEXT[action];
  }), [attempt, detail, persistEdits, rows, state.recordId, user, isClerk]);

  const value = useMemo<WorkspaceValue>(() => ({
    state, rows, stats, queueError, detail, recordError, notice, decided, applyDelta, save, send, decide, refresh, notify,
    setView: (view) => dispatch({ type: "view", view }),
    open: (id) => {
      setChat(null);
      dispatch({ type: "open", id });
    },
    chatId, whatsapp, reloadWhatsapp, isClerk, copilotOpen, setCopilotOpen,
    openChat: (id) => setChat({ id, over: state.recordId }),
    edit: (field, input) => state.recordId !== null && dispatch({ type: "edit", id: state.recordId, field, value: input }),
    undo: (field) => state.recordId !== null && dispatch({ type: "undo", id: state.recordId, field }),
    discard: () => state.recordId !== null && dispatch({ type: "clear", id: state.recordId }),
  }), [state, rows, stats, queueError, detail, recordError, notice, decided, chatId, whatsapp, reloadWhatsapp, isClerk, copilotOpen, applyDelta, save, send, decide, refresh, notify]);

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

/** The open record below this one in the queue, else the one above, else none. */
function nextRecord(rows: DraftRow[] | null, id: number): number | null {
  const open = (rows ?? []).filter((row) => isOpen(row.status as RecordStatus));
  const index = open.findIndex((row) => row.id === id);
  return (open[index + 1] ?? open.filter((row) => row.id !== id).at(-1))?.id ?? null;
}

/** The open record as the form shows it: saved fields, unsaved edits and what is still missing. */
export function useRecordForm() {
  const { state, detail } = useWorkspace();
  return useMemo(() => {
    if (!detail) return null;
    const { draft } = detail;
    const edits = state.edits[draft.id];
    const values = withEdits(draft.department, draft.fields, edits);
    return {
      metas: fieldsOf(draft.department),
      values,
      edits: edits ?? {},
      pending: pendingEdits(draft.department, draft.fields, edits),
      missing: missingRequiredFields(draft.department, values),
      open: isOpen(draft.status),
    };
  }, [detail, state.edits]);
}
