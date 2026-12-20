import { GetDuesInput, GetDuesOutput } from '@one-inbox/shared';
import { and, eq, lte, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { installmentPlans, installments, payments, plots } from '../db/schema/index.js';
import { defineTool } from './tool.js';

export const getDues = defineTool({
  name: 'get_dues',
  description:
    "List what the plot's current owner still owes as of today: each installment due, its late fee and what was paid, in PKR. " +
    'Call find_plot first. Use it to check claims about pending installments or late fees. ' +
    'unpaid_installments leaves out installments where only a late fee is owed. ' +
    'result "clear" means nothing is due, "no_plan" means the owner has no installment plan.',
  inputSchema: GetDuesInput,
  outputSchema: GetDuesOutput,
  readOnly: true,
  async execute({ db, today }, { plot_id }): Promise<z.input<typeof GetDuesOutput>> {
    const [plot] = await db
      .select({ ownerId: plots.ownerId, planId: installmentPlans.id })
      .from(plots)
      // Matching the owner too leaves out a previous owner's plan.
      .leftJoin(
        installmentPlans,
        and(eq(installmentPlans.plotId, plots.id), eq(installmentPlans.ownerId, plots.ownerId)),
      )
      .where(eq(plots.id, plot_id));
    const none = { as_of: today, owner_id: plot?.ownerId ?? null, unpaid_installments: 0, total_outstanding_pkr: 0, installments: [] };
    if (!plot) return { ...none, result: 'plot_not_found' };
    if (plot.planId === null) return { ...none, result: 'no_plan' };

    const rows = await db
      .select({
        seq: installments.seq,
        due_date: installments.dueDate,
        amount_pkr: installments.amountPkr,
        late_fee_pkr: installments.lateFeePkr,
        late_fee_charged_on: installments.lateFeeChargedOn,
        // Postgres returns sums as text.
        paid_pkr: sql`coalesce(sum(${payments.amountPkr}), 0)`.mapWith(Number),
      })
      .from(installments)
      .leftJoin(payments, eq(payments.installmentId, installments.id))
      .where(and(eq(installments.planId, plot.planId), lte(installments.dueDate, today)))
      .groupBy(installments.id)
      .orderBy(installments.seq);

    const due = rows
      .map((row) => ({ ...row, outstanding_pkr: row.amount_pkr + row.late_fee_pkr - row.paid_pkr }))
      .filter((row) => row.outstanding_pkr > 0);
    return {
      ...none,
      result: due.length > 0 ? 'due' : 'clear',
      unpaid_installments: due.filter((row) => row.paid_pkr < row.amount_pkr).length,
      total_outstanding_pkr: due.reduce((total, row) => total + row.outstanding_pkr, 0),
      installments: due,
    };
  },
});
