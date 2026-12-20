import { z } from 'zod';
import { PaymentMethod, Pkr } from './records.js';
import { LookupResult } from './tools.js';

export const CUSTOMER_KINDS = ['LEAD', 'CUSTOMER'] as const;
export const PAYMENT_KINDS = ['TOKEN', 'DOWN_PAYMENT', 'INSTALLMENT', 'LATE_FEE'] as const;

/** `+92 321 4455667`, `03214455667` → `0321-4455667`. Null when not exactly one mobile number. */
export function normalizePhone(value: string): string | null {
  const ascii = value.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) & 0xf));
  const match = /^(?:(?:\+|00)?92)?0?(3\d{2})(\d{7})$/.exec(ascii.replace(/[\s().-]/g, ''));
  return match ? `0${match[1]}-${match[2]}` : null;
}

/** A lookup key: null when not stated, never blank. */
const key = (description: string) =>
  z.string().trim().regex(/\S/).nullable().describe(`${description} Null if not stated.`);
/** Names are stored in English letters, so Urdu script would never match. */
const nameKey = (description: string) =>
  key(`${description} Write it in English letters even if the message is in Urdu script.`);
const rowId = z.int().positive();
const phoneKey = key('Mobile number in any format.');
const anyKey = (input: object) => Object.values(input).some((value) => value !== null);

const matchFields = {
  /** Never the full number: an injected message must not be able to extract it. */
  phone_last4: z.string().regex(/^\d{4}$/),
  /** Null when the lookup was not by name. */
  name_match: z.enum(['exact', 'similar']).nullable(),
};
const lookupFields = { result: LookupResult, total_matches: z.int().nonnegative() };

export const FindOwnerInput = z
  .strictObject({
    owner_id: rowId.nullable().describe('Owner id returned by find_plot. Null if unknown.'),
    membership_no: key('Membership number such as "ET-0001".'),
    phone: phoneKey,
    name: nameKey('Owner name.'),
  })
  .refine(anyKey, 'Provide an owner_id, membership_no, phone or name');

export const FindOwnerOutput = z.strictObject({
  ...lookupFields,
  owners: z.array(
    z.strictObject({ owner_id: rowId, membership_no: z.string(), name: z.string(), ...matchFields }),
  ),
});

export const FindDealerInput = z
  .strictObject({
    phone: phoneKey,
    agency_name: nameKey('Agency name such as "Rehmat Estate".'),
    agent_name: nameKey('Name of the person at the agency.'),
  })
  .refine(anyKey, 'Provide a phone, agency_name or agent_name');

export const FindDealerOutput = z.strictObject({
  ...lookupFields,
  dealers: z.array(
    z.strictObject({ dealer_id: rowId, agency_name: z.string(), agent_name: z.string(), ...matchFields }),
  ),
});

export const FindCustomerInput = z
  .strictObject({ phone: phoneKey, name: nameKey('Customer name.') })
  .refine(anyKey, 'Provide a phone or name');

export const FindCustomerOutput = z.strictObject({
  ...lookupFields,
  customers: z.array(
    z.strictObject({
      customer_id: rowId,
      name: z.string(),
      kind: z.enum(CUSTOMER_KINDS),
      ...matchFields,
      phone_last4: matchFields.phone_last4.nullable(),
    }),
  ),
});

const plotId = rowId.describe('Plot id returned by find_plot.');

export const GetDuesInput = z.strictObject({ plot_id: plotId });

export const GetDuesOutput = z.strictObject({
  result: z.enum(['due', 'clear', 'no_plan', 'plot_not_found']),
  as_of: z.iso.date(),
  owner_id: rowId.nullable(),
  /** Leaves out installments where only a late fee is owed. */
  unpaid_installments: z.int().nonnegative(),
  total_outstanding_pkr: Pkr,
  installments: z.array(
    z.strictObject({
      seq: z.int(),
      due_date: z.iso.date(),
      amount_pkr: Pkr,
      late_fee_pkr: Pkr,
      late_fee_charged_on: z.iso.date().nullable(),
      paid_pkr: Pkr,
      outstanding_pkr: Pkr,
    }),
  ),
});

export const GetPaymentsInput = z
  .strictObject({
    plot_id: plotId,
    from_date: z.iso.date().nullable().describe('Earliest payment date, inclusive. Null for no limit.'),
    to_date: z.iso.date().nullable().describe('Latest payment date, inclusive. Null for no limit.'),
  })
  .refine(
    ({ from_date, to_date }) => !from_date || !to_date || from_date <= to_date,
    'from_date must not be after to_date',
  );

export const GetPaymentsOutput = z.strictObject({
  result: z.enum(['found', 'none', 'plot_not_found']),
  total_matches: z.int().nonnegative(),
  payments: z.array(
    z.strictObject({
      receipt_no: z.string(),
      kind: z.enum(PAYMENT_KINDS),
      amount_pkr: Pkr,
      paid_on: z.iso.date(),
      method: PaymentMethod,
      bank: z.string().nullable(),
      reference_no: z.string().nullable(),
      installment_seq: z.int().nullable(),
      installment_due_date: z.iso.date().nullable(),
    }),
  ),
});
