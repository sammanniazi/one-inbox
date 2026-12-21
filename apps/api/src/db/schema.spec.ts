import { createTestDb, type TestDb } from '../../test/support/test-db.js';

describe('database schema', () => {
  let t: TestDb;
  const id = async (query: string) =>
    (await t.client.query<{ id: number }>(query)).rows[0].id;

  let staffId: number;
  let messageId: number;

  const insertDraft = (columns = '', values = '') =>
    id(`insert into draft_records (message_id, department, fields${columns})
        values (${messageId}, 'SALES', '{}'${values}) returning id`);

  beforeAll(async () => {
    t = await createTestDb();
    staffId = await id(`insert into staff_users (email, name, password_hash, role, department)
      values ('s@test.local', 'S', 'x', 'STAFF', 'SALES') returning id`);
    messageId = await id(`insert into inbound_messages (channel, sender, raw_text)
      values ('TEXT', '0321-4455667', 'hi') returning id`);
  }, 60_000);
  afterAll(() => t.close());

  it('re-running migrations is a no-op', async () => {
    const count = () => t.client.query('select * from drizzle.__drizzle_migrations');
    const before = (await count()).rows.length;
    await t.runMigrations();
    expect(before).toBeGreaterThan(0);
    expect((await count()).rows).toHaveLength(before);
  });

  it('creates every planned table', async () => {
    const { rows } = await t.client.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public' order by 1`,
    );
    expect(rows.map((r) => r.table_name)).toEqual([
      'approved_records', 'attachments', 'blocks', 'chat_messages', 'chat_settings', 'chats', 'customers', 'dealers', 'draft_records',
      'inbound_messages', 'installment_plans', 'installments', 'owners', 'payments', 'plots',
      'record_events', 'staff_users', 'stored_files',
    ]);
  });

  it('indexes every foreign key', async () => {
    const { rows } = await t.client.query(`
      select c.conrelid::regclass::text as tbl, a.attname
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
      where c.contype = 'f' and c.connamespace = 'public'::regnamespace
        and not exists (select 1 from pg_index i
          where i.indrelid = c.conrelid and i.indkey[0] = a.attnum)`);
    expect(rows).toEqual([]);
  });

  it('has trigram indexes for fuzzy names', async () => {
    const { rows } = await t.client.query<{ tablename: string }>(
      `select tablename from pg_indexes where indexdef like '%gin_trgm_ops%' order by 1`,
    );
    expect(rows.map((r) => r.tablename)).toEqual(['customers', 'dealers', 'dealers', 'owners']);
  });

  it('defaults a draft to PENDING_REVIEW', async () => {
    const draftId = await insertDraft();
    const { rows } = await t.client.query(`select status from draft_records where id = ${draftId}`);
    expect(rows).toEqual([{ status: 'PENDING_REVIEW' }]);
  });

  it('rejects NEEDS_INFO without a follow-up question', async () => {
    await expect(insertDraft(', status', `, 'NEEDS_INFO'`)).rejects.toThrow(/needs_info_has_question/);
    await expect(
      insertDraft(', status, follow_up_question', `, 'NEEDS_INFO', 'Aap ka number?'`),
    ).resolves.toBeGreaterThan(0);
  });

  it('rejects APPROVED without a reviewer', async () => {
    await expect(insertDraft(', status', `, 'APPROVED'`)).rejects.toThrow(/decision_has_reviewer/);
  });

  it('rejects REJECTED without a reason', async () => {
    await expect(
      insertDraft(', status, reviewed_by, reviewed_at', `, 'REJECTED', ${staffId}, now()`),
    ).rejects.toThrow(/rejection_has_reason/);
  });

  it('rejects an approved record without an approver', async () => {
    const draftId = await insertDraft();
    await expect(
      t.client.query(`insert into approved_records (draft_id, department, fields) values (${draftId}, 'SALES', '{}')`),
    ).rejects.toThrow(/approved_by/);
  });

  it('allows one approved record per draft, and never changes or deletes it', async () => {
    const draftId = await insertDraft();
    const insert = `insert into approved_records (draft_id, department, fields, approved_by)
      values (${draftId}, 'SALES', '{"plot":"A-118"}', ${staffId})`;
    await t.client.query(insert);
    await expect(t.client.query(insert)).rejects.toThrow(/unique/);
    await expect(t.client.query(`update approved_records set fields = '{}'`)).rejects.toThrow(/append-only/);
    await expect(t.client.query('delete from approved_records')).rejects.toThrow(/append-only/);
    await expect(t.client.query('truncate approved_records')).rejects.toThrow(/append-only/);
  });

  it('keeps the audit trail append-only', async () => {
    const draftId = await insertDraft();
    await t.client.query(`insert into record_events (draft_id, field, before, after, user_id)
      values (${draftId}, 'price_pkr', '1', '2', ${staffId})`);
    await expect(t.client.query(`update record_events set after = '3'`)).rejects.toThrow(/append-only/);
    await expect(t.client.query('delete from record_events')).rejects.toThrow(/append-only/);
    await expect(t.client.query('truncate record_events')).rejects.toThrow(/append-only/);
  });

  it.each([
    ['STAFF', 'null'],
    ['ADMIN', `'SALES'`],
  ])('rejects %s with department %s', async (role, department) => {
    await expect(
      t.client.query(`insert into staff_users (email, name, password_hash, role, department)
        values ('x@test.local', 'X', 'x', '${role}', ${department})`),
    ).rejects.toThrow(/department_matches_role/);
  });

  it('rejects a phone that is not normalised', async () => {
    await expect(
      t.client.query(`insert into customers (name, phone) values ('X', '03214455667')`),
    ).rejects.toThrow(/phone_format/);
  });
});
