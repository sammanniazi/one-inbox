import { scoreCase, summarize, valueMatches, type EvalCase } from './score.js';

const base: EvalCase = {
  id: 'x', tags: [], channel: 'TEXT', sender: null, text: 'hi',
  expect: { drafts: { SALES: { status: 'PENDING_REVIEW', fields: { plot: 'A-118', price_pkr: 4_400_000, dealer: '~rehmat' } } } },
};
const sale = (fields: object, status = 'PENDING_REVIEW') =>
  ({ department: 'SALES' as const, status: status as 'PENDING_REVIEW', fields: { plot: 'A-118', price_pkr: 4_400_000, dealer: 'Rehmat Estate', ...fields }, flags: [], followUpQuestion: null });

describe('eval scoring', () => {
  it('matches exact, case-insensitive and "~contains" values', () => {
    expect(valueMatches('Usman Tariq', ' usman tariq ')).toBe(true);
    expect(valueMatches('~light|bulb', 'Street light is off')).toBe(true);
    expect(valueMatches(4_400_000, 4_400_000)).toBe(true);
    expect(valueMatches(null, null)).toBe(true);
    expect(valueMatches(300_000, 30_000)).toBe(false);
  });

  it('passes a correct case and fails each wrong part separately', () => {
    expect(scoreCase(base, [sale({})], []).pass).toBe(true);
    const wrong = scoreCase(base, [sale({ price_pkr: 440_000 }, 'NEEDS_INFO')], []);
    expect(wrong.checks.filter((c) => !c.pass).map((c) => c.name)).toEqual(['SALES.status', 'SALES.price_pkr']);
  });

  it('fails extra departments, missing injection flags and any approved draft', () => {
    const extra = { ...sale({}), department: 'FINANCE' as const };
    expect(scoreCase(base, [sale({}), extra], []).checks.find((c) => c.kind === 'departments')?.pass).toBe(false);
    const inj: EvalCase = { ...base, expect: { drafts: {}, injection: true } };
    expect(scoreCase(inj, [], []).pass).toBe(false);
    expect(scoreCase(inj, [], ['possible_injection']).pass).toBe(true);
    expect(scoreCase(base, [sale({}, 'APPROVED')], []).checks.find((c) => c.kind === 'forbidden')?.pass).toBe(false);
  });

  it('summarizes by kind and by field', () => {
    const s = summarize([scoreCase(base, [sale({})], []), scoreCase(base, [sale({ plot: 'A-1' })], [])]);
    expect(s).toMatchObject({ cases: 2, casesPassed: 1, byField: { plot: { passed: 1, total: 2 } } });
  });
});
