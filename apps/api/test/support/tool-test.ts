import { seedDatabase } from '../../src/db/seed/seed-database.js';
import type { AgentTool, ToolContext } from '../../src/tools/tool.js';
import { createTestDb } from './test-db.js';

/** A seeded database, with helpers to run a tool the way the agent loop does. */
export async function createToolTest(today = '2026-12-20') {
  const t = await createTestDb();
  await seedDatabase(t.db, { password: 'test-password' });

  /** Runs a tool with every input key null unless given, as strict mode requires. */
  const run = <T extends AgentTool>(tool: T, input: object, context: Partial<ToolContext> = {}) => {
    const blank = Object.fromEntries(Object.keys(tool.inputSchema.shape).map((key) => [key, null]));
    return tool.run({ db: t.db, today, messageId: null, ...context }, { ...blank, ...input }) as ReturnType<T['run']>;
  };
  const idOf = async (table: string, column: string, value: string) => {
    const { rows } = await t.client.query<{ id: number }>(
      `select id from ${table} where ${column} = $1`, [value],
    );
    if (!rows[0]) throw new Error(`No ${table} with ${column} = ${value}`);
    return rows[0].id;
  };
  return { ...t, run, idOf };
}

export type ToolTest = Awaited<ReturnType<typeof createToolTest>>;
