import { z } from 'zod';
import type { Department } from './enums.js';

/** `A-118`: block letter, dash, plot number. */
export const PlotCode = z.string().regex(/^[A-Z]-\d{1,4}$/);
/** Pakistani mobile, normalised to `03XX-XXXXXXX`. */
export const PhoneNumber = z.string().regex(/^03\d{2}-\d{7}$/);
/** Whole rupees; never a float. */
export const Pkr = z.int().nonnegative();

export const PAYMENT_METHODS = ['cash', 'bank_transfer', 'cheque', 'online'] as const;
export const PaymentMethod = z.enum(PAYMENT_METHODS);

/** Free text with a length limit. A refinement, because OpenAI strict mode has no maxLength. */
export const limitedText = (max: number) =>
  z.string().refine((value) => value.length <= max, `Must be at most ${max} characters`);

const text = limitedText(2000).nullable();
const plot = PlotCode.nullable();
const block = z.string().regex(/^[A-Z]$/).nullable();
const phone = PhoneNumber.nullable();
const pkr = Pkr.nullable();
const date = z.iso.date().nullable();
const marla = z.number().positive().nullable();
const count = z.int().nonnegative().nullable();

/**
 * Fields of a draft, per department. Every key is present and nullable: null means
 * "not stated", which keeps the agent from inventing values and fits OpenAI
 * Structured Outputs (no optional keys).
 */
export const RECORD_SCHEMAS = {
  SALES: z.strictObject({
    plot,
    size_marla: marla,
    client_name: text,
    client_phone: phone,
    price_pkr: pkr,
    token_pkr: pkr,
    token_method: PaymentMethod.nullable(),
    installment_years: z.number().positive().nullable(),
    dealer: text,
    dealer_agent: text,
  }),
  FINANCE: z.strictObject({
    plot,
    request_type: z.enum(['PAYMENT_ENTRY', 'LATE_FEE_DISPUTE', 'OTHER']).nullable(),
    payer_name: text,
    amount_pkr: pkr,
    payment_date: date,
    payment_method: PaymentMethod.nullable(),
    bank: text,
    reference_no: text,
    details: text,
  }),
  RECOVERY: z.strictObject({
    plot,
    owner_name: text,
    installments_due: count,
    promise_amount_pkr: pkr,
    promise_date: date,
    remaining_plan: text,
  }),
  CUSTOMER_SERVICE: z.strictObject({
    plot,
    block,
    complaint: text,
    contact_name: text,
    contact_phone: phone,
    since: text,
  }),
  MARKETING_LEADS: z.strictObject({
    lead_name: text,
    phone,
    block,
    size_marla: marla,
    budget_pkr: pkr,
    budget_min_pkr: pkr,
    budget_max_pkr: pkr,
    source: text,
  }),
  FILE_TRANSFER_POSSESSION: z.strictObject({
    plot,
    request_type: z.enum(['TRANSFER', 'POSSESSION', 'NDC']).nullable(),
    owner_name: text,
    new_owner_name: text,
    contact_phone: phone,
    details: text,
  }),
} as const satisfies Record<Department, z.ZodObject>;

export type RecordFields<D extends Department = Department> = z.infer<(typeof RECORD_SCHEMAS)[D]>;

/** Without these a draft is NEEDS_INFO and cannot be approved. */
export const REQUIRED_FIELDS: { [D in Department]: readonly (keyof RecordFields<D>)[] } = {
  SALES: ['plot', 'client_name', 'client_phone', 'price_pkr'],
  FINANCE: ['plot', 'request_type'],
  RECOVERY: ['plot', 'owner_name', 'promise_amount_pkr', 'promise_date'],
  CUSTOMER_SERVICE: ['complaint'],
  MARKETING_LEADS: ['lead_name', 'phone'],
  FILE_TRANSFER_POSSESSION: ['plot', 'request_type'],
};

export function missingRequiredFields(
  department: Department,
  fields: Readonly<Record<string, unknown>>,
): string[] {
  return (REQUIRED_FIELDS[department] as readonly string[]).filter((key) => {
    const value = fields[key];
    return value == null || (typeof value === 'string' && value.trim() === '');
  });
}
