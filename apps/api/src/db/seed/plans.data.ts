import { PLOTS } from './plots.data.js';

const MONTHS = 12;
const day = (month: number, date: number) =>
  `2026-${String(month).padStart(2, '0')}-${String(date).padStart(2, '0')}`;

type PlanSpec = {
  plot: string;
  monthlyPkr: number;
  /** Installments paid, counted from January 2026. */
  paid: number;
  lateFee?: { month: number; amountPkr: number; chargedOn: string };
};

/**
 * All plans run January to December 2026, due on the 10th. They end in December so the
 * brief's facts (e.g. B-117 has 3 dues) stay true when the demo is opened later.
 */
const SPECS: readonly PlanSpec[] = [
  // Brief 3: October, November and December are outstanding.
  { plot: 'B-117', monthlyPkr: 300_000, paid: 9 },
  // Brief 2: December paid on the 5th, before it was due, yet a late fee was charged.
  { plot: 'A-133', monthlyPkr: 300_000, paid: 12, lateFee: { month: 12, amountPkr: 5_000, chargedOn: day(12, 11) } },
  { plot: 'A-101', monthlyPkr: 250_000, paid: 12 },
  { plot: 'A-110', monthlyPkr: 250_000, paid: 11 },
  // A genuine late fee: November is unpaid.
  { plot: 'B-111', monthlyPkr: 250_000, paid: 10, lateFee: { month: 11, amountPkr: 5_000, chargedOn: day(11, 11) } },
  { plot: 'C-115', monthlyPkr: 350_000, paid: 12 },
  { plot: 'C-123', monthlyPkr: 500_000, paid: 8 },
  { plot: 'D-135', monthlyPkr: 500_000, paid: 11 },
];

export const PLANS = SPECS.map(({ plot: code, monthlyPkr, paid, lateFee }) => {
  const plot = PLOTS.find((p) => p.code === code);
  if (!plot?.owner) throw new Error(`Seed plan for ${code} needs an owned plot`);

  const downPaymentPkr = plot.pricePkr - monthlyPkr * MONTHS;
  if (downPaymentPkr <= 0) throw new Error(`Seed plan for ${code} exceeds the plot price`);

  return {
    plot: code,
    owner: plot.owner,
    totalPkr: plot.pricePkr,
    downPaymentPkr,
    downPayment: {
      receiptNo: `RCP-${code}-00`,
      amountPkr: downPaymentPkr,
      paidOn: '2025-12-20',
      method: 'bank_transfer' as const,
      bank: 'Bank Alfalah',
      referenceNo: `BAF-${code}-00`,
    },
    installments: Array.from({ length: MONTHS }, (_, i) => {
      const month = i + 1;
      const fee = lateFee?.month === month ? lateFee : null;
      return {
        seq: month,
        dueDate: day(month, 10),
        amountPkr: monthlyPkr,
        lateFeePkr: fee?.amountPkr ?? 0,
        lateFeeChargedOn: fee?.chargedOn ?? null,
        payment: month > paid ? null : {
          receiptNo: `RCP-${code}-${String(month).padStart(2, '0')}`,
          amountPkr: monthlyPkr,
          paidOn: day(month, 5),
          method: 'bank_transfer' as const,
          bank: 'HBL',
          referenceNo: `HBL-${code}-${String(month).padStart(2, '0')}`,
        },
      };
    }),
  };
});
