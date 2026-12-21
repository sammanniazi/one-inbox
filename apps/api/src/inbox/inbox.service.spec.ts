import { RECORD_SCHEMAS } from '@one-inbox/shared';
import { createToolTest, type ToolTest } from '../../test/support/tool-test.js';
import type { LlmClient, SttClient, VisionClient } from '../agent/llm.js';
import type { StorageService } from '../storage/storage.service.js';
import { InboxService } from './inbox.service.js';

const blank = Object.fromEntries(Object.keys(RECORD_SCHEMAS.CUSTOMER_SERVICE.shape).map((k) => [k, null]));

/** A model that drafts one complaint and then finishes, every time it is run. */
function complaintModel(): LlmClient {
  let step = 0;
  return {
    model: 'scripted',
    async chat() {
      const draft = step++ % 2 === 0;
      const call = draft
        ? {
            id: `c${step}`,
            name: 'create_draft',
            arguments: JSON.stringify({
              record: { department: 'CUSTOMER_SERVICE', fields: { ...blank, complaint: 'Street light out', block: 'A' } },
              plot_id: null, owner_id: null, dealer_id: null, customer_id: null,
              summary: 'Street light out', confidence: 0.9, follow_up_question: null, question_reason: null, flags: [],
            }),
          }
        : { id: `c${step}`, name: 'finish', arguments: JSON.stringify({ outcome: 'drafted', note: 'ok' }) };
      return { content: null, toolCalls: [call], usage: { inputTokens: 1, outputTokens: 1 } };
    },
  };
}

describe('InboxService.process', () => {
  let t: ToolTest;
  let inbox: InboxService;

  beforeAll(async () => {
    t = await createToolTest();
    const unused = {} as SttClient & VisionClient & StorageService;
    inbox = new InboxService(t.db, unused, complaintModel(), unused, unused);
  }, 60_000);
  afterAll(() => t.close());

  it('replaces the untouched drafts of an earlier run instead of duplicating them (retry / restart)', async () => {
    const { rows: [m] } = await t.client.query<{ id: number }>(
      `insert into inbound_messages (channel, sender, raw_text, status) values ('TEXT', '0300-1112223', 'Street light kharab hai', 'PROCESSING') returning id`,
    );
    await inbox.process(m.id);
    await t.client.query(`update inbound_messages set status = 'PROCESSING' where id = $1`, [m.id]);
    await inbox.process(m.id);

    const { rows } = await t.client.query<{ status: string }>(`select status from draft_records where message_id = $1 order by id`, [m.id]);
    expect(rows.map((r) => r.status)).toEqual(['PENDING_REVIEW']);
  });
});
