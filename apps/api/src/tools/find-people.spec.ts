import { createToolTest, type ToolTest } from '../../test/support/tool-test.js';
import { findCustomer } from './find-customer.js';
import { findDealer } from './find-dealer.js';
import { findOwner } from './find-owner.js';

const NOT_FOUND = { result: 'not_found', total_matches: 0 };

describe('people lookups', () => {
  let t: ToolTest;
  beforeAll(async () => { t = await createToolTest(); }, 60_000);
  afterAll(() => t.close());

  describe('find_owner', () => {
    it('finds an owner by exact name, ignoring case and spacing', async () => {
      expect(await t.run(findOwner, { name: ' zubair  AHMED ' })).toEqual({
        result: 'found',
        total_matches: 1,
        owners: [{
          owner_id: await t.idOf('owners', 'name', 'Zubair Ahmed'), membership_no: 'ET-0001',
          name: 'Zubair Ahmed', phone_last4: '0101', name_match: 'exact',
        }],
      });
    });

    it('finds a misspelled name and marks it as similar', async () => {
      expect(await t.run(findOwner, { name: 'Zubair Ahmad' })).toMatchObject({
        result: 'found', owners: [{ name: 'Zubair Ahmed', name_match: 'similar' }],
      });
    });

    it('does not match a different person who shares a surname', async () => {
      expect(await t.run(findOwner, { name: 'Ahmed Raza' })).toEqual({ ...NOT_FOUND, owners: [] });
    });

    it('reports owners with the same name as ambiguous', async () => {
      await t.client.query(`insert into owners (membership_no, name, phone)
        values ('ET-9001', 'Tariq Mehmood', '0300-0009001')`);
      const found = await t.run(findOwner, { name: 'Tariq Mehmood' });
      expect(found).toMatchObject({ result: 'ambiguous', total_matches: 2 });
      expect(found.owners.every((o) => o.name_match === 'exact')).toBe(true);
    });

    it.each([{ phone: '+92 300 0000101' }, { membership_no: 'et-0001' }])('finds by %j', async (input) => {
      expect(await t.run(findOwner, input)).toMatchObject({
        result: 'found', owners: [{ name: 'Zubair Ahmed', name_match: null }],
      });
    });

    it('finds by the owner id that find_plot returned', async () => {
      const owner_id = await t.idOf('owners', 'name', 'Fatima Noor');
      expect((await t.run(findOwner, { owner_id })).owners[0].name).toBe('Fatima Noor');
    });

    it.each(['0399-9999999', 'not a phone'])('never falls back to the name when phone %j is unknown', async (phone) => {
      expect(await t.run(findOwner, { phone, name: 'Zubair Ahmed' })).toMatchObject(NOT_FOUND);
    });

    it('never returns a full phone number', async () => {
      expect(JSON.stringify(await t.run(findOwner, { name: 'Zubair Ahmed' }))).not.toContain('0000101');
    });

    it('treats SQL in the name as plain text', async () => {
      expect(await t.run(findOwner, { name: `x'; drop table owners; --` })).toMatchObject(NOT_FOUND);
      expect(await t.run(findOwner, { name: '%' })).toMatchObject(NOT_FOUND);
      expect((await t.run(findOwner, { name: 'Zubair Ahmed' })).result).toBe('found');
    });

    it.each([{}, { name: '  ' }])('rejects %j', async (input) => {
      await expect(t.run(findOwner, input)).rejects.toThrow();
    });
  });

  describe('find_dealer', () => {
    it('brief 1: finds Rehmat Estate with its agent', async () => {
      expect(await t.run(findDealer, { agency_name: 'Rehmat Estate', agent_name: 'Imran' })).toEqual({
        result: 'found',
        total_matches: 1,
        dealers: [{
          dealer_id: await t.idOf('dealers', 'agency_name', 'Rehmat Estate'),
          agency_name: 'Rehmat Estate', agent_name: 'Imran', phone_last4: '0201', name_match: 'exact',
        }],
      });
    });

    it.each([{ agent_name: 'imran' }, { agency_name: 'Rehmat Estates' }, { phone: '03000000201' }])(
      'finds by %j', async (input) => {
        expect(await t.run(findDealer, input)).toMatchObject({
          result: 'found', dealers: [{ agency_name: 'Rehmat Estate' }],
        });
      },
    );

    it('never falls back to the agent when the agency is unknown', async () => {
      expect(await t.run(findDealer, { agency_name: 'Skyline Homes', agent_name: 'Imran' }))
        .toEqual({ ...NOT_FOUND, dealers: [] });
    });

    it('rejects empty input', async () => {
      await expect(t.run(findDealer, {})).rejects.toThrow(/phone, agency_name or agent_name/);
    });
  });

  describe('find_customer', () => {
    it('finds a customer by phone', async () => {
      expect(await t.run(findCustomer, { phone: '0300 0000301' })).toEqual({
        result: 'found',
        total_matches: 1,
        customers: [{
          customer_id: await t.idOf('customers', 'name', 'Salman Haider'),
          name: 'Salman Haider', kind: 'LEAD', phone_last4: '0301', name_match: null,
        }],
      });
    });

    it('handles a customer without a phone', async () => {
      await t.client.query(`insert into customers (name) values ('Gulzar Begum')`);
      expect(await t.run(findCustomer, { name: 'Gulzar Begum' })).toMatchObject({
        result: 'found', customers: [{ phone_last4: null }],
      });
    });

    it('brief 4: reports a new lead as not found', async () => {
      expect(await t.run(findCustomer, { phone: '0312-9988776', name: 'Ahmed Raza' }))
        .toEqual({ ...NOT_FOUND, customers: [] });
    });

    it('caps a long list but reports the full count', async () => {
      await t.client.query(`insert into customers (name) select 'Perveen Kausar' from generate_series(1, 12)`);
      const found = await t.run(findCustomer, { name: 'Perveen Kausar' });
      expect(found).toMatchObject({ result: 'ambiguous', total_matches: 12 });
      expect(found.customers).toHaveLength(10);
    });
  });
});
