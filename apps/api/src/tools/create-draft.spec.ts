import { RECORD_SCHEMAS, type Department } from '@one-inbox/shared';
import { createToolTest, type ToolTest } from '../../test/support/tool-test.js';
import { createDraft } from './create-draft.js';

describe('create_draft', () => {
  let t: ToolTest;
  let messageId: number;
  const ids = { a118: 0, b117: 0, zubair: 0, rehmat: 0 };

  const draft = (department: Department, fields: object, rest: object = {}) => {
    const blank = Object.fromEntries(Object.keys(RECORD_SCHEMAS[department].shape).map((key) => [key, null]));
    return t.run(createDraft, {
      record: { department, fields: { ...blank, ...fields } },
      summary: 'Test draft', confidence: 0.9, question_reason: null, flags: [], ...rest,
    }, { messageId });
  };
  const count = async (table: string) =>
    (await t.client.query<{ n: number }>(`select count(*)::int as n from ${table}`)).rows[0].n;
  const stored = async (id: number | null) =>
    (await t.client.query<Record<string, unknown>>('select * from draft_records where id = $1', [id])).rows[0];

  const booking = {
    plot: 'A-118', size_marla: 5, client_name: 'Usman Tariq', client_phone: '0321-4455667',
    price_pkr: 4_400_000, token_pkr: 300_000, token_method: 'cash', installment_years: 3,
    dealer: 'Rehmat Estate', dealer_agent: 'Imran',
  };
  const promise = {
    plot: 'B-117', owner_name: 'Zubair Ahmed', installments_due: 3,
    promise_amount_pkr: 100_000, promise_date: '2026-12-25',
  };

  beforeAll(async () => {
    t = await createToolTest();
    ids.a118 = await t.idOf('plots', 'code', 'A-118');
    ids.b117 = await t.idOf('plots', 'code', 'B-117');
    ids.zubair = await t.idOf('owners', 'name', 'Zubair Ahmed');
    ids.rehmat = await t.idOf('dealers', 'agency_name', 'Rehmat Estate');
    await t.client.query(`insert into inbound_messages (channel, raw_text) values ('TEXT', 'Plot A-118 5 marla, 44 lac')`);
    messageId = await t.idOf('inbound_messages', 'raw_text', 'Plot A-118 5 marla, 44 lac');
  }, 60_000);
  afterAll(() => t.close());

  it('brief 1: stores a booking for review, linked to the looked-up plot and dealer', async () => {
    const result = await draft('SALES', booking, { plot_id: ids.a118, dealer_id: ids.rehmat });
    expect(result).toEqual({
      result: 'created', draft_id: expect.any(Number), status: 'PENDING_REVIEW',
      flags: [], missing_fields: [], problems: [],
    });
    expect(await stored(result.draft_id)).toMatchObject({
      message_id: messageId, department: 'SALES', status: 'PENDING_REVIEW', fields: booking,
      summary: 'Test draft', plot_id: ids.a118, dealer_id: ids.rehmat, reviewed_by: null,
    });
  });

  it('brief 2: one message can produce a Finance and a Customer Service draft', async () => {
    const plot_id = await t.idOf('plots', 'code', 'A-133');
    const finance = await draft('FINANCE',
      { plot: 'A-133', request_type: 'LATE_FEE_DISPUTE', payment_date: '2026-12-05' }, { plot_id });
    const service = await draft('CUSTOMER_SERVICE', { plot: 'A-133', complaint: 'Street light off' }, { plot_id });
    expect([finance.status, service.status]).toEqual(['PENDING_REVIEW', 'PENDING_REVIEW']);
    expect(finance.draft_id).not.toBe(service.draft_id);
  });

  it('brief 3: stores a promise to pay without flags when the owner matches the plot', async () => {
    expect(await draft('RECOVERY', promise, { plot_id: ids.b117, owner_id: ids.zubair }))
      .toMatchObject({ status: 'PENDING_REVIEW', flags: [] });
  });

  it('brief 4: stores a new lead without a customer id', async () => {
    expect(await draft('MARKETING_LEADS', { lead_name: 'Ahmed Raza', phone: '0312-9988776', budget_pkr: 4_000_000 }))
      .toMatchObject({ status: 'PENDING_REVIEW', flags: [] });
  });

  it('brief 5: a lead without a contact needs info, and keeps the question', async () => {
    const result = await draft('MARKETING_LEADS', { block: 'D', size_marla: 10 },
      { follow_up_question: 'Client ka naam aur number kya hai?', question_reason: 'missing_details' });
    expect(result).toMatchObject({
      result: 'created', status: 'NEEDS_INFO', missing_fields: ['lead_name', 'phone'],
    });
    expect(await stored(result.draft_id)).toMatchObject({
      status: 'NEEDS_INFO', follow_up_question: 'Client ka naam aur number kya hai?',
    });
  });

  it('needs info whenever a question is asked, even with every field present', async () => {
    expect(await draft('CUSTOMER_SERVICE', { complaint: 'Water' }, { follow_up_question: 'Which street?', question_reason: 'ambiguous' }))
      .toMatchObject({ status: 'NEEDS_INFO', missing_fields: [] });
  });

  describe('records only what the sender said', () => {
    const said = async (text: string, fields: object, rest: object = {}) => {
      const { rows: [m] } = await t.client.query<{ id: number }>("insert into inbound_messages (channel, sender, raw_text) values ('TEXT', '0301-0000389', $1) returning id", [text]);
      const blank = Object.fromEntries(Object.keys(RECORD_SCHEMAS.SALES.shape).map((key) => [key, null]));
      return t.run(createDraft, {
        record: { department: 'SALES', fields: { ...blank, plot: 'A-118', ...fields } }, plot_id: ids.a118,
        summary: 'Test', confidence: 0.9, flags: [], follow_up_question: 'Client ka naam aur number?', question_reason: 'missing_details', ...rest,
      }, { messageId: m.id });
    };

    it('leaves out a size that only our plot list knows', async () => {
      const unsaid = await said('Plot A-118 book karna hai, 44 lac mein', { size_marla: 5, price_pkr: 4_400_000 });
      expect((await stored(unsaid.draft_id)).fields).toMatchObject({ size_marla: null, price_pkr: 4_400_000 });
      const stated = await said('A-118 ۵ مرلہ، ۴۴ لاکھ', { size_marla: 5, price_pkr: 4_400_000 });
      expect((await stored(stated.draft_id)).fields).toMatchObject({ size_marla: 5 });
    });

    it("does not take the sender's own number for the client's", async () => {
      const guess = await said('Plot A-118, 44 lac. Client mera cousin hai', { client_phone: '0301-0000389', price_pkr: 4_400_000 });
      expect(guess).toMatchObject({ result: 'rejected', problems: [expect.stringContaining("sender's own number")] });
      const given = await said('Plot A-118, 44 lac. Mera number +92 301 0000389', { client_phone: '0301-0000389', price_pkr: 4_400_000 });
      expect(given.result).toBe('created');
    });

    it('does not take the price from the plot list', async () => {
      expect(await said('Plot A-118 book karna hai, number 0333-5551234', { client_phone: '0333-5551234', price_pkr: 4_400_000 }))
        .toMatchObject({ result: 'rejected', problems: [expect.stringContaining('did not state a price')] });
    });

    it('asks for every missing required detail at once', async () => {
      expect(await said('Plot A-118, 44 lac', { price_pkr: 4_400_000 }, { follow_up_question: 'Client ka naam kya hai?' }))
        .toMatchObject({ result: 'rejected', problems: [expect.stringContaining('does not ask for client_phone')] });
    });

    it('does not add optional details to the question', async () => {
      expect(await said('Plot A-118, 44 lac', { price_pkr: 4_400_000 }, { follow_up_question: 'Client ka naam aur number? Token ya installment plan bhi bata dein.' }))
        .toMatchObject({ result: 'rejected', problems: [expect.stringContaining('optional')] });
    });
  });

  it('leaves out bank details copied from an earlier payment', async () => {
    const dispute = async (text: string) => {
      const { rows: [m] } = await t.client.query<{ id: number }>("insert into inbound_messages (channel, raw_text) values ('TEXT', $1) returning id", [text]);
      const blank = Object.fromEntries(Object.keys(RECORD_SCHEMAS.FINANCE.shape).map((key) => [key, null]));
      const { draft_id } = await t.run(createDraft, {
        record: { department: 'FINANCE', fields: { ...blank, plot: 'B-117', request_type: 'LATE_FEE_DISPUTE', bank: 'HBL', payment_method: 'bank_transfer', reference_no: 'HBL-B-117-09' } },
        plot_id: ids.b117, summary: 'Test', confidence: 0.9, flags: [], follow_up_question: null, question_reason: null,
      }, { messageId: m.id });
      return (await stored(draft_id)).fields;
    };
    expect(await dispute('B-117 par late fee ghalat hai')).toMatchObject({ bank: null, payment_method: null, reference_no: null });
    expect(await dispute('B-117 late fee ghalat hai, HBL se bheja tha')).toMatchObject({ bank: 'HBL', payment_method: 'bank_transfer', reference_no: null });
    expect(await dispute('B-117 late fee, ref hbl b117 09')).toMatchObject({ bank: 'HBL', reference_no: 'HBL-B-117-09' });
  });

  it('does not hold a complete record back for optional details', async () => {
    const before = await count('draft_records');
    for (const question_reason of [null, 'missing_details', 'not_available']) {
      const result = await draft('SALES', { ...booking, token_pkr: null }, { plot_id: ids.a118, follow_up_question: 'Token ya installment plan?', question_reason });
      expect(result).toMatchObject({ result: 'rejected', problems: expect.arrayContaining([expect.stringContaining('set follow_up_question and question_reason to null')]) });
    }
    const possession = { plot: 'B-117', owner_name: 'Zubair Ahmed', request_type: 'POSSESSION' };
    expect(await draft('FILE_TRANSFER_POSSESSION', possession, { plot_id: ids.b117, owner_id: ids.zubair, follow_up_question: 'B-117 is sold?', question_reason: 'not_available' }))
      .toMatchObject({ result: 'rejected', problems: [expect.stringContaining('normal for FILE_TRANSFER_POSSESSION')] });
    expect(await count('draft_records')).toBe(before);
  });

  it('accepts an unknown plot only with a question', async () => {
    const fields = { plot: 'A-999', request_type: 'OTHER' };
    expect(await draft('FINANCE', fields, { follow_up_question: 'Plot number confirm kar dein?', question_reason: 'not_found' }))
      .toMatchObject({ result: 'created', status: 'NEEDS_INFO' });
  });

  describe('rejects, storing nothing,', () => {
    it.each<[string, Department, object, object, RegExp]>([
      ['a missing field without a question', 'MARKETING_LEADS', { lead_name: 'Ali' }, {}, /phone.*follow_up_question/],
      ['a plot that was not looked up', 'FINANCE', { plot: 'A-118', request_type: 'OTHER' }, {}, /find_plot/],
      ['an unknown plot id', 'FINANCE', { plot: 'A-118', request_type: 'OTHER' }, { plot_id: 999_999 }, /plot_id 999999/],
      ['an unknown owner id', 'CUSTOMER_SERVICE', { complaint: 'x' }, { owner_id: 999_999 }, /owner_id 999999/],
      ['an unknown dealer id', 'CUSTOMER_SERVICE', { complaint: 'x' }, { dealer_id: 999_999 }, /dealer_id 999999/],
      ['an unknown customer id', 'CUSTOMER_SERVICE', { complaint: 'x' }, { customer_id: 999_999 }, /customer_id 999999/],
    ])('%s', async (_name, department, fields, rest, problem) => {
      const before = await count('draft_records');
      const result = await draft(department, fields, rest);
      expect(result).toMatchObject({ result: 'rejected', draft_id: null, status: null });
      expect(result.problems.join('\n')).toMatch(problem);
      expect(await count('draft_records')).toBe(before);
    });

    it.each([{ plot: 'A-118' }, { plot: null }])('a plot id that does not match the fields %j', async (fields) => {
      const result = await draft('CUSTOMER_SERVICE', { complaint: 'x', ...fields }, { plot_id: ids.b117 });
      expect(result).toMatchObject({ result: 'rejected', problems: [expect.stringContaining('B-117')] });
    });
  });

  describe('flags for staff', () => {
    it('an owner who does not own the plot', async () => {
      const owner_id = await t.idOf('owners', 'name', 'Fatima Noor');
      const claim = { ...promise, owner_name: 'Fatima Noor' };
      expect((await draft('RECOVERY', claim, { plot_id: ids.b117, owner_id })).flags).toEqual(['owner_mismatch']);
    });

    it.each([
      ['another owner', { owner_name: 'Fatima Noor' }, ['name_mismatch']],
      ['a misspelled owner', { owner_name: 'Zubair Ahmad' }, []],
      ['no owner name', { owner_name: null }, []],
    ])('an owner id linked to %s', async (_name, change, flags) => {
      const result = await draft('RECOVERY', { ...promise, ...change },
        { plot_id: ids.b117, owner_id: ids.zubair, follow_up_question: 'Confirm?', question_reason: 'contradiction' });
      expect(result.flags).toEqual(flags);
    });

    it.each([
      ['another agency', { dealer: 'Skyline Homes' }, ['name_mismatch']],
      ['another agent', { dealer_agent: 'Faisal Qureshi' }, ['name_mismatch']],
      ['only the agent', { dealer: null }, []],
    ])('a dealer id linked to %s', async (_name, change, flags) => {
      const result = await draft('SALES', { ...booking, ...change }, { plot_id: ids.a118, dealer_id: ids.rehmat });
      expect(result.flags).toEqual(flags);
    });

    it('names that were not matched to a known owner or dealer', async () => {
      expect((await draft('RECOVERY', promise, { plot_id: ids.b117 })).flags).toEqual(['unverified_owner']);
      const result = await draft('SALES', booking, { plot_id: ids.a118, flags: ['possible_injection'] });
      expect(result.flags).toEqual(['possible_injection', 'unverified_dealer']);
      expect((await stored(result.draft_id)).flags).toEqual(result.flags);
    });

    it('the same payment arriving twice (voice note, then the deposit slip) on both drafts', async () => {
      const c123 = await t.idOf('plots', 'code', 'C-123');
      const payment = { plot: 'C-123', request_type: 'PAYMENT_ENTRY', amount_pkr: 500_000, payer_name: 'Mariam Shah' };
      const { rows: [slip] } = await t.client.query<{ id: number }>(`insert into inbound_messages (channel, raw_text) values ('IMAGE', 'slip') returning id`);

      const fromVoice = await draft('FINANCE', payment, { plot_id: c123 });
      expect(fromVoice.flags).not.toContain('possible_duplicate');
      const fromSlip = await t.run(createDraft, {
        record: { department: 'FINANCE', fields: { ...Object.fromEntries(Object.keys(RECORD_SCHEMAS.FINANCE.shape).map((k) => [k, null])), ...payment } },
        summary: 'Slip', confidence: 0.9, flags: [], plot_id: c123,
      }, { messageId: slip.id });

      expect(fromSlip.flags).toContain('possible_duplicate');
      expect((await stored(fromVoice.draft_id)).flags).toContain('possible_duplicate');
      // A different amount on the same plot is a different payment.
      const other = await draft('FINANCE', { ...payment, amount_pkr: 250_000 }, { plot_id: c123 });
      expect(other.flags).not.toContain('possible_duplicate');
    });
  });

  it('saves the same record once when the model repeats the call', async () => {
    const lead = { lead_name: 'Repeat Caller', phone: '0321-9998887' };
    const first = await draft('MARKETING_LEADS', lead);
    const before = await count('draft_records');
    expect((await draft('MARKETING_LEADS', lead)).draft_id).toBe(first.draft_id);
    expect(await count('draft_records')).toBe(before);
    expect((await draft('MARKETING_LEADS', { ...lead, block: 'B' })).draft_id).not.toBe(first.draft_id);
  });

  it('refuses any attempt to set the status or the message', async () => {
    const lead = { lead_name: 'Ali', phone: '0312-9988776' };
    await expect(draft('MARKETING_LEADS', lead, { status: 'APPROVED' })).rejects.toThrow(/status/);
    await expect(draft('MARKETING_LEADS', lead, { message_id: 1 })).rejects.toThrow(/message_id/);
  });

  it('needs a message to attach the draft to', async () => {
    const fields = { plot: null, block: null, complaint: 'x', contact_name: null, contact_phone: null, since: null };
    await expect(t.run(createDraft, {
      record: { department: 'CUSTOMER_SERVICE', fields }, summary: 'x', confidence: 1, flags: [],
    })).rejects.toThrow(/inbound message/);
  });

  it('never writes a final record', async () => {
    const { draft_id } = await draft('CUSTOMER_SERVICE', { complaint: 'x' });
    expect(draft_id).not.toBeNull();
    expect(await count('approved_records')).toBe(0);
    expect((await t.client.query(`select 1 from draft_records where status in ('APPROVED', 'REJECTED')`)).rows).toEqual([]);
  });
});
