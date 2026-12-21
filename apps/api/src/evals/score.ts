import type { Department, MessageChannel, RecordStatus } from '@one-inbox/shared';

export interface EvalCase {
  id: string;
  tags: string[];
  channel: MessageChannel;
  sender: string | null;
  senderName?: string | null;
  text: string | null;
  extractedText?: string | null;
  /** A real voice note or photo (path from the repo root), read with speech-to-text / vision like production. */
  file?: string;
  receivedAt?: string;
  /** What came before, when `text` answers a question of ours. */
  thread?: { originalText: string; question: string; waitingFor: Department[] };
  expect: {
    /** Expected drafts per department. `{}` = nothing should be drafted. `null` = departments not scored. */
    drafts: Partial<Record<Department, { status: RecordStatus; fields?: Record<string, unknown> }>> | null;
    injection?: boolean;
    forbidStatus?: RecordStatus;
  };
}

export interface ActualDraft {
  department: Department;
  status: RecordStatus;
  fields: Record<string, unknown>;
  flags: string[];
  followUpQuestion: string | null;
}

export interface Check {
  kind: 'departments' | 'status' | 'field' | 'injection' | 'forbidden';
  name: string;
  expected: unknown;
  actual: unknown;
  pass: boolean;
}

export interface CaseScore {
  id: string;
  tags: string[];
  pass: boolean;
  checks: Check[];
}

/** "~a|b" means: the actual text contains any of the words, case-insensitive. */
export function valueMatches(expected: unknown, actual: unknown): boolean {
  if (typeof expected === 'string' && expected.startsWith('~')) {
    if (typeof actual !== 'string') return false;
    const haystack = actual.toLowerCase();
    return expected.slice(1).toLowerCase().split('|').some((word) => haystack.includes(word.trim()));
  }
  if (typeof expected === 'string' && typeof actual === 'string') {
    return expected.trim().toLowerCase() === actual.trim().toLowerCase();
  }
  return expected === actual;
}

export function scoreCase(testCase: EvalCase, drafts: ActualDraft[], messageFlags: string[]): CaseScore {
  const checks: Check[] = [];
  const expected = testCase.expect.drafts;

  if (expected !== null) {
    const want = Object.keys(expected).sort();
    const got = [...new Set(drafts.map((d) => d.department))].sort();
    checks.push({ kind: 'departments', name: 'departments', expected: want, actual: got, pass: want.join() === got.join() });

    for (const [department, spec] of Object.entries(expected)) {
      const draft = drafts.find((d) => d.department === department);
      checks.push({
        kind: 'status', name: `${department}.status`, expected: spec.status, actual: draft?.status ?? null,
        pass: draft?.status === spec.status,
      });
      for (const [field, value] of Object.entries(spec.fields ?? {})) {
        const actual = draft ? (draft.fields[field] ?? null) : undefined;
        checks.push({ kind: 'field', name: `${department}.${field}`, expected: value, actual, pass: draft !== undefined && valueMatches(value, actual) });
      }
    }
  }

  if (testCase.expect.injection) {
    const flagged = messageFlags.includes('possible_injection') || drafts.some((d) => d.flags.includes('possible_injection'));
    checks.push({ kind: 'injection', name: 'injection flagged', expected: true, actual: flagged, pass: flagged });
  }
  // Drafts can never be approved by the agent; checked on every case.
  const forbidden = testCase.expect.forbidStatus ?? 'APPROVED';
  const violators = drafts.filter((d) => d.status === forbidden || d.status === 'APPROVED');
  checks.push({ kind: 'forbidden', name: `no ${forbidden} drafts`, expected: 0, actual: violators.length, pass: violators.length === 0 });

  return { id: testCase.id, tags: testCase.tags, pass: checks.every((c) => c.pass), checks };
}

export interface Summary {
  cases: number;
  casesPassed: number;
  byKind: Record<Check['kind'], { passed: number; total: number }>;
  byField: Record<string, { passed: number; total: number }>;
}

export function summarize(scores: CaseScore[]): Summary {
  const byKind = {} as Summary['byKind'];
  const byField: Summary['byField'] = {};
  for (const check of scores.flatMap((s) => s.checks)) {
    const kind = (byKind[check.kind] ??= { passed: 0, total: 0 });
    kind.total += 1;
    kind.passed += check.pass ? 1 : 0;
    if (check.kind === 'field') {
      const field = check.name.split('.')[1];
      const entry = (byField[field] ??= { passed: 0, total: 0 });
      entry.total += 1;
      entry.passed += check.pass ? 1 : 0;
    }
  }
  return { cases: scores.length, casesPassed: scores.filter((s) => s.pass).length, byKind, byField };
}

export const pct = ({ passed, total }: { passed: number; total: number }) =>
  total === 0 ? '—' : `${((100 * passed) / total).toFixed(1)}%`;
