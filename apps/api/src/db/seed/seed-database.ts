import { hash } from 'bcryptjs';
import { getTableName } from 'drizzle-orm';
import type { Database } from '../database.js';
import * as s from '../schema/index.js';
import { CUSTOMERS, DEALERS, OWNERS, STAFF } from './people.data.js';
import { PLANS } from './plans.data.js';
import { BLOCKS, PLOTS } from './plots.data.js';

const MIN_PASSWORD_LENGTH = 8;
const COUNTED = [
  s.blocks, s.plots, s.owners, s.dealers, s.customers,
  s.installmentPlans, s.installments, s.payments, s.staffUsers,
];

/**
 * Loads sample data. Existing rows are left untouched, so re-running never undoes staff
 * work (e.g. a plot booked since). Returns the row count per table.
 */
export async function seedDatabase(
  db: Database,
  options: { password: string },
): Promise<Record<string, number>> {
  if (options.password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`SEED_USER_PASSWORD must be set to at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  const staff = await Promise.all(
    STAFF.map(async (user) => ({ ...user, passwordHash: await hash(options.password, 10) })),
  );

  return db.transaction(async (tx) => {
    await tx.insert(s.staffUsers).values(staff).onConflictDoNothing();
    await tx.insert(s.dealers).values(DEALERS).onConflictDoNothing();
    await tx.insert(s.customers).values(CUSTOMERS).onConflictDoNothing();
    await tx.insert(s.blocks).values(BLOCKS).onConflictDoNothing();
    await tx.insert(s.owners).values(OWNERS).onConflictDoNothing();

    const blockId = idLookup(await tx.select({ id: s.blocks.id, key: s.blocks.code }).from(s.blocks));
    const ownerId = idLookup(await tx.select({ id: s.owners.id, key: s.owners.membershipNo }).from(s.owners));
    await tx.insert(s.plots).values(
      PLOTS.map(({ owner, ...plot }) => ({
        ...plot,
        blockId: blockId(plot.code[0]),
        ownerId: owner === null ? null : ownerId(owner),
      })),
    ).onConflictDoNothing();

    const plotId = idLookup(await tx.select({ id: s.plots.id, key: s.plots.code }).from(s.plots));
    await seedPlans(tx, plotId, ownerId);

    const counts: Record<string, number> = {};
    for (const table of COUNTED) counts[getTableName(table)] = await tx.$count(table);
    return counts;
  });
}

type IdLookup = (key: string) => number;

async function seedPlans(tx: Database, plotId: IdLookup, ownerId: IdLookup) {
  await tx.insert(s.installmentPlans).values(
    PLANS.map((plan) => ({
      plotId: plotId(plan.plot),
      ownerId: ownerId(plan.owner),
      totalPkr: plan.totalPkr,
      downPaymentPkr: plan.downPaymentPkr,
    })),
  ).onConflictDoNothing();

  const planRows = await tx.select().from(s.installmentPlans);
  const planId = idLookup(planRows.map((p) => ({ id: p.id, key: `${p.plotId}:${p.ownerId}` })));
  const idOf = (plan: (typeof PLANS)[number]) => planId(`${plotId(plan.plot)}:${ownerId(plan.owner)}`);

  await tx.insert(s.installments).values(
    PLANS.flatMap((plan) =>
      plan.installments.map(({ payment: _payment, ...due }) => ({ ...due, planId: idOf(plan) })),
    ),
  ).onConflictDoNothing();

  const dueRows = await tx.select().from(s.installments);
  const dueId = idLookup(dueRows.map((d) => ({ id: d.id, key: `${d.planId}:${d.seq}` })));

  await tx.insert(s.payments).values(
    PLANS.flatMap((plan) => [
      { ...plan.downPayment, plotId: plotId(plan.plot), kind: 'DOWN_PAYMENT' as const },
      ...plan.installments.flatMap((due) => due.payment ? [{
        ...due.payment,
        plotId: plotId(plan.plot),
        installmentId: dueId(`${idOf(plan)}:${due.seq}`),
        kind: 'INSTALLMENT' as const,
      }] : []),
    ]),
  ).onConflictDoNothing();
}

function idLookup(rows: { id: number; key: string }[]): IdLookup {
  const ids = new Map(rows.map((row) => [row.key, row.id]));
  return (key) => {
    const found = ids.get(key);
    if (found === undefined) throw new Error(`Seed reference not found: ${key}`);
    return found;
  };
}
