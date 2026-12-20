import { z } from 'zod';
import { Pkr, PlotCode } from './records.js';

export const PLOT_STATUSES = ['AVAILABLE', 'BOOKED', 'SOLD'] as const;
export const PlotStatus = z.enum(PLOT_STATUSES);

/** `a118`, `Plot A 118` → `A-118`. Null when the text is not exactly one plot code. */
export function normalizePlotCode(value: string): string | null {
  const match = /^\s*(?:plot\s*(?:no\.?\s*)?)?([a-z])\s*-?\s*(\d{1,4})\s*$/i.exec(value);
  return match ? `${match[1].toUpperCase()}-${match[2]}` : null;
}

/** Tool inputs are strict with nullable (never optional) keys, as OpenAI strict mode requires. */
export const FindPlotInput = z
  .strictObject({
    code: z.string().nullable().describe('Plot code such as "A-118". Null if not stated.'),
    block: z
      .string()
      .regex(/^[A-Za-z]$/)
      .nullable()
      .describe('Block letter such as "D". Used only when code is null.'),
    size_marla: z
      .number()
      .positive()
      .nullable()
      .describe('Plot size in marla. Used only when code is null.'),
  })
  .refine(
    (input) => input.code?.trim() || (input.code === null && input.block && input.size_marla),
    'Provide a code, or both block and size_marla',
  );

export const PlotMatch = z.strictObject({
  plot_id: z.int(),
  code: PlotCode,
  block: z.string(),
  size_marla: z.number(),
  price_pkr: Pkr,
  status: PlotStatus,
  owner_id: z.int().nullable(),
});

export const LookupResult = z.enum(['found', 'ambiguous', 'not_found']);

export const FindPlotOutput = z.strictObject({
  result: LookupResult,
  total_matches: z.int().nonnegative(),
  plots: z.array(PlotMatch),
});
