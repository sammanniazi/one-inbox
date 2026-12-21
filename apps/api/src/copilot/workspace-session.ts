import { type Activity, INITIAL_WORKSPACE, WorkspaceState } from '@one-inbox/shared';
import type { Operation } from 'fast-json-patch';

type Emit = (delta: Operation[]) => void;

/**
 * The run's copy of the shared state. Every change goes through a method here, which updates the
 * copy and sends the web app a delta for just that path, so a staff member typing in another
 * field during the run loses nothing.
 */
export class WorkspaceSession {
  private current: WorkspaceState;

  constructor(
    raw: unknown,
    private readonly emit: Emit,
  ) {
    // The browser sends the state, so it is checked like any other input.
    const parsed = WorkspaceState.safeParse(raw);
    this.current = structuredClone(parsed.success ? parsed.data : INITIAL_WORKSPACE);
  }

  get state(): Readonly<WorkspaceState> {
    return this.current;
  }

  show(view: WorkspaceState['view']) {
    this.current.view = view;
    this.emit([{ op: 'replace', path: '/view', value: view }]);
  }

  open(recordId: number | null) {
    this.current.recordId = recordId;
    this.emit([{ op: 'replace', path: '/recordId', value: recordId }]);
  }

  propose(recordId: number, values: Readonly<Record<string, string>>) {
    const id = String(recordId);
    const delta: Operation[] = [];
    if (!this.current.edits[id]) {
      this.current.edits[id] = {};
      delta.push({ op: 'add', path: `/edits/${id}`, value: {} });
    }
    for (const [field, value] of Object.entries(values)) {
      const edit = { value, by: 'copilot' as const };
      this.current.edits[id][field] = edit;
      delta.push({ op: 'add', path: `/edits/${id}/${field}`, value: edit });
    }
    this.emit(delta);
  }

  track(activity: Activity) {
    this.current.activity = activity;
    this.emit([{ op: 'replace', path: '/activity', value: activity }]);
  }
}
