/**
 * Mumlar: daily points grouped into day, week or month candles (docs/02-HESAPLAMA-MOTORU.md
 * §18.9). Each candle keeps which points it was made of, so a finger on a candle reads its
 * days and the records inside it.
 *
 * - Close: the period's last close.
 * - Open: the first day's own open when the source gave one, else the previous close (the
 *   first candle without either opens at its first close). A portfolio's line has no opens,
 *   so its candles join: each opens where the last one closed.
 * - High / low: the days' own highs and lows where known, else their closes; never inside
 *   the body.
 *
 * Plain TypeScript, no drawing.
 */

/** `hour` / `hour4`: from intraday bars (4 hours: UTC blocks, as exchanges cut them). */
export type CandlePeriod = 'hour' | 'hour4' | 'day' | 'week' | 'month';

export const isIntradayPeriod = (p: CandlePeriod): p is 'hour' | 'hour4' =>
  p === 'hour' || p === 'hour4';

const HOUR = 3_600_000;

export interface CandleInput {
  /** Istanbul day of each point, yyyy-mm-dd. */
  days: readonly string[];
  /** Time each point is drawn at (epoch ms). */
  times: readonly number[];
  close: readonly number[];
  /** The days' own open / high / low where known (NaN or missing: unknown). */
  open?: readonly (number | undefined)[];
  high?: readonly (number | undefined)[];
  low?: readonly (number | undefined)[];
}

export interface Candles {
  period: CandlePeriod;
  /** Drawn at the period's last point. */
  times: number[];
  /** The period's first and last day. */
  fromDay: string[];
  toDay: string[];
  /** Indices (into the input) of the period's first and last point. */
  first: number[];
  last: number[];
  open: number[];
  high: number[];
  low: number[];
  close: number[];
}

const isNum = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v);

/** The Monday of a day's week (ISO weeks), yyyy-mm-dd. */
export function weekOf(day: string): string {
  const t = Date.parse(`${day}T00:00:00Z`);
  const dow = (new Date(t).getUTCDay() + 6) % 7; // Monday 0 … Sunday 6
  return new Date(t - dow * 86_400_000).toISOString().slice(0, 10);
}

/** The key that puts days of one period together. */
export function periodKey(day: string, period: CandlePeriod): string {
  return period === 'day' ? day : period === 'week' ? weekOf(day) : day.slice(0, 7);
}

export function toCandles(input: CandleInput, period: CandlePeriod): Candles {
  const { days, times, close } = input;
  // Intraday periods go by the point's moment, the others by its day.
  const keyOf = (i: number) =>
    period === 'hour'
      ? String(Math.floor(times[i] / HOUR))
      : period === 'hour4'
        ? String(Math.floor(times[i] / (4 * HOUR)))
        : periodKey(days[i], period);
  const out: Candles = {
    period,
    times: [],
    fromDay: [],
    toDay: [],
    first: [],
    last: [],
    open: [],
    high: [],
    low: [],
    close: [],
  };
  let prevClose = NaN;
  let i = 0;
  while (i < close.length) {
    if (!isNum(close[i])) {
      i++;
      continue;
    }
    const key = keyOf(i);
    const a = i;
    let b = i;
    let hi = -Infinity;
    let lo = Infinity;
    for (; i < close.length && keyOf(i) === key; i++) {
      const c = close[i];
      if (!isNum(c)) continue;
      b = i;
      const h = input.high?.[i];
      const l = input.low?.[i];
      hi = Math.max(hi, isNum(h) ? h : c, c);
      lo = Math.min(lo, isNum(l) ? l : c, c);
    }
    const ownOpen = input.open?.[a];
    const open = isNum(ownOpen) ? ownOpen : isNum(prevClose) ? prevClose : close[a];
    out.times.push(times[b]);
    out.fromDay.push(days[a]);
    out.toDay.push(days[b]);
    out.first.push(a);
    out.last.push(b);
    out.open.push(open);
    out.high.push(Math.max(hi, open));
    out.low.push(Math.min(lo, open));
    out.close.push(close[b]);
    prevClose = close[b];
  }
  return out;
}

/** Index of the candle holding input point `i` (−1 when none). */
export function candleOf(c: Candles, i: number): number {
  let lo = 0;
  let hi = c.last.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (i < c.first[mid]) hi = mid - 1;
    else if (i > c.last[mid]) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** A series of the input points, read at each candle's last point. */
export function atCandles(c: Candles, values: readonly number[]): number[] {
  return c.last.map((i) => values[i]);
}
