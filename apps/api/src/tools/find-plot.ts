import { FindPlotInput, FindPlotOutput, normalizePlotCode } from '@one-inbox/shared';
import { and, eq, sql, type SQL } from 'drizzle-orm';
import type { Database } from '../db/database.js';
import { blocks, plots } from '../db/schema/index.js';
import { toResult } from './matching.js';
import { defineTool } from './tool.js';

export const findPlot = defineTool({
  name: 'find_plot',
  description:
    'Look up a plot by its code (e.g. "A-118"), or by block and size in marla when no code was given. ' +
    'Returns plot id, status, size, price in PKR and owner id. ' +
    'result "ambiguous" means several plots match: ask the sender which one, never pick one yourself. ' +
    '"not_found" means no such plot exists: ask the sender to confirm the code.',
  inputSchema: FindPlotInput,
  outputSchema: FindPlotOutput,
  readOnly: true,
  async execute({ db }, { code, block, size_marla }) {
    if (code !== null) {
      const normalized = normalizePlotCode(code);
      return search(db, normalized ? eq(plots.code, normalized) : sql`false`);
    }
    // The schema guarantees both are present when there is no code.
    return search(db, and(eq(blocks.code, block!.toUpperCase()), eq(plots.sizeMarla, size_marla!)));
  },
});

async function search(db: Database, where: SQL | undefined) {
  const matches = await db
    .select({
      plot_id: plots.id,
      code: plots.code,
      block: blocks.code,
      size_marla: plots.sizeMarla,
      price_pkr: plots.pricePkr,
      status: plots.status,
      owner_id: plots.ownerId,
    })
    .from(plots)
    .innerJoin(blocks, eq(blocks.id, plots.blockId))
    .where(where)
    // Enum order puts AVAILABLE first.
    .orderBy(plots.status, plots.code);
  const { summary, shown } = toResult(matches);
  return { ...summary, plots: shown };
}
