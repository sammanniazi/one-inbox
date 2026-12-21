import { type QueueView, WorkspaceState } from "@one-inbox/shared";
import { applyPatch, type Operation } from "fast-json-patch";

export type WorkspaceAction =
  | { type: "view"; view: Partial<QueueView> }
  | { type: "open"; id: number | null }
  | { type: "edit"; id: number; field: string; value: string }
  | { type: "undo"; id: number; field: string }
  | { type: "clear"; id: number }
  /** Changes the copilot streamed during its run. */
  | { type: "patch"; delta: Operation[] };

/** The one place the shared state changes, whoever changes it: a click, a keystroke or the copilot. */
export function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case "view":
      return { ...state, view: { ...state.view, ...action.view } };
    case "open":
      return { ...state, recordId: action.id };
    case "edit": {
      const edit = { value: action.value, by: "staff" as const };
      return { ...state, edits: { ...state.edits, [action.id]: { ...state.edits[action.id], [action.field]: edit } } };
    }
    case "undo": {
      return { ...state, edits: { ...state.edits, [action.id]: without(state.edits[action.id] ?? {}, action.field) } };
    }
    case "clear": {
      return { ...state, edits: without(state.edits, String(action.id)) };
    }
    case "patch":
      return patched(state, action.delta);
  }
}

const without = <T,>(entries: Record<string, T>, key: string): Record<string, T> => Object.fromEntries(Object.entries(entries).filter(([name]) => name !== key));

function patched(state: WorkspaceState, delta: Operation[]): WorkspaceState {
  const next = structuredClone(state);
  // Staff may have started or saved edits on this record while the copilot was working. So a
  // record's entry is created only if it is missing, and never replaced as a whole.
  for (const { path } of delta) {
    const id = /^\/edits\/(\d+)/.exec(path)?.[1];
    if (id) next.edits[id] ??= {};
  }
  const changes = delta.filter(({ path }) => !/^\/edits\/\d+$/.test(path));
  try {
    const parsed = WorkspaceState.safeParse(applyPatch(next, changes, true).newDocument);
    return parsed.success ? parsed.data : state;
  } catch (error) {
    console.error("Ignored an invalid state change from the copilot", error);
    return state;
  }
}
