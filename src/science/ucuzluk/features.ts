/**
 * Ucuzluk: the four (five) measures of a day, known on that day (step 2 of the research).
 * A line-for-line port of `features()` in scripts/research/ucuzluk/model.py, including pandas'
 * calendar windows: "365D" holds the days in (t − 365, t].
 *
 * - rank1y: share of the past year's closes (the day itself left out) below the day's close.
 * - ma2y: log(close ÷ mean of the closes in the last 730 days).
 * - ddath: log(close ÷ highest close so far).
 * - r12m: log(close ÷ the last close at least 365 days earlier).
 * - ma4y: as ma2y over 1460 days, only once 1460 days of history exist.
 * - vol: standard deviation of daily log changes over 730 days × √(changes in the last 365 days).
 *
 * Nothing is given before 730 days of history (the research's warm-up).
 */

export interface Measures {
  /** Per day: rank1y, ma2y, ddath, r12m, ma4y. NaN where not known yet. */
  raw: Float64Array[];
  vol: Float64Array;
}

const MS_DAY = 86_400_000;

/** "2024-05-31" → days since 1970-01-01. */
export function dayNumber(date: string): number {
  return Math.round(
    Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / MS_DAY,
  );
}

export function measures(days: readonly number[], closes: readonly number[]): Measures {
  const n = closes.length;
  const rank = new Float64Array(n).fill(NaN);
  const ma2 = new Float64Array(n).fill(NaN);
  const dd = new Float64Array(n).fill(NaN);
  const r12 = new Float64Array(n).fill(NaN);
  const ma4 = new Float64Array(n).fill(NaN);
  const vol = new Float64Array(n).fill(NaN);
  if (n === 0) return { raw: [rank, ma2, dd, r12, ma4], vol };
  const first = days[0];

  // Window starts (first index inside (t − span, t]) move forward with t.
  let s365 = 0;
  let s730 = 0;
  let s1460 = 0;
  let sum730 = 0;
  let sum1460 = 0;
  // Log changes: r[i] = log(c[i] / c[i−1]) for i ≥ 1. Window sums for the 730-day std.
  let rs730 = 1;
  let rsum = 0;
  let rsq = 0;
  let r365 = 1;
  let peak = -Infinity;
  let lag = -1; // last index with days[lag] ≤ t − 365
  const r = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) r[i] = Math.log(closes[i] / closes[i - 1]);

  for (let i = 0; i < n; i++) {
    const t = days[i];
    const c = closes[i];
    sum730 += c;
    sum1460 += c;
    while (days[s365] <= t - 365) s365++;
    while (days[s730] <= t - 730) sum730 -= closes[s730++];
    while (days[s1460] <= t - 1460) sum1460 -= closes[s1460++];
    if (i >= 1) {
      rsum += r[i];
      rsq += r[i] * r[i];
    }
    while (rs730 <= i && days[rs730] <= t - 730) {
      rsum -= r[rs730];
      rsq -= r[rs730] * r[rs730];
      rs730++;
    }
    while (r365 <= i && days[r365] <= t - 365) r365++;
    while (lag + 1 < n && days[lag + 1] <= t - 365) lag++;
    peak = Math.max(peak, c);

    if (t < first + 730) continue; // warm-up: nothing yet
    // rank1y: the window's earlier closes below today's.
    const count = i - s365;
    if (count > 0) {
      let below = 0;
      for (let k = s365; k < i; k++) if (closes[k] < c) below++;
      rank[i] = below / count;
    }
    ma2[i] = Math.log(c / (sum730 / (i - s730 + 1)));
    dd[i] = Math.log(c / peak);
    if (lag >= 0) r12[i] = Math.log(c / closes[lag]);
    if (t >= first + 1460) ma4[i] = Math.log(c / (sum1460 / (i - s1460 + 1)));
    // Sample standard deviation of the log changes in the window (index 0 has none).
    const m = i - rs730 + 1;
    if (m >= 2) {
      const mean = rsum / m;
      const variance = Math.max(0, (rsq - m * mean * mean) / (m - 1));
      vol[i] = Math.sqrt(variance) * Math.sqrt(i - r365 + 1);
    }
  }
  return { raw: [rank, ma2, dd, r12, ma4], vol };
}

/** A lira series in dollars: each close divided by the dollar rate on the day or the last before. */
export function inDollars(
  days: readonly number[],
  closes: readonly number[],
  rateDays: readonly number[],
  rates: readonly number[],
): { days: number[]; closes: number[] } {
  const outDays: number[] = [];
  const outCloses: number[] = [];
  let k = -1;
  for (let i = 0; i < days.length; i++) {
    while (k + 1 < rateDays.length && rateDays[k + 1] <= days[i]) k++;
    if (k < 0) continue;
    outDays.push(days[i]);
    outCloses.push(closes[i] / rates[k]);
  }
  return { days: outDays, closes: outCloses };
}
