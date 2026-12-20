import { GetPaymentsInput, GetPaymentsOutput } from '@one-inbox/shared';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import type { z } from 'zod';
import { installments, payments, plots } from '../db/schema/index.js';
import { defineTool } from './tool.js';

const MAX_PAYMENTS = 20;

export const getPayments = defineTool({
  name: 'get_payments',
  description:
    'List payments received for a plot, newest first, optionally within a date range. Call find_plot first. ' +
    'Use it to check a claim that something was paid: compare paid_on with installment_due_date to see if it was on time. ' +
    'result "none" means no payment is recorded: note that in the draft, do not tell the sender they are wrong.',
  inputSchema: GetPaymentsInput,
  outputSchema: GetPaymentsOutput,
  readOnly: true,
  async execute({ db }, { plot_id, from_date, to_date }): Promise<z.input<typeof GetPaymentsOutput>> {
    const rows = await db
      .select({
        receipt_no: payments.receiptNo,
        kind: payments.kind,
        amount_pkr: payments.amountPkr,
        paid_on: payments.paidOn,
        method: payments.method,
        bank: payments.bank,
        reference_no: payments.referenceNo,
        installment_seq: installments.seq,
        installment_due_date: installments.dueDate,
      })
      .from(payments)
      .leftJoin(installments, eq(installments.id, payments.installmentId))
      .where(
        and(
          eq(payments.plotId, plot_id),
          from_date ? gte(payments.paidOn, from_date) : undefined,
          to_date ? lte(payments.paidOn, to_date) : undefined,
        ),
      )
      .orderBy(desc(payments.paidOn), desc(payments.id));

    if (rows.length > 0) {
      return { result: 'found', total_matches: rows.length, payments: rows.slice(0, MAX_PAYMENTS) };
    }
    const plotExists = (await db.$count(plots, eq(plots.id, plot_id))) > 0;
    return { result: plotExists ? 'none' : 'plot_not_found', total_matches: 0, payments: [] };
  },
});
