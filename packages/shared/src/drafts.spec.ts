import { describe, expect, it } from 'vitest';
import { CreateDraftInput, RECORD_SCHEMAS } from './index.js';

const complaint = {
  ...Object.fromEntries(Object.keys(RECORD_SCHEMAS.CUSTOMER_SERVICE.shape).map((key) => [key, null])),
  complaint: 'Street light is off',
};
const input = (changes: object = {}) => CreateDraftInput.safeParse({
  record: { department: 'CUSTOMER_SERVICE', fields: complaint },
  plot_id: null, owner_id: null, dealer_id: null, customer_id: null,
  summary: 'Street light complaint', confidence: 0.9, follow_up_question: null, question_reason: null, flags: [],
  ...changes,
});

describe('CreateDraftInput', () => {
  it('accepts a complete draft', () => expect(input().success).toBe(true));

  it.each([
    ['a status', { status: 'APPROVED' }],
    ['a message id', { message_id: 1 }],
    ['fields of another department', { record: { department: 'FINANCE', fields: complaint } }],
    ['an unknown department', { record: { department: 'LEGAL', fields: complaint } }],
    ['a blank question', { follow_up_question: '  ' }],
    ['a blank summary', { summary: '' }],
    ['an overlong summary', { summary: 'x'.repeat(301) }],
    ['an overlong question', { follow_up_question: 'x'.repeat(1001) }],
    ['an overlong field', { record: { department: 'CUSTOMER_SERVICE', fields: { ...complaint, complaint: 'x'.repeat(2001) } } }],
    ['a confidence above 1', { confidence: 1.2 }],
    ['a flag only the server may set', { flags: ['owner_mismatch'] }],
  ])('rejects %s', (_name, changes) => expect(input(changes).success).toBe(false));

  it('names the bad field, so the model can correct it', () => {
    const result = input({
      record: { department: 'CUSTOMER_SERVICE', fields: { ...complaint, contact_phone: '+923214455667' } },
    });
    expect(result.error?.issues[0].path).toEqual(['record', 'fields', 'contact_phone']);
  });
});
