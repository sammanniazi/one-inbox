import { describe, expect, it } from 'vitest';
import { DEPARTMENTS, RECORD_SCHEMAS, missingRequiredFields, type Department } from './index.js';

/** A record with every field null except the given ones. */
function record(department: Department, fields: Record<string, unknown>) {
  const blank = Object.fromEntries(
    Object.keys(RECORD_SCHEMAS[department].shape).map((key) => [key, null]),
  );
  return { ...blank, ...fields };
}

const briefCases: [string, Department, Record<string, unknown>][] = [
  ['brief-1', 'SALES', { plot: 'A-118', size_marla: 5, client_name: 'Usman Tariq', client_phone: '0321-4455667', price_pkr: 4400000, token_pkr: 300000, token_method: 'cash', installment_years: 3, dealer: 'Rehmat Estate' }],
  ['brief-2 finance', 'FINANCE', { plot: 'A-133', request_type: 'LATE_FEE_DISPUTE', payment_date: '2026-12-05' }],
  ['brief-2 complaint', 'CUSTOMER_SERVICE', { plot: 'A-133', complaint: 'street light' }],
  ['brief-3', 'RECOVERY', { plot: 'B-117', owner_name: 'Zubair Ahmed', installments_due: 3, promise_amount_pkr: 100000, promise_date: '2026-12-25' }],
  ['brief-4', 'MARKETING_LEADS', { lead_name: 'Ahmed Raza', phone: '0312-9988776', size_marla: 5, budget_pkr: 4000000 }],
];

describe('RECORD_SCHEMAS', () => {
  it('has one schema per department', () => {
    expect(Object.keys(RECORD_SCHEMAS).sort()).toEqual([...DEPARTMENTS].sort());
  });

  it.each(briefCases)('accepts %s as a complete %s record', (_id, department, fields) => {
    const value = record(department, fields);
    expect(RECORD_SCHEMAS[department].parse(value)).toEqual(value);
    expect(missingRequiredFields(department, value)).toEqual([]);
  });

  it.each([
    ['fractional money', { price_pkr: 4400000.5 }],
    ['negative money', { price_pkr: -1 }],
    ['unnormalised phone', { client_phone: '+923214455667' }],
    ['malformed plot code', { plot: 'plot 118' }],
    ['unknown field', { approved: true }],
  ])('rejects %s', (_name, fields) => {
    expect(RECORD_SCHEMAS.SALES.safeParse(record('SALES', fields)).success).toBe(false);
  });

  it('rejects an impossible date', () => {
    const value = record('RECOVERY', { promise_date: '2026-02-30' });
    expect(RECORD_SCHEMAS.RECOVERY.safeParse(value).success).toBe(false);
  });
});

describe('missingRequiredFields', () => {
  it('reports the missing contact on brief-5 so the agent asks instead of guessing', () => {
    const value = record('MARKETING_LEADS', { block: 'D', size_marla: 10, budget_min_pkr: 7500000, budget_max_pkr: 8000000 });
    expect(missingRequiredFields('MARKETING_LEADS', value)).toEqual(['lead_name', 'phone']);
  });

  it('treats blank text as missing', () => {
    const value = record('CUSTOMER_SERVICE', { complaint: '   ' });
    expect(missingRequiredFields('CUSTOMER_SERVICE', value)).toEqual(['complaint']);
  });
});
