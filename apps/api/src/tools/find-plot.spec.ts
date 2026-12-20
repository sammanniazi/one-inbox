import { createToolTest, type ToolTest } from '../../test/support/tool-test.js';
import { findPlot } from './find-plot.js';

describe('find_plot', () => {
  let t: ToolTest;
  const find = (input: object) => t.run(findPlot, input);

  beforeAll(async () => { t = await createToolTest(); }, 60_000);
  afterAll(() => t.close());

  it('finds a plot by code', async () => {
    expect(await find({ code: 'A-118' })).toEqual({
      result: 'found',
      total_matches: 1,
      plots: [{
        plot_id: expect.any(Number), code: 'A-118', block: 'A', size_marla: 5,
        price_pkr: 4_400_000, status: 'AVAILABLE', owner_id: null,
      }],
    });
  });

  it('accepts a loosely typed code and returns the owner id of a sold plot', async () => {
    const { plots } = await find({ code: 'plot b117' });
    expect(plots).toMatchObject([{ code: 'B-117', status: 'SOLD', owner_id: expect.any(Number) }]);
  });

  it.each(['A-999', 'Z-118', 'plot near the park'])('returns not_found for %j', async (code) => {
    expect(await find({ code })).toEqual({ result: 'not_found', total_matches: 0, plots: [] });
  });

  it('never falls back to block and size when the given code does not exist', async () => {
    expect((await find({ code: 'D-999', block: 'D', size_marla: 10 })).result).toBe('not_found');
  });

  it('returns found when block and size match exactly one plot', async () => {
    await t.client.query(`insert into plots (code, block_id, size_marla, price_pkr)
      select 'C-900', id, 3.5, 2500000 from blocks where code = 'C'`);
    expect(await find({ block: 'C', size_marla: 3.5 })).toMatchObject({
      result: 'found', plots: [{ code: 'C-900', size_marla: 3.5 }],
    });
  });

  it('reports several matches as ambiguous, available plots first', async () => {
    const found = await find({ block: 'd', size_marla: 10 });
    expect(found).toMatchObject({ result: 'ambiguous', total_matches: 4 });
    expect(found.plots.map((p) => p.code)).toEqual(['D-122', 'D-127', 'D-131', 'D-135']);
  });

  it('caps a long list but reports the full count', async () => {
    await t.client.query(`insert into plots (code, block_id, size_marla, price_pkr)
      select 'C-' || n, id, 4, 3000000 from blocks, generate_series(801, 812) n where code = 'C'`);
    const found = await find({ block: 'C', size_marla: 4 });
    expect(found.total_matches).toBe(12);
    expect(found.plots).toHaveLength(10);
  });

  it('rejects input with neither a code nor a block and size', async () => {
    await expect(find({ block: 'D' })).rejects.toThrow(/code, or both block and size_marla/);
  });

  it('treats SQL in the code as plain text', async () => {
    expect((await find({ code: `A-118'; drop table plots; --` })).result).toBe('not_found');
    expect((await find({ code: 'A-118' })).result).toBe('found');
  });
});
