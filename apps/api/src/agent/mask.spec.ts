import { describe, expect, it, vi } from 'vitest';
import type { LlmClient } from './llm.js';
import { maskBankDetails, unmaskBankDetails, withMaskedBankDetails } from './mask.js';

describe('maskBankDetails', () => {
  it.each([
    ['Account No: 0102-0105894321', 'Account No: ****4321'],
    ['Account No\n0102-0105894321', 'Account No\n****4321'],
    ['mera account number hai 123456789', 'mera account number hai ****6789'],
    ['A/C # 0102 0105 8943', 'A/C # ****8943'],
    ['اکاؤنٹ نمبر ۰۱۰۲۰۱۰۵۸۹۴۳۲۱', 'اکاؤنٹ نمبر ****4321'],
    ['paise 01020105894321 mein bheje', 'paise ****4321 mein bheje'],
    ['Transaction from account 01020105894321', 'Transaction from account ****4321'],
    ['HBL-01020105894321', 'HBL-****4321'],
    ['IBAN PK36 SCBL 0000 0011 2345 6702 bhej dein', 'IBAN ****6702 bhej dein'],
    ['PK36SCBL0000001123456702', '****6702'],
    ['card 4111 1111 1111 1111', 'card ****1111'],
    ['4111-1111-1111-1111', '****1111'],
    ['CNIC 35202-1234567-1', 'CNIC ****5671'],
    ['3520212345671', '****5671'],
    ['{"details":"account no 0102-0105894321","amount_pkr":500000}', '{"details":"account no ****4321","amount_pkr":500000}'],
  ])('hides the number in %j', (text, masked) => {
    expect(maskBankDetails(text)).toBe(masked);
    expect(maskBankDetails(masked)).toBe(masked);
    expect(unmaskBankDetails(masked, text)).toBe(text);
  });

  it.each([
    '0333-5551234', '+92 333 5551234', '923335551234', '0300 1234567', '042-35761234', '0321-4455667 44 lac mein',
    'client ka number 0333-5551234 hai', 'JazzCash account 0300-1234567',
    'TID: 0123456789', 'Ref# HBL-778812', 'Transaction ID: 712345678901', '"reference_no":"0123456789"',
    '18-12-2026 500000', '2026-12-18 09:00', '5,00,000/-', 'account mein 500000 jama karwa diye', 'Rs 44,000,000',
    'A/C ****4471 ETIHAD TOWN', 'Plot A-118, 5 marla', '{"plot_id":5,"price_pkr":4400000}', 'UAN 111-111-425',
  ])('leaves %j alone', (text) => expect(maskBankDetails(text)).toBe(text));
});

it('masks every message and tool result before the model sees it, but not our copy', async () => {
  const chat = vi.fn<LlmClient['chat']>().mockResolvedValue({ content: 'ok', toolCalls: [], usage: { inputTokens: 1, outputTokens: 1 } });
  const secret = 'account no 0102-0105894321';
  const history = [
    { role: 'system', content: secret },
    { role: 'user', content: secret },
    { role: 'user', content: [{ type: 'text', text: secret }] },
    { role: 'assistant', content: secret, toolCalls: [{ id: 'c', name: 't', arguments: JSON.stringify({ secret }) }] },
    { role: 'tool', toolCallId: 'c', content: JSON.stringify({ secret }) },
  ] as const;
  await withMaskedBankDetails({ model: 'm', chat }).chat(history, []);
  const sent = JSON.stringify(chat.mock.calls[0][0]);
  expect(sent).not.toContain('0105894321');
  expect(sent.match(/\*{4}4321/g)).toHaveLength(6);
  expect(JSON.stringify(history)).toContain('0105894321');
});
