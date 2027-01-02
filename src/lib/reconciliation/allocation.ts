/**
 * Proportional allocation helpers for reconciliation.
 *
 * One settlement / ads / filing total often belongs to several SKU lines.
 * Splitting it must never create or lose money: every share is rounded to
 * paise and the rounding remainder goes to the largest-weight line, so
 * SUM(shares) === total exactly.
 */

export function round2(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return sign * (Math.round((Math.abs(value) + Number.EPSILON) * 100) / 100);
}

/**
 * Split `total` across `weights` proportionally.
 * - Weights <= 0 get no share while any positive weight exists.
 * - All weights zero/invalid: equal split (still sums to total).
 * - Remainder from paise rounding lands on the largest weight.
 */
export function allocateProportional(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const safeTotal = round2(Number(total) || 0);
  if (n === 1) return [safeTotal];

  const clean = weights.map((w) => {
    const v = Number(w);
    return Number.isFinite(v) && v > 0 ? v : 0;
  });
  const weightSum = clean.reduce((s, w) => s + w, 0);
  const effective = weightSum > 0 ? clean : clean.map(() => 1);
  const effectiveSum = effective.reduce((s, w) => s + w, 0);

  const shares = effective.map((w) => round2((safeTotal * w) / effectiveSum));
  const allocated = round2(shares.reduce((s, v) => s + v, 0));
  const remainder = round2(safeTotal - allocated);
  if (remainder !== 0) {
    let largest = 0;
    for (let i = 1; i < n; i++) {
      if (effective[i] > effective[largest]) largest = i;
    }
    shares[largest] = round2(shares[largest] + remainder);
  }
  return shares;
}

/** Calendar months touched by [start, end] inclusive (both 'YYYY-MM-DD...'). */
export function monthsTouched(startDate: string, endDate: string): number {
  const s = startDate.slice(0, 7).split('-').map(Number);
  const e = endDate.slice(0, 7).split('-').map(Number);
  if (s.length < 2 || e.length < 2 || s.some(isNaN) || e.some(isNaN)) return 1;
  const months = (e[0] - s[0]) * 12 + (e[1] - s[1]) + 1;
  return Math.max(1, months);
}

/**
 * Filing-charge months for [start, end] inclusive, prorated by calendar
 * month: each month contributes (days of the range inside it / days in
 * that month). One basis for every period type — a preset and a custom
 * range over the exact same dates charge the same, a full calendar
 * month charges exactly 1, and slicing a span at month boundaries sums
 * back to the span total. A period with no orders still charges its
 * prorated share (fee-only period policy).
 */
export function filingMonthsForRange(startDate: string, endDate: string): number {
  const parse = (v: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : NaN;
  };
  let cursor = parse(startDate);
  const end = parse(endDate);
  if (Number.isNaN(cursor) || Number.isNaN(end) || end < cursor) return 1;
  let months = 0;
  while (cursor <= end) {
    const d = new Date(cursor);
    const year = d.getUTCFullYear();
    const month = d.getUTCMonth();
    const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const monthEnd = Date.UTC(year, month, daysInMonth);
    const sliceEnd = Math.min(monthEnd, end);
    const sliceDays = Math.round((sliceEnd - cursor) / 86400000) + 1;
    months += sliceDays / daysInMonth;
    cursor = monthEnd + 86400000;
  }
  return Math.round(months * 10000) / 10000;
}
