const LAC = 100_000;

type PlotSeed = {
  code: string;
  sizeMarla: number;
  pricePkr: number;
  status: 'AVAILABLE' | 'BOOKED' | 'SOLD';
  /** Membership number, null while the plot is available. */
  owner: string | null;
};

// [plot number, marla, price in lac, owner's number (0 = available)]
type Row = readonly [number, number, number, number];
const ROWS: Record<string, readonly Row[]> = {
  A: [
    [101, 5, 43, 2], [105, 5, 43, 3], [110, 5, 44, 4], [112, 5, 44, 0], [118, 5, 44, 0],
    [121, 5, 45, 5], [126, 5, 45, 0], [133, 5, 46, 6], [140, 10, 82, 7], [145, 10, 83, 8],
  ],
  B: [
    [102, 5, 41, 9], [108, 5, 41, 0], [111, 5, 42, 10], [117, 5, 45, 1], [120, 5, 42, 11],
    [125, 7, 58, 12], [130, 7, 59, 0], [134, 10, 80, 13], [139, 10, 81, 0], [144, 10, 81, 14],
  ],
  C: [
    [103, 5, 39, 15], [107, 5, 39, 0], [109, 7, 55, 16], [115, 7, 55, 17], [119, 7, 56, 0],
    [123, 10, 76, 18], [128, 10, 77, 0], [132, 10, 78, 19], [137, 20, 148, 20], [142, 20, 150, 0],
  ],
  D: [
    [104, 5, 38, 21], [106, 5, 38, 0], [113, 7, 53, 22], [116, 7, 54, 0], [122, 10, 75, 0],
    [127, 10, 77, 0], [131, 10, 79, 0], [135, 10, 80, 23], [138, 20, 145, 24], [143, 20, 146, 25],
  ],
};

/** Booked but not yet fully sold; every other owned plot is SOLD. */
const BOOKED = new Set(['A-110', 'B-111', 'C-115', 'D-135']);

export const BLOCKS = Object.keys(ROWS).map((code) => ({ code, name: `Block ${code}` }));

export const PLOTS: readonly PlotSeed[] = Object.entries(ROWS).flatMap(([block, rows]) =>
  rows.map(([number, sizeMarla, priceLac, owner]) => {
    const code = `${block}-${number}`;
    return {
      code,
      sizeMarla,
      pricePkr: priceLac * LAC,
      status: owner === 0 ? 'AVAILABLE' : BOOKED.has(code) ? 'BOOKED' : 'SOLD',
      owner: owner === 0 ? null : `ET-${String(owner).padStart(4, '0')}`,
    } as const;
  }),
);
