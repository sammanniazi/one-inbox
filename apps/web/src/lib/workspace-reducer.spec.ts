import { INITIAL_WORKSPACE, type WorkspaceState } from "@one-inbox/shared";
import type { Operation } from "fast-json-patch";
import { describe, expect, it, vi } from "vitest";
import { workspaceReducer } from "./workspace-reducer";

const patch = (state: WorkspaceState, ...delta: Operation[]) => workspaceReducer(state, { type: "patch", delta });
const copilotEdit = { value: "400000", by: "copilot" as const };
const propose: Operation[] = [{ op: "add", path: "/edits/7", value: {} }, { op: "add", path: "/edits/7/token_pkr", value: copilotEdit }];

describe("workspaceReducer", () => {
  it("marks what staff type as theirs, and undoes one field at a time", () => {
    let state = workspaceReducer(INITIAL_WORKSPACE, { type: "edit", id: 7, field: "dealer", value: "Rehmat" });
    state = workspaceReducer(state, { type: "edit", id: 7, field: "plot", value: "A-118" });
    expect(state.edits["7"].dealer).toEqual({ value: "Rehmat", by: "staff" });
    expect(Object.keys(workspaceReducer(state, { type: "undo", id: 7, field: "dealer" }).edits["7"])).toEqual(["plot"]);
  });

  it("keeps what staff typed while the copilot was working on the same record", () => {
    const typing = workspaceReducer(INITIAL_WORKSPACE, { type: "edit", id: 7, field: "dealer", value: "Rehmat" });
    expect(patch(typing, ...propose).edits["7"]).toEqual({ dealer: { value: "Rehmat", by: "staff" }, token_pkr: copilotEdit });
  });

  it("applies an edit to a record whose edits were saved in the meantime", () => {
    expect(patch(INITIAL_WORKSPACE, propose[1]).edits["7"]).toEqual({ token_pkr: copilotEdit });
  });

  it("follows the copilot to another record and view", () => {
    const view = { status: "APPROVED", department: "SALES", q: "A-118" } as const;
    const state = patch(INITIAL_WORKSPACE, { op: "replace", path: "/view", value: view }, { op: "replace", path: "/recordId", value: 9 });
    expect(state).toMatchObject({ view, recordId: 9 });
  });

  it("ignores a change that would break the state", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(patch(INITIAL_WORKSPACE, { op: "replace", path: "/recordId", value: "nine" })).toBe(INITIAL_WORKSPACE);
    expect(patch(INITIAL_WORKSPACE, { op: "replace", path: "/nope/deep", value: 1 })).toBe(INITIAL_WORKSPACE);
    quiet.mockRestore();
  });
});
