/** Figures read off a stretch of a series: highs and lows, the deepest fall, rising days. */

const isNum = (v: number) => Number.isFinite(v);

export interface Extremes {
  /** Index of the highest and lowest value (−1 without values). */
  hi: number;
  lo: number;
}

export function highLow(values: readonly number[], a: number, b: number): Extremes {
  let hi = -1;
  let lo = -1;
  for (let i = Math.max(0, a); i <= Math.min(values.length - 1, b); i++) {
    const v = values[i];
    if (!isNum(v)) continue;
    if (hi < 0 || v > values[hi]) hi = i;
    if (lo < 0 || v < values[lo]) lo = i;
  }
  return { hi, lo };
}

export interface Drawdown {
  /** Deepest fall from a previous high inside the stretch (≤ 0; −0.12 = 12 % down). */
  depth: number;
  /** Where that fall started (the high) and where it bottomed. */
  peak: number;
  trough: number;
}

/** Deepest peak-to-trough fall of a positive series (an index or a price) between a and b. */
export function maxDrawdownIn(values: readonly number[], a: number, b: number): Drawdown {
  let peak = -1;
  let best: Drawdown = { depth: 0, peak: -1, trough: -1 };
  for (let i = Math.max(0, a); i <= Math.min(values.length - 1, b); i++) {
    const v = values[i];
    if (!isNum(v) || v <= 0) continue;
    if (peak < 0 || v > values[peak]) peak = i;
    const dd = v / values[peak] - 1;
    if (dd < best.depth) best = { depth: dd, peak, trough: i };
  }
  return best;
}

/** Steps up and down between consecutive points of a stretch. */
export function upDownSteps(values: readonly number[], a: number, b: number) {
  let up = 0;
  let down = 0;
  for (let i = Math.max(1, a + 1); i <= Math.min(values.length - 1, b); i++) {
    const d = values[i] - values[i - 1];
    if (!isNum(d)) continue;
    if (d > 0) up++;
    else if (d < 0) down++;
  }
  return { up, down };
}

/** Calendar days between two epoch-ms times (rounded). */
export function daysBetweenTimes(t0: number, t1: number): number {
  return Math.round((t1 - t0) / 86_400_000);
}

/**
 * Yearly pace of a return earned over `days`. Shown only from 90 days on: a few good weeks
 * compounded over a year give a number that means nothing.
 */
export function annualPace(ratio: number, days: number): number | null {
  if (days < 90 || !(ratio > -1)) return null;
  return Math.pow(1 + ratio, 365 / days) - 1;
}
