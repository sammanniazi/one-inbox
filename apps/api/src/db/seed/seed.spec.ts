import { compare } from 'bcryptjs';
import { DEPARTMENTS } from '@one-inbox/shared';
import { createTestDb, type TestDb } from '../../../test/support/test-db.js';
import { seedDatabase } from './seed-database.js';

describe('seedDatabase', () => {
  let t: TestDb;
  let firstCounts: Record<string, number>;
  const password = 'test-password';
  const rows = async (query: string) => (await t.client.query(query)).rows;

  beforeAll(async () => {
    t = await createTestDb();
    firstCounts = await seedDatabase(t.db, { password });
  }, 60_000);
  afterAll(() => t.close());

  /** Outstanding installments as of a date: amount + late fee - payments. */
  const dues = (plot: string, asOf: string) =>
    rows(`select i.due_date::text as due, (i.amount_pkr + i.late_fee_pkr - coalesce(sum(p.amount_pkr), 0))::int as owed
      from installments i
      join installment_plans ip on ip.id = i.plan_id
      join plots pl on pl.id = ip.plot_id
      left join payments p on p.installment_id = i.id
      where pl.code = '${plot}' and i.due_date <= '${asOf}'
      group by i.id having i.amount_pkr + i.late_fee_pkr > coalesce(sum(p.amount_pkr), 0)
      order by i.due_date`);

  it('loads the planned volumes', () => {
    expect(firstCounts).toMatchObject({ blocks: 4, plots: 40, owners: 25, dealers: 6, staff_users: 7 });
  });

  it('is idempotent and keeps changes made by staff', async () => {
    await t.client.query(`update plots set status = 'BOOKED' where code = 'A-118'`);
    const second = await seedDatabase(t.db, { password: 'another-password' });
    const after = await rows(`select status from plots where code = 'A-118'`);
    await t.client.query(`update plots set status = 'AVAILABLE' where code = 'A-118'`);

    expect(second).toEqual(firstCounts);
    expect(after).toEqual([{ status: 'BOOKED' }]);
  });

  it('brief 1: A-118 is an available 5 marla plot at 44 lac', async () => {
    expect(await rows(`select size_marla::int, price_pkr::int, status, owner_id from plots where code = 'A-118'`))
      .toEqual([{ size_marla: 5, price_pkr: 4400000, status: 'AVAILABLE', owner_id: null }]);
  });

  it('brief 1: Rehmat Estate has agent Imran', async () => {
    expect(await rows(`select agent_name from dealers where agency_name = 'Rehmat Estate'`))
      .toEqual([{ agent_name: 'Imran' }]);
  });

  it('brief 2: A-133 was paid on 5 Dec before its due date, yet charged a late fee', async () => {
    expect(await rows(`select p.paid_on::text, i.due_date::text, i.late_fee_charged_on::text, i.late_fee_pkr::int > 0 as fee
      from payments p join installments i on i.id = p.installment_id join plots pl on pl.id = p.plot_id
      where pl.code = 'A-133' and p.paid_on = '2026-12-05'`))
      .toEqual([{ paid_on: '2026-12-05', due_date: '2026-12-10', late_fee_charged_on: '2026-12-11', fee: true }]);
    expect(await dues('A-133', '2026-12-20')).toEqual([{ due: '2026-12-10', owed: 5000 }]);
  });

  it.each(['2026-12-20', '2027-06-01'])('brief 3: B-117 has exactly 3 dues as of %s', async (asOf) => {
    expect((await dues('B-117', asOf)).map((d) => (d as { due: string }).due))
      .toEqual(['2026-10-10', '2026-11-10', '2026-12-10']);
    expect(await rows(`select o.name from owners o join plots p on p.owner_id = o.id where p.code = 'B-117'`))
      .toEqual([{ name: 'Zubair Ahmed' }]);
  });

  it('brief 5: Block D has available 10 marla plots within 75-80 lac', async () => {
    const found = await rows(`select code from plots where code like 'D-%' and size_marla = 10
      and status = 'AVAILABLE' and price_pkr between 7500000 and 8000000`);
    expect(found.length).toBeGreaterThanOrEqual(2);
  });

  it('does not pre-load the clients from the brief as customers', async () => {
    expect(await rows(`select 1 from customers where phone in ('0321-4455667', '0312-9988776')`)).toEqual([]);
  });

  it('finds a misspelled owner name by trigram similarity', async () => {
    expect(await rows(`select name from owners where name % 'Zubair Ahmad' order by similarity(name, 'Zubair Ahmad') desc limit 1`))
      .toEqual([{ name: 'Zubair Ahmed' }]);
  });

  it('gives every sold or booked plot an owner, and available plots none', async () => {
    expect(await rows(`select code from plots where (status = 'AVAILABLE') <> (owner_id is null)`)).toEqual([]);
  });

  it('makes every plan add up to its total', async () => {
    expect(await rows(`select ip.id from installment_plans ip join installments i on i.plan_id = ip.id
      group by ip.id having ip.down_payment_pkr + sum(i.amount_pkr) <> ip.total_pkr`)).toEqual([]);
  });

  it('creates one login per department plus an admin, with hashed passwords', async () => {
    const users = await rows('select department, role, password_hash from staff_users') as
      { department: string | null; role: string; password_hash: string }[];
    const staff = users.filter((u) => u.role === 'STAFF');
    expect(staff).toHaveLength(DEPARTMENTS.length);
    expect(new Set(staff.map((u) => u.department))).toEqual(new Set(DEPARTMENTS));
    expect(users.filter((u) => u.role === 'ADMIN')).toHaveLength(1);
    expect(await compare(password, users[0].password_hash)).toBe(true);
  });

  it('refuses a short password', async () => {
    await expect(seedDatabase(t.db, { password: 'short' })).rejects.toThrow(/SEED_USER_PASSWORD/);
  });
});
