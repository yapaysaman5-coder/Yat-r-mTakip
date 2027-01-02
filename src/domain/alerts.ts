import { trDay } from './order';

/**
 * Which alarms a set of prices sets off (pure; docs/01 §6.20, docs/02 §21).
 *
 * - A price alarm fires when the price is at or beyond its level on the side it was set for
 *   (`up`: at or above, `down`: at or below).
 * - A day's move fires when the change from the previous close reaches the threshold in the
 *   chosen direction. Only a price from today counts: a closed market's last move is not news.
 * - Every alarm fires at most once a trading day (a closed market's last price is the same
 *   day's); a one-time alarm is switched off when it fires.
 */
export interface AlarmRule {
  id: string;
  kind: 'price' | 'move' | 'portfolio';
  /** The asset (price, move) or portfolio (portfolio) it watches. */
  target: string;
  direction: 'up' | 'down' | 'both';
  /** A price, or a fraction (0.05 = %5) for a move. */
  value: number;
  repeat: boolean;
  enabled: boolean;
  firedDay: string | null;
}

export interface AlarmPrice {
  price: number;
  /** The previous session's close (for the day's move). */
  prevClose: number | null;
  /** When the price was set (epoch ms). */
  time: number;
  /** The trading day the price belongs to, and its market's day now (default: Türkiye's). */
  day?: string;
  today?: string;
}

export interface FiredAlarm {
  id: string;
  /** The price (price, move) or the day's change (move, portfolio). */
  price: number | null;
  change: number | null;
  /** A one-time alarm: switch it off. */
  off: boolean;
  /** The day it counts for (it does not fire again on it). */
  day: string;
}

/** The side a new price alarm watches: the level above the price is reached going up. */
export function sideOf(level: number, price: number | null): 'up' | 'down' {
  return price === null || level >= price ? 'up' : 'down';
}

/** A day's change as a fraction (null without a usable previous close). */
export function dayChange(p: AlarmPrice): number | null {
  return p.prevClose && p.prevClose > 0 ? p.price / p.prevClose - 1 : null;
}

function moveHits(change: number, direction: AlarmRule['direction'], threshold: number): boolean {
  if (direction === 'up') return change >= threshold;
  if (direction === 'down') return change <= -threshold;
  return Math.abs(change) >= threshold;
}

export function firedAlarms(
  rules: readonly AlarmRule[],
  prices: ReadonlyMap<string, AlarmPrice>,
  /** A portfolio's day change (fraction) by its id. */
  portfolioChange: ReadonlyMap<string, number>,
  now: number,
): FiredAlarm[] {
  const today = trDay(now);
  const out: FiredAlarm[] = [];
  for (const r of rules) {
    if (!r.enabled || !(r.value > 0)) continue;
    if (r.kind === 'portfolio') {
      if (r.firedDay === today) continue;
      const change = portfolioChange.get(r.target);
      if (change === undefined || !moveHits(change, r.direction, r.value)) continue;
      out.push({ id: r.id, price: null, change, off: !r.repeat, day: today });
      continue;
    }
    const p = prices.get(r.target);
    if (!p || !(p.price > 0)) continue;
    const priceDay = p.day ?? trDay(p.time);
    if (r.firedDay === priceDay) continue;
    if (r.kind === 'price') {
      const hit = r.direction === 'down' ? p.price <= r.value : p.price >= r.value;
      if (hit) {
        const change = dayChange(p);
        out.push({ id: r.id, price: p.price, change, off: !r.repeat, day: priceDay });
      }
      continue;
    }
    // A move: today's price only.
    if (priceDay !== (p.today ?? today)) continue;
    const change = dayChange(p);
    if (change === null || !moveHits(change, r.direction, r.value)) continue;
    out.push({ id: r.id, price: p.price, change, off: !r.repeat, day: priceDay });
  }
  return out;
}

/**
 * Whether the day's summary is due: past the chosen time (minutes after midnight, Türkiye) and
 * not yet sent today.
 */
export function summaryDue(atMinutes: number, lastDay: string | null, now: number): boolean {
  const today = trDay(now);
  if (lastDay === today) return false;
  // Türkiye is UTC+3 all year.
  const d = new Date(now + 3 * 3_600_000);
  // Weekdays only: on Saturday and Sunday the exchanges are shut.
  const weekday = d.getUTCDay() >= 1 && d.getUTCDay() <= 5;
  return weekday && d.getUTCHours() * 60 + d.getUTCMinutes() >= atMinutes;
}
