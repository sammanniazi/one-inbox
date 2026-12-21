import { getDrizzleToken } from '@nestjs/drizzle';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { LLM, STT, VISION } from '../src/ai/ai.module.js';
import { AppModule } from '../src/app.module.js';
import { readUpload } from '../src/copilot/upload-token.js';
import { seedDatabase } from '../src/db/seed/seed-database.js';
import { createTestDb, type TestDb } from './support/test-db.js';

const PASSWORD = 'e2e-password';

describe('One Inbox API (e2e)', () => {
  let app: INestApplication<App>;
  let t: TestDb;
  const http = () => request(app.getHttpServer());
  const login = async (email: string) => {
    const res = await http().post('/auth/login').send({ email, password: PASSWORD }).expect(200);
    return String(res.headers['set-cookie']).split(';')[0];
  };

  beforeAll(async () => {
    process.env.MCP_TOKEN = 'test-mcp-token';
    process.env.SESSION_SECRET = 'test-session-secret-0123456789';
    t = await createTestDb();
    await seedDatabase(t.db, { password: PASSWORD });
    const notUsed = { model: 'test', chat: async () => { throw new Error('no model in e2e'); } };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDrizzleToken()).useValue(t.db)
      .overrideProvider(LLM).useValue(notUsed)
      .overrideProvider(STT).useValue({ model: 'test', transcribe: notUsed.chat })
      .overrideProvider(VISION).useValue({ readImage: notUsed.chat })
      .compile();
    app = module.createNestApplication();
    await app.init();
  }, 60_000);
  afterAll(async () => {
    await app.close();
    await t.close();
  });

  describe('copilot', () => {
    const run = (cookie = '') =>
      http().post('/copilotkit/agent/default/run').set('Cookie', cookie).set('Accept', 'text/event-stream').send({
        threadId: 't', runId: 'r', state: {}, tools: [], context: [], forwardedProps: {}, messages: [{ id: '1', role: 'user', content: 'hi' }],
      });

    it('needs a session', async () => {
      await run().expect(401);
      await http().get('/copilotkit/info').expect(401);
      await http().post('/copilot/uploads').expect(401);
    });

    it('is for the clerk only', async () => {
      const sales = await login('sales@oneinbox.test');
      await run(sales).expect(403);
      await http().get('/copilotkit/info').set('Cookie', sales).expect(403);
      await http().post('/copilot/uploads').set('Cookie', sales).attach('file', Buffer.from('png'), { filename: 'slip.png', contentType: 'image/png' }).expect(403);
    });

    it('streams AG-UI events that a proxy may not hold back', async () => {
      const res = await run(await login('admin@oneinbox.test')).expect(200);
      expect(res.headers['content-type']).toContain('text/event-stream');
      expect(res.headers['cache-control']).toContain('no-transform');
      expect(res.text).toContain('RUN_STARTED');
      expect(res.text).toContain('RUN_ERROR'); // the model is stubbed to fail here
    });

    it('does not expose the runtime routes the chat does not use', async () => {
      const cookie = await login('admin@oneinbox.test');
      for (const path of ['threads', 'threads/t/messages', 'cpk-debug-events', 'memories']) await http().get(`/copilotkit/${path}`).set('Cookie', cookie).expect(404);
    });

    it('keeps an uploaded photo private to the person who attached it', async () => {
      const [admin, finance] = [await login('admin@oneinbox.test'), await login('finance@oneinbox.test')];
      const { id } = (await http().get('/auth/me').set('Cookie', admin).expect(200)).body.user;
      const png = { filename: 'slip.png', contentType: 'image/png' };
      const { body } = await http().post('/copilot/uploads').set('Cookie', admin).attach('file', Buffer.from('png'), png).expect(201);
      const path = body.url.replace('/api', '');
      const res = await http().get(path).set('Cookie', admin).expect(200);
      expect(res.headers['cache-control']).toBe('private, no-cache');
      await http().get(path).set('Cookie', finance).expect(403);
      // Another admin's link does not work either.
      const token = path.split('/').at(-1);
      expect(await readUpload(token, id)).not.toBeNull();
      expect(await readUpload(token, id + 1)).toBeNull();
      await http().post('/copilot/uploads').set('Cookie', admin).attach('file', Buffer.from('<x>'), { filename: 'x.html', contentType: 'text/html' }).expect(400);
    });
  });

  it('reports health', async () => {
    const res = await http().get('/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', database: 'ok' });
  });

  it('requires a session and rejects wrong passwords', async () => {
    await http().get('/drafts').expect(401);
    await http().post('/auth/login').send({ email: 'sales@oneinbox.test', password: 'wrong' }).expect(401);
    await http().post('/auth/login').send({ email: 'not-an-email', password: 'x' }).expect(400);
  });

  it('logs in per department and scopes drafts server-side', async () => {
    const { rows: [m] } = await t.client.query<{ id: number }>(`insert into inbound_messages (channel, raw_text) values ('TEXT', 'x') returning id`);
    const { rows: [d] } = await t.client.query<{ id: number }>(
      `insert into draft_records (message_id, department, fields) values ($1, 'SALES', '{"plot":"A-118","client_name":"U","client_phone":"0321-4455667","price_pkr":4400000}') returning id`, [m.id],
    );
    const sales = await login('sales@oneinbox.test');
    const finance = await login('finance@oneinbox.test');
    expect((await http().get('/auth/me').set('Cookie', sales).expect(200)).body.user).toMatchObject({ department: 'SALES' });
    await http().get(`/drafts/${d.id}`).set('Cookie', finance).expect(404);
    await http().post(`/drafts/${d.id}/approve`).set('Cookie', finance).expect(404);
    await http().post(`/drafts/${d.id}/approve`).set('Cookie', await login('admin@oneinbox.test')).expect(403);
    await http().post(`/drafts/${d.id}/approve`).set('Cookie', sales).expect(201);
    await http().post(`/drafts/${d.id}/approve`).set('Cookie', sales).expect(409);
    await http().get('/messages').set('Cookie', sales).expect(403);
  });

  it('keeps WhatsApp and new messages for the clerk', async () => {
    const [clerk, sales] = [await login('admin@oneinbox.test'), await login('sales@oneinbox.test')];
    await http().get('/whatsapp').set('Cookie', clerk).expect(200);
    await http().get('/chats').set('Cookie', clerk).expect(200);
    for (const path of ['/whatsapp', '/chats', '/chats/1']) await http().get(path).set('Cookie', sales).expect(403);
    for (const path of ['/whatsapp/connect', '/whatsapp/logout', '/chats/1/messages', '/chat-messages/1/send', '/messages']) await http().post(path).set('Cookie', sales).send({ text: 'Hi' }).expect(403);
    await http().patch('/chats/1').set('Cookie', sales).send({ autoAsk: false }).expect(403);
  });

  it('accepts a text message and queues it', async () => {
    const admin = await login('admin@oneinbox.test');
    const res = await http().post('/messages').set('Cookie', admin).field('text', 'Plot A-118 book kar dein').expect(201);
    expect(res.body).toMatchObject({ id: expect.any(Number), status: 'QUEUED' });
    await http().post('/messages').set('Cookie', admin).attach('file', Buffer.from('MZ'), { filename: 'x.exe', contentType: 'application/x-msdownload' }).expect(400);
  });

  it('serves the tools over MCP only with the bearer token, and offers no approve tool', async () => {
    const rpc = (body: object, token = 'test-mcp-token') =>
      http().post('/mcp').set('Authorization', `Bearer ${token}`).set('Accept', 'application/json, text/event-stream').send(body);
    await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, 'wrong').expect(401);
    await rpc({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } }).expect(200);
    const list = await rpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }).expect(200);
    const names = list.body.result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(expect.arrayContaining(['find_plot', 'find_owner', 'get_dues', 'get_payments', 'submit_message']));
    expect(names).not.toContain('create_draft');
    expect(names.some((n: string) => n.includes('approve'))).toBe(false);

    const call = await rpc({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'find_plot', arguments: { code: 'B-117', block: null, size_marla: null } } }).expect(200);
    expect(JSON.parse(call.body.result.content[0].text)).toMatchObject({ result: 'found', plots: [{ code: 'B-117' }] });
  });
});
