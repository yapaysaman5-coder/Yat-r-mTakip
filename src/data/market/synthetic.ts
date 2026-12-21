import { addDays } from '@/domain';

import { bridge, mulberry32 } from '../demo/market';
import { sessionAt, type Venue } from './session';
import { trDay, trDayStart } from './time';
import { BAR_MS, type Bar, type DailyClose, type IntradaySpan } from './types';

/**
 * Illustrative intraday bars for the example portfolio and the web preview (which cannot
 * reach the real sources). Never used for real holdings: those take bars from a source or
 * stay at their last known price.
 *
 * Each day's bars run, inside the venue's trading hours, from the previous day's close to
 * that day's close (today: to the current price), as a seeded random bridge; the same inputs
 * always give the same bars. Hourly bars are made from the five-minute ones, so a day reads
 * the same on both charts.
 */
export function syntheticBars({
  key,
  venue,
  span,
  from,
  now,
  closeOn,
  price,
}: {
  /** Seeds the path (asset id or source code). */
  key: string;
  venue: Venue;
  span: IntradaySpan;
  from: number;
  now: number;
  /** Close of an Istanbul day (yyyy-mm-dd), if known. */
  closeOn: (day: string) => number | undefined;
  /** The current price (today's last bar ends at it). */
  price: number;
}): Bar[] {
  const five = fiveMinuteBars(key, venue, from, now, closeOn, price);
  return span === 'day' ? five : toBars(five, BAR_MS[span]);
}

function fiveMinuteBars(
  key: string,
  venue: Venue,
  from: number,
  now: number,
  closeOn: (day: string) => number | undefined,
  price: number,
): Bar[] {
  const step = BAR_MS.day;
  const byDay = new Map<string, number[]>();
  for (let t = Math.ceil(from / step) * step; t <= now; t += step) {
    if (!sessionAt(venue, t).open) continue;
    const day = trDay(t);
    byDay.set(day, [...(byDay.get(day) ?? []), t]);
  }
  const today = trDay(now);
  // The example's prices change every day, markets open or not: on a day its venue is closed,
  // today's move is spread over the whole day instead of jumping at the end.
  if (!byDay.has(today) && trDayStart(today) >= from) {
    for (let t = trDayStart(today); t <= now; t += step)
      byDay.set(today, [...(byDay.get(today) ?? []), t]);
  }
  const before = (day: string) => {
    for (let k = 1; k <= 10; k++) {
      const c = closeOn(addDays(day, -k));
      if (c !== undefined) return c;
    }
    return undefined;
  };
  const vol = 0.0011;
  const out: Bar[] = [];
  for (const [day, times] of byDay) {
    const end = day === today ? price : (closeOn(day) ?? before(day) ?? price);
    const start = before(day) ?? end;
    const path = bridge(seedOf(`${key}|${day}`), start, end, vol, times.length + 1);
    times.forEach((t, k) => {
      const open = path[k];
      const close = path[k + 1];
      const wiggle = Math.abs(open - close) * 0.35 + close * vol * 0.4;
      out.push({
        t,
        open,
        high: Math.max(open, close) + wiggle,
        low: Math.min(open, close) - wiggle,
        close,
      });
    });
  }
  return out;
}

/** Groups bars into longer ones on the `step` grid (open first, close last, extremes). */
function toBars(bars: readonly Bar[], step: number): Bar[] {
  const out: Bar[] = [];
  for (const b of bars) {
    const t = Math.floor(b.t / step) * step;
    const last = out.at(-1);
    if (last && last.t === t) {
      last.high = Math.max(last.high, b.high);
      last.low = Math.min(last.low, b.low);
      last.close = b.close;
    } else out.push({ ...b, t });
  }
  return out;
}

function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Illustrative open, high and low for days that only have a close (the example portfolio and
 * the web preview): the day opens at the previous close and its range reaches a seeded
 * 0.2–1.6 % past the body on each side. Real holdings always take these from the source.
 */
export function illustrativeDays(
  key: string,
  days: readonly { date: string; close: number }[],
): DailyClose[] {
  return days.map((d, i) => {
    const open = i > 0 ? days[i - 1].close : d.close;
    const r = mulberry32(seedOf(`${key}|${d.date}`));
    const up = 0.002 + r() * 0.014;
    const down = 0.002 + r() * 0.014;
    return {
      date: d.date,
      close: d.close,
      open,
      high: Math.max(open, d.close) * (1 + up),
      low: Math.min(open, d.close) * (1 - down),
    };
  });
}
