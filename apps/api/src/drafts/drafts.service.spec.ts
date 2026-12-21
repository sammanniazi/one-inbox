import { RECORD_SCHEMAS, type Department } from '@one-inbox/shared';
import { createToolTest, type ToolTest } from '../../test/support/tool-test.js';
import type { SessionUser } from '../auth/session.js';
import type { InboxService } from '../inbox/inbox.service.js';
import { DraftsService } from './drafts.service.js';

/** The clerk's login. */
const admin: SessionUser = { id: 0, email: 'admin@oneinbox.test', name: 'Admin', role: 'ADMIN', department: null };

describe('DraftsService', () => {
  let t: ToolTest;
  let service: DraftsService;
  let sales: SessionUser;
  let finance: SessionUser;
  const created: { text: string; parentId?: number | null }[] = [];

  const makeDraft = async (department: Department, fields: object, status = 'PENDING_REVIEW', question: string | null = null) => {
    const blank = Object.fromEntries(Object.keys(RECORD_SCHEMAS[department].shape).map((k) => [k, null]));
    const { rows: [m] } = await t.client.query<{ id: number }>(`insert into inbound_messages (channel, sender, raw_text) values ('TEXT', '0300-0000999', 'x') returning id`);
    const { rows: [d] } = await t.client.query<{ id: number }>(
      `insert into draft_records (message_id, department, status, fields, follow_up_question) values ($1, $2, $3, $4, $5) returning id`,
      [m.id, department, status, JSON.stringify({ ...blank, ...fields }), question],
    );
    return d.id;
  };
  const user = async (email: string): Promise<SessionUser> => {
    const { rows: [u] } = await t.client.query<SessionUser & { id: number }>(`select id, email, name, role, department from staff_users where email = $1`, [email]);
    return u;
  };

  const booking = { plot: 'A-118', client_name: 'Usman Tariq', client_phone: '0321-4455667', price_pkr: 4_400_000 };

  beforeAll(async () => {
    t = await createToolTest();
    const fakeInbox = {
      create: async (input: { text: string; parentId?: number | null }) => {
        created.push(input);
        const { rows: [m] } = await t.client.query<{ id: number }>(`insert into inbound_messages (channel, raw_text, parent_id) values ('TEXT', $1, $2) returning id`, [input.text, input.parentId ?? null]);
        return { id: m.id, flags: [] };
      },
    } as unknown as InboxService;
    service = new DraftsService(t.db, fakeInbox);
    sales = await user('sales@oneinbox.test');
    finance = await user('finance@oneinbox.test');
    admin.id = (await user('admin@oneinbox.test')).id;
  }, 60_000);
  afterAll(() => t.close());

  it('shows staff only their own department, and the clerk everything', async () => {
    const id = await makeDraft('SALES', booking);
    await expect(service.get(finance, id)).rejects.toThrow('Draft not found');
    expect((await service.get(sales, id)).draft.id).toBe(id);
    expect((await service.get(admin, id)).draft.id).toBe(id);
    expect((await service.list(finance, { limit: 100 })).every((d) => d.department === 'FINANCE')).toBe(true);
    // A staff member cannot widen the list with a department filter.
    expect((await service.list(finance, { limit: 100, department: 'SALES' })).every((d) => d.department === 'FINANCE')).toBe(true);
  });

  it('records every staff edit in the audit trail and validates the fields', async () => {
    const id = await makeDraft('SALES', { ...booking, price_pkr: 440_000 });
    expect(await service.update(sales, id, { fields: { price_pkr: 4_400_000 } })).toEqual({ id, changed: 1, status: 'PENDING_REVIEW' });
    const { events } = await service.get(sales, id);
    expect(events).toMatchObject([{ field: 'fields.price_pkr', before: 440_000, after: 4_400_000, user: 'sales test user' }]);
    await expect(service.update(sales, id, { fields: { client_phone: '12345' } })).rejects.toThrow('Some fields are invalid');
  });

  it('keeps an incomplete record with the clerk and hands it to the department once complete', async () => {
    const marketing = await user('marketing.leads@oneinbox.test');
    const id = await makeDraft('MARKETING_LEADS', { block: 'D', size_marla: 10 }, 'NEEDS_INFO', 'Naam aur number?');
    const sees = async () => (await service.list(marketing, { limit: 200, status: 'OPEN' })).some((d) => d.id === id);
    await expect(service.get(marketing, id)).rejects.toThrow('Draft not found');
    await expect(service.approve(marketing, id)).rejects.toThrow('Draft not found');
    expect(await sees()).toBe(false);
    expect((await service.stats(marketing)).some((row) => row.status === 'NEEDS_INFO')).toBe(false);

    expect(await service.update(admin, id, { fields: { lead_name: 'Ali' } })).toMatchObject({ status: 'NEEDS_INFO' });
    expect(await sees()).toBe(false);
    expect(await service.update(admin, id, { fields: { phone: '0300-1234567' } })).toMatchObject({ status: 'PENDING_REVIEW' });
    expect(await sees()).toBe(true);
    // Clearing a required field is not a way to hand it back.
    await expect(service.update(marketing, id, { fields: { phone: null } })).rejects.toThrow('Fill in before saving: phone');
  });

  it('lets the clerk send a complete record that had an open question', async () => {
    const id = await makeDraft('SALES', booking, 'NEEDS_INFO', 'A-118 ya A-119?');
    expect(await service.update(admin, id, {})).toMatchObject({ status: 'PENDING_REVIEW' });
    expect((await service.get(sales, id)).chat).toBeNull();
  });

  it('leaves the decision on a complete record to its department', async () => {
    const id = await makeDraft('SALES', booking);
    await expect(service.approve(admin, id)).rejects.toThrow('Only the department can approve');
    await expect(service.reject(admin, id, 'not mine')).rejects.toThrow('with its department');
    expect(await service.approve(sales, id)).toMatchObject({ status: 'APPROVED' });

    const incomplete = await makeDraft('SALES', { plot: 'A-118' }, 'NEEDS_INFO', 'Naam?');
    expect(await service.reject(admin, incomplete, 'Sender never answered')).toMatchObject({ status: 'REJECTED' });
  });

  it('shows the department the whole exchange, with the files sent earlier', async () => {
    const first = await makeDraft('SALES', { plot: 'A-118' }, 'NEEDS_INFO', 'Client ka naam?');
    const { message } = await service.get(admin, first);
    await t.client.query(`insert into attachments (message_id, storage_key, file_name, mime_type, size_bytes, sha256) values ($1, 'k-thread', 'slip.jpg', 'image/jpeg', 1, $2)`, [message.id, 'a'.repeat(64)]);
    const { rows: [answer] } = await t.client.query<{ id: number }>(`insert into inbound_messages (channel, raw_text, parent_id) values ('TEXT', 'Usman', $1) returning id`, [message.id]);
    expect(await service.canSeeMessage(sales, message.id)).toBe(false);
    const { rows: [d] } = await t.client.query<{ id: number }>(`insert into draft_records (message_id, department, fields) values ($1, 'SALES', $2) returning id`, [answer.id, JSON.stringify(booking)]);
    expect((await service.get(sales, d.id)).earlier).toMatchObject([{ rawText: 'x', question: 'Client ka naam?', attachments: [{ fileName: 'slip.jpg' }] }]);
    expect(await service.canSeeMessage(sales, message.id)).toBe(true);
    expect(await service.canSeeMessage(finance, message.id)).toBe(false);
  });

  it('re-routes to another department, keeping shared fields', async () => {
    const id = await makeDraft('SALES', booking);
    await service.update(sales, id, { department: 'MARKETING_LEADS' });
    const { draft, events } = await service.get(admin, id);
    // It lacks what a lead needs, so it goes back to the clerk with a question that fits.
    expect(draft).toMatchObject({ department: 'MARKETING_LEADS', status: 'NEEDS_INFO', followUpQuestion: 'Please send us: lead name, phone.' });
    expect(draft.fields).toMatchObject({ lead_name: null, phone: null });
    expect(events.map((e) => e.field)).toContain('department');
    await expect(service.get(sales, id)).rejects.toThrow('Draft not found');
  });

  it('approves only complete drafts, once, into an immutable record', async () => {
    const incomplete = await makeDraft('SALES', { plot: 'A-118' });
    await expect(service.approve(sales, incomplete)).rejects.toThrow(/client_name, client_phone, price_pkr/);

    const id = await makeDraft('SALES', booking);
    const result = await service.approve(sales, id);
    expect(result).toMatchObject({ id, status: 'APPROVED', approvedRecordId: expect.any(Number) });
    await expect(service.approve(sales, id)).rejects.toThrow('already APPROVED');
    await expect(service.update(sales, id, { fields: { price_pkr: 1 } })).rejects.toThrow('already APPROVED');
    await expect(t.client.query(`update approved_records set fields = '{}' where id = $1`, [result.approvedRecordId])).rejects.toThrow(/append-only/);
    expect((await service.approved(sales)).map((r) => r.draftId)).toContain(id);
    expect((await service.approved(finance)).map((r) => r.draftId)).not.toContain(id);
  });

  it('rejects with a reason', async () => {
    const id = await makeDraft('FINANCE', { plot: 'A-133', request_type: 'OTHER' });
    expect(await service.reject(finance, id, 'Duplicate of an earlier entry')).toEqual({ id, status: 'REJECTED' });
    expect((await service.get(finance, id)).draft).toMatchObject({ status: 'REJECTED', rejectionReason: 'Duplicate of an earlier entry', reviewer: 'finance test user' });
  });

  it("turns a follow-up answer into a threaded message and closes the old draft", async () => {
    const id = await makeDraft('MARKETING_LEADS', { block: 'D' }, 'NEEDS_INFO', 'Naam aur number?');
    const { messageId } = await service.answerFollowUp(admin, id, 'Ali Khan, 0300-1234567');
    expect(created.at(-1)).toMatchObject({ text: 'Ali Khan, 0300-1234567', parentId: expect.any(Number) });
    expect(messageId).toEqual(expect.any(Number));
    expect((await service.get(admin, id)).draft.status).toBe('REJECTED');
    await expect(service.answerFollowUp(admin, id, 'again')).rejects.toThrow('waiting for information');
  });
});
