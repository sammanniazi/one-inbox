import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgTable, text, unique } from 'drizzle-orm/pg-core';
import { createdAt, id, pkr, ref } from './columns.js';
import { paymentKind, paymentMethod } from './enums.js';
import { owners, plots } from './property.js';

export const installmentPlans = pgTable(
  'installment_plans',
  {
    id: id(),
    plotId: ref('plot_id').notNull().references(() => plots.id),
    ownerId: ref('owner_id').notNull().references(() => owners.id),
    totalPkr: pkr('total_pkr').notNull(),
    downPaymentPkr: pkr('down_payment_pkr').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('installment_plans_plot_owner_key').on(t.plotId, t.ownerId),
    index('installment_plans_owner_idx').on(t.ownerId),
  ],
);

/**
 * A scheduled due. "Overdue" is not stored: outstanding = amount + late fee - payments,
 * compared with a date at query time, so it can never go stale.
 */
export const installments = pgTable(
  'installments',
  {
    id: id(),
    planId: ref('plan_id').notNull().references(() => installmentPlans.id),
    seq: integer().notNull(),
    dueDate: date('due_date').notNull(),
    amountPkr: pkr('amount_pkr').notNull(),
    lateFeePkr: pkr('late_fee_pkr').notNull().default(0),
    lateFeeChargedOn: date('late_fee_charged_on'),
  },
  (t) => [
    unique('installments_plan_seq_key').on(t.planId, t.seq),
    index('installments_plan_due_idx').on(t.planId, t.dueDate),
    check('installments_valid_amounts', sql`${t.amountPkr} > 0 and ${t.lateFeePkr} >= 0`),
    check('installments_late_fee_has_date', sql`(${t.lateFeePkr} > 0) = (${t.lateFeeChargedOn} is not null)`),
  ],
);

export const payments = pgTable(
  'payments',
  {
    id: id(),
    /** Our own receipt number. */
    receiptNo: text('receipt_no').notNull().unique(),
    plotId: ref('plot_id').notNull().references(() => plots.id),
    installmentId: ref('installment_id').references(() => installments.id),
    kind: paymentKind().notNull(),
    amountPkr: pkr('amount_pkr').notNull(),
    paidOn: date('paid_on').notNull(),
    method: paymentMethod().notNull(),
    bank: text(),
    /** The bank's reference: indexed for duplicate checks, not unique across banks. */
    referenceNo: text('reference_no'),
    createdAt: createdAt(),
  },
  (t) => [
    index('payments_plot_paid_on_idx').on(t.plotId, t.paidOn),
    index('payments_installment_idx').on(t.installmentId),
    index('payments_reference_idx').on(t.referenceNo),
    check('payments_positive_amount', sql`${t.amountPkr} > 0`),
  ],
);
