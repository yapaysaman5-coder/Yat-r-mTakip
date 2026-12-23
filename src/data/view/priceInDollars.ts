/**
 * A lira price chart in dollars (docs/01-PROJE-DOKUMANI.md §6.17, "₺ / $"): each day's prices
 * (open, high, low, close) divided by that day's Dolar/TL close, or the last one before it
 * (a holiday, a weekend). Days before the first known rate are left out. Hourly bars use their
 * own day's rate; today's comes from the live rate where it is newer.
 *
 * Pure: prices and rates in, prices out.
 */
import { trDay } from '@/domain';

import type { Bar, DailyClose } from '../market/types';

/** The rate on or before each day, for days in ascending order (-1: none yet). */
function ratesFor(dates: readonly string[], rates: readonly DailyClose[]): number[] {
  const out: number[] = [];
  let k = -1;
  for (const d of dates) {
    while (k + 1 < rates.length && rates[k + 1].date <= d) k++;
    out.push(k >= 0 && rates[k].close > 0 ? rates[k].close : -1);
  }
  return out;
}

const divide = (v: number | undefined, r: number) => (v === undefined ? undefined : v / r);

export function daysInDollars(
  days: readonly DailyClose[],
  rates: readonly DailyClose[],
): DailyClose[] {
  const r = ratesFor(
    days.map((d) => d.date),
    rates,
  );
  const out: DailyClose[] = [];
  days.forEach((d, i) => {
    if (r[i] < 0) return;
    const x: DailyClose = { date: d.date, close: d.close / r[i] };
    if (d.open !== undefined) x.open = divide(d.open, r[i]);
    if (d.high !== undefined) x.high = divide(d.high, r[i]);
    if (d.low !== undefined) x.low = divide(d.low, r[i]);
    out.push(x);
  });
  return out;
}

export function barsInDollars(
  bars: readonly Bar[],
  rates: readonly DailyClose[],
  live?: { date: string; rate: number } | null,
): Bar[] {
  const all =
    live && live.rate > 0 && (!rates.length || rates[rates.length - 1].date <= live.date)
      ? [...rates.filter((x) => x.date < live.date), { date: live.date, close: live.rate }]
      : rates;
  const r = ratesFor(
    bars.map((b) => trDay(new Date(b.t))),
    all,
  );
  const out: Bar[] = [];
  bars.forEach((b, i) => {
    if (r[i] < 0) return;
    out.push({
      t: b.t,
      open: b.open / r[i],
      high: b.high / r[i],
      low: b.low / r[i],
      close: b.close / r[i],
    });
  });
  return out;
}

/** A lira amount on a day in dollars (a trade's price), or null without a rate by then. */
export function amountInDollars(
  amount: number,
  date: string,
  rates: readonly DailyClose[],
): number | null {
  const r = ratesFor([date], rates)[0];
  return r > 0 ? amount / r : null;
}
