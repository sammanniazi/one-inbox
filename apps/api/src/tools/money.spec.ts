import { createToolTest, type ToolTest } from '../../test/support/tool-test.js';
import { getDues } from './get-dues.js';
import { getPayments } from './get-payments.js';

describe('dues and payments', () => {
  let t: ToolTest;
  const plot = (code: string) => t.idOf('plots', 'code', code);
  beforeAll(async () => { t = await createToolTest(); }, 60_000);
  afterAll(() => t.close());

  describe('get_dues', () => {
    it('brief 3: B-117 has 3 installments due', async () => {
      const dues = await t.run(getDues, { plot_id: await plot('B-117') });
      expect(dues).toMatchObject({
        result: 'due', as_of: '2026-12-20', unpaid_installments: 3, total_outstanding_pkr: 900_000,
        owner_id: await t.idOf('owners', 'name', 'Zubair Ahmed'),
      });
      expect(dues.installments[0]).toEqual({
        seq: 10, due_date: '2026-10-10', amount_pkr: 300_000, late_fee_pkr: 0,
        late_fee_charged_on: null, paid_pkr: 0, outstanding_pkr: 300_000,
      });
    });

    it('brief 2: A-133 owes only the late fee, not an installment', async () => {
      expect(await t.run(getDues, { plot_id: await plot('A-133') })).toMatchObject({
        result: 'due', unpaid_installments: 0, total_outstanding_pkr: 5_000,
        installments: [{
          due_date: '2026-12-10', paid_pkr: 300_000, late_fee_pkr: 5_000,
          late_fee_charged_on: '2026-12-11', outstanding_pkr: 5_000,
        }],
      });
    });

    it.each([['2026-10-09', 0], ['2026-10-10', 1], ['2026-11-30', 2]])(
      'as of %s, B-117 has %i due', async (today, count) => {
        const dues = await t.run(getDues, { plot_id: await plot('B-117') }, { today });
        expect(dues.unpaid_installments).toBe(count);
      },
    );

    it('subtracts several part payments of one installment', async () => {
      const plot_id = await plot('C-123');
      await t.client.query(`insert into payments (receipt_no, plot_id, installment_id, kind, amount_pkr, paid_on, method)
        select 'PART-' || n, ${plot_id}, i.id, 'INSTALLMENT', 100000, '2026-12-01', 'cash'
        from generate_series(1, 2) n, installments i join installment_plans p on p.id = i.plan_id
        where p.plot_id = ${plot_id} and i.seq = 9`);
      const dues = await t.run(getDues, { plot_id });
      expect(dues.installments[0]).toMatchObject({ seq: 9, paid_pkr: 200_000, outstanding_pkr: 300_000 });
      expect(dues.total_outstanding_pkr).toBe(1_800_000);
    });

    it('reports a fully paid plan as clear', async () => {
      expect(await t.run(getDues, { plot_id: await plot('A-101') })).toMatchObject({
        result: 'clear', unpaid_installments: 0, total_outstanding_pkr: 0, installments: [],
      });
    });

    it('separates a plot without a plan from an unknown plot', async () => {
      expect((await t.run(getDues, { plot_id: await plot('A-118') })).result).toBe('no_plan');
      expect((await t.run(getDues, { plot_id: 999_999 })).result).toBe('plot_not_found');
    });

    it("ignores a previous owner's plan", async () => {
      const plot_id = await plot('C-115');
      await t.client.query(`update plots set owner_id = (select id from owners where name = 'Asif Raza') where id = ${plot_id}`);
      expect((await t.run(getDues, { plot_id })).result).toBe('no_plan');
    });
  });

  describe('get_payments', () => {
    it('brief 2: shows the 5 December payment against its 10 December due date', async () => {
      expect(await t.run(getPayments, { plot_id: await plot('A-133'), from_date: '2026-12-01', to_date: '2026-12-31' }))
        .toEqual({
          result: 'found',
          total_matches: 1,
          payments: [{
            receipt_no: 'RCP-A-133-12', kind: 'INSTALLMENT', amount_pkr: 300_000, paid_on: '2026-12-05',
            method: 'bank_transfer', bank: 'HBL', reference_no: 'HBL-A-133-12',
            installment_seq: 12, installment_due_date: '2026-12-10',
          }],
        });
    });

    it('lists newest first, including a down payment with no installment', async () => {
      const { payments, total_matches } = await t.run(getPayments, { plot_id: await plot('A-133') });
      expect(total_matches).toBe(13);
      expect(payments[0].paid_on).toBe('2026-12-05');
      expect(payments.at(-1)).toMatchObject({ kind: 'DOWN_PAYMENT', installment_seq: null, installment_due_date: null });
    });

    it('includes both ends of the date range', async () => {
      const found = await t.run(getPayments, { plot_id: await plot('A-101'), from_date: '2026-03-05', to_date: '2026-04-05' });
      expect(found.payments.map((p) => p.paid_on)).toEqual(['2026-04-05', '2026-03-05']);
    });

    it('caps a long list but reports the full count', async () => {
      const plot_id = await plot('A-112');
      await t.client.query(`insert into payments (receipt_no, plot_id, kind, amount_pkr, paid_on, method)
        select 'CAP-' || n, ${plot_id}, 'TOKEN', 1000, '2026-12-01', 'cash' from generate_series(1, 25) n`);
      const found = await t.run(getPayments, { plot_id });
      expect(found.total_matches).toBe(25);
      expect(found.payments).toHaveLength(20);
    });

    it('separates a plot with no payments from an unknown plot', async () => {
      expect((await t.run(getPayments, { plot_id: await plot('A-118') })).result).toBe('none');
      expect((await t.run(getPayments, { plot_id: 999_999 })).result).toBe('plot_not_found');
    });

    it('rejects a reversed date range', async () => {
      await expect(t.run(getPayments, { plot_id: 1, from_date: '2026-12-31', to_date: '2026-12-01' }))
        .rejects.toThrow(/from_date must not be after to_date/);
    });
  });
});
