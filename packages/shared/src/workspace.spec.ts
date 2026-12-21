import { describe, expect, it } from 'vitest';
import { fieldsOf, INITIAL_WORKSPACE, pendingEdits, toValue, withEdits, WorkspaceState } from './index.js';

const saved = { plot: 'A-118', token_pkr: 300000, client_name: 'Usman Tariq' };

describe('workspace state', () => {
  it('puts typed edits on top of the saved fields', () => {
    const fields = withEdits('SALES', saved, { token_pkr: { value: '4,00,000', by: 'copilot' }, client_name: { value: ' ', by: 'staff' } });
    expect(fields).toMatchObject({ plot: 'A-118', token_pkr: 400000, client_name: null, price_pkr: null });
  });

  it('drops edits that equal the saved value', () => {
    const edits = pendingEdits('SALES', saved, { token_pkr: { value: '300,000', by: 'staff' }, plot: { value: 'A-119', by: 'copilot' } });
    expect(edits).toEqual({ plot: { value: 'A-119', by: 'copilot' } });
  });

  it('ignores edits to fields the department does not have', () => {
    expect(withEdits('SALES', saved, { status: { value: 'APPROVED', by: 'copilot' } })).not.toHaveProperty('status');
  });

  it('accepts the initial state and rejects unknown keys', () => {
    expect(WorkspaceState.safeParse(INITIAL_WORKSPACE).success).toBe(true);
    expect(WorkspaceState.safeParse({ ...INITIAL_WORKSPACE, approved: true }).success).toBe(false);
  });
});

describe('form fields', () => {
  it('derives kinds and required flags from the record schema', () => {
    const byKey = new Map(fieldsOf('RECOVERY').map((meta) => [meta.key, meta]));
    expect(byKey.get('promise_date')).toMatchObject({ kind: 'date', required: true });
    expect(byKey.get('remaining_plan')).toMatchObject({ kind: 'longtext', required: false });
    expect(toValue(byKey.get('promise_amount_pkr')!, 'one lakh')).toBe('one lakh');
  });
});
