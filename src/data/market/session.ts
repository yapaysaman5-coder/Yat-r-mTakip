import type { CandlePeriod } from '@/chart/core/candles';
import type { Market } from '@/domain';
import { trDay } from '@/domain/order';

import type { Instrument } from './instruments';

/**
 * Trading sessions (docs/03-TEKNIK-MIMARI.md §7). Used to decide how often to ask for prices
 * and what to show ("Açık", "Kapalı"). A fresh trade from the source always wins over the
 * calendar, so a mistake here costs at most a slower refresh, never a wrong price.
 */
export type Venue = 'BIST' | 'NYSE' | 'FX' | 'CRYPTO' | 'TEFAS';

export interface SessionInfo {
  venue: Venue;
  open: boolean;
  /** Next opening (epoch ms) while closed. */
  opensAt?: number;
  /** Closing time (epoch ms) while open. */
  closesAt?: number;
}

/** Borsa İstanbul holidays (full days) and half days (closes 12:30), 2026–2027. */
const BIST_HOLIDAYS = new Set([
  '2026-01-01', '2026-03-20', '2026-04-23', '2026-05-01', '2026-05-19', '2026-05-27',
  '2026-05-28', '2026-05-29', '2026-07-15', '2026-10-29',
  '2027-01-01', '2027-03-09', '2027-03-10', '2027-03-11', '2027-04-23', '2027-05-19',
  '2027-05-17', '2027-05-18', '2027-07-15', '2027-08-30', '2027-10-29',
]); // prettier-ignore
const BIST_HALF_DAYS = new Set([
  '2026-03-19',
  '2026-05-26',
  '2026-10-28',
  '2027-03-08',
  '2027-10-28',
]);

/** NYSE / Nasdaq full-day holidays, 2026–2027. */
const NYSE_HOLIDAYS = new Set([
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19',
  '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18',
  '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
]); // prettier-ignore

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export function venueOf(inst: Pick<Instrument, 'id' | 'market'>): Venue {
  if (inst.market === 'BIST' || inst.id === 'INDEX:XU100' || inst.id === 'INDEX:XU030') {
    return 'BIST';
  }
  if (inst.market === 'US' || inst.market === 'INDEX') return 'NYSE';
  if (inst.market === 'CRYPTO') return 'CRYPTO';
  if (inst.market === 'FUND') return 'TEFAS';
  return 'FX'; // currencies and commodities
}

/** UTC offset of New York at a moment (EDT from the 2nd Sunday of March to the 1st of Nov). */
export function newYorkOffsetHours(t: number): number {
  const year = new Date(t).getUTCFullYear();
  const nthSunday = (month: number, n: number) => {
    const first = new Date(Date.UTC(year, month, 1)).getUTCDay();
    return 1 + ((7 - first) % 7) + (n - 1) * 7;
  };
  // Changes happen at 02:00 local: 07:00 UTC in March (EST), 06:00 UTC in November (EDT).
  const start = Date.UTC(year, 2, nthSunday(2, 2), 7);
  const end = Date.UTC(year, 10, nthSunday(10, 1), 6);
  return t >= start && t < end ? -4 : -5;
}

/** Local calendar day and minutes since local midnight for a fixed offset. */
function local(t: number, offsetHours: number) {
  const d = new Date(t + offsetHours * HOUR);
  return {
    day: d.toISOString().slice(0, 10),
    weekday: d.getUTCDay(),
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
    midnight: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - offsetHours * HOUR,
  };
}

function exchange(
  t: number,
  offset: (t: number) => number,
  hours: (day: string) => [open: number, close: number] | null,
): Omit<SessionInfo, 'venue'> {
  const now = local(t, offset(t));
  const today = now.weekday >= 1 && now.weekday <= 5 ? hours(now.day) : null;
  if (today && now.minutes >= today[0] && now.minutes < today[1]) {
    return { open: true, closesAt: now.midnight + today[1] * MIN };
  }
  // Find the next session start (within two weeks).
  for (let i = 0; i < 15; i++) {
    const probe = local(now.midnight + i * DAY + 12 * HOUR, offset(t));
    if (probe.weekday < 1 || probe.weekday > 5) continue;
    const h = hours(probe.day);
    if (!h) continue;
    const opensAt = probe.midnight + h[0] * MIN;
    if (opensAt > t) return { open: false, opensAt };
  }
  return { open: false };
}

/**
 * The trading day a price belongs to: New York's date on the US exchanges (their winter close
 * is already the next day in Türkiye), Türkiye's elsewhere.
 */
export function tradingDay(venue: Venue, t: number): string {
  return venue === 'NYSE' ? local(t, newYorkOffsetHours(t)).day : trDay(t);
}

/**
 * What the status dot may claim for these holdings: live only while one of their markets with
 * current prices is open; Borsa İstanbul (15 minutes late) and fund prices are delayed.
 */
export function feedStatus(
  instruments: readonly Pick<Instrument, 'id' | 'market'>[],
  t: number,
): 'live' | 'delayed' | 'closed' {
  const venues = instruments.map(venueOf);
  const open = venues.filter((v) => v !== 'TEFAS' && sessionAt(v, t).open);
  if (open.some((v) => v !== 'BIST')) return 'live';
  if (open.length) return 'delayed';
  return venues.length && venues.every((v) => v === 'TEFAS') ? 'delayed' : 'closed';
}

export function sessionAt(venue: Venue, t: number): SessionInfo {
  switch (venue) {
    case 'CRYPTO':
      return { venue, open: true };
    case 'FX': {
      // Around the clock from Sunday 22:00 to Friday 22:00 UTC.
      const d = new Date(t);
      const wd = d.getUTCDay();
      const h = d.getUTCHours();
      const open = !(wd === 6 || (wd === 5 && h >= 22) || (wd === 0 && h < 22));
      return { venue, open };
    }
    case 'TEFAS':
    case 'BIST':
      return {
        ...exchange(
          t,
          () => 3,
          (day) =>
            BIST_HOLIDAYS.has(day) ? null : BIST_HALF_DAYS.has(day) ? [600, 750] : [600, 1080],
        ),
        venue,
      };
    case 'NYSE':
      return {
        ...exchange(t, newYorkOffsetHours, (day) => (NYSE_HOLIDAYS.has(day) ? null : [570, 960])),
        venue,
      };
  }
}

/** Friday 22:00 UTC at or after `t`'s week: the currency week's close. */
function fxWeekClose(t: number): number {
  const d = new Date(t);
  const toFriday = (5 - d.getUTCDay() + 7) % 7;
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + toFriday, 22);
}

/** When the exchange closes on a day (yyyy-mm-dd); null when it does not trade that day. */
function closeOn(venue: 'BIST' | 'NYSE', day: string): number | null {
  // 11:00 in Istanbul and 11:00–12:00 in New York are inside every session.
  const probe = Date.parse(`${day}T${venue === 'BIST' ? '08' : '16'}:00:00Z`);
  const s = sessionAt(venue, probe);
  return s.open ? (s.closesAt ?? null) : null;
}

/**
 * When the candle forming at `t` closes (the price tag's countdown). Null when there is none:
 * the market is shut (or, for a week or a month, its last session is over), or the asset is a
 * fund with one price a day. Days are Istanbul days for coins and currencies (as the app
 * draws them) and sessions for the exchanges; four hours are UTC blocks, as exchanges cut
 * them; New York's hours start at half past.
 */
export function barClosesAt(venue: Venue, period: CandlePeriod, t: number): number | null {
  if (venue === 'TEFAS') return null;
  const ist = local(t, 3);
  const y = new Date(ist.midnight + 3 * HOUR).getUTCFullYear();
  const m = new Date(ist.midnight + 3 * HOUR).getUTCMonth();
  const nextMonth = Date.UTC(y, m + 1, 1) - 3 * HOUR;
  const tomorrow = ist.midnight + DAY;
  const next = (step: number, offset = 0) => (Math.floor((t - offset) / step) + 1) * step + offset;

  if (venue === 'CRYPTO') {
    if (period === 'hour') return next(HOUR);
    if (period === 'hour4') return next(4 * HOUR);
    if (period === 'day') return tomorrow;
    if (period === 'week') return ist.midnight + (7 - ((ist.weekday + 6) % 7)) * DAY;
    return nextMonth;
  }

  if (venue === 'FX') {
    if (period === 'month') {
      // The month's last weekday, ending at Istanbul midnight or the week's close.
      let end = nextMonth;
      while ([0, 6].includes(local(end - 12 * HOUR, 3).weekday)) end -= DAY;
      const close = Math.min(end, fxWeekClose(end - 12 * HOUR));
      return t < close ? close : null;
    }
    if (!sessionAt('FX', t).open) return null;
    const week = fxWeekClose(t);
    if (period === 'week') return week;
    const end = period === 'hour' ? next(HOUR) : period === 'hour4' ? next(4 * HOUR) : tomorrow;
    return Math.min(end, week);
  }

  const offset = venue === 'BIST' ? 3 : newYorkOffsetHours(t);
  if (period === 'week' || period === 'month') {
    const now = local(t, offset);
    const today = Date.parse(`${now.day}T00:00:00Z`);
    // From the period's last calendar day back to its last session.
    let last =
      period === 'week'
        ? today + (5 - ((now.weekday + 6) % 7) - 1) * DAY
        : Date.UTC(new Date(today).getUTCFullYear(), new Date(today).getUTCMonth() + 1, 0);
    for (let i = 0; i < 10; i++, last -= DAY) {
      const day = new Date(last);
      if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
      const close = closeOn(venue, day.toISOString().slice(0, 10));
      if (close !== null) return t < close ? close : null;
    }
    return null;
  }

  const s = sessionAt(venue, t);
  if (!s.open || s.closesAt === undefined) return null;
  if (period === 'day') return s.closesAt;
  const half = venue === 'NYSE' ? 30 * MIN : 0;
  return Math.min(s.closesAt, next(period === 'hour' ? HOUR : 4 * HOUR, half));
}

/** The time left: "12:05", "3:04:05", from a day on "5g 7sa". */
export function countdownText(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  if (total >= 86_400) return `${Math.floor(total / 86_400)}g ${Math.floor(total / 3600) % 24}sa`;
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(total / 3600);
  const rest = `${two(Math.floor(total / 60) % 60)}:${two(total % 60)}`;
  return h ? `${h}:${rest}` : rest;
}

/**
 * Refresh intervals (ms) while the app is in front: crypto 15 s, US 15 s (5 min closed),
 * currencies and gold 30 s (5 min closed), BIST 60 s (none while closed: the last close
 * stands until the next session).
 */
export function refreshInterval(venue: Venue, open: boolean): number | null {
  switch (venue) {
    case 'CRYPTO':
      return 15_000;
    case 'NYSE':
      return open ? 15_000 : 5 * MIN;
    case 'FX':
      return open ? 30_000 : 5 * MIN;
    case 'BIST':
      return open ? 60_000 : null;
    case 'TEFAS':
      // A fund's price is set once a day (published in the evening): hourly is plenty.
      return 60 * MIN;
  }
}

/** A failed request is tried again after this long at the latest. */
const FAILED_RETRY_MS = 5 * MIN;

/**
 * Which instruments to ask for now: those never fetched, and those whose interval has passed
 * for their market's current state. A closed BIST is still asked once after it closes, to
 * pick up the final (delayed) closing price.
 */
export function dueInstruments(
  instruments: readonly Instrument[],
  lastFetched: ReadonlyMap<string, number>,
  t: number,
  /** Instruments whose last request gave no price, with when it was made. */
  failed?: ReadonlyMap<string, number>,
): Instrument[] {
  return instruments.filter((inst) => {
    const last = lastFetched.get(inst.id);
    if (last === undefined) return true;
    const venue = venueOf(inst);
    const s = sessionAt(venue, t);
    const interval = refreshInterval(venue, s.open);
    const failedAt = failed?.get(inst.id);
    if (failedAt !== undefined) {
      return t - failedAt >= Math.min(interval ?? FAILED_RETRY_MS, FAILED_RETRY_MS);
    }
    if (interval !== null) return t - last >= interval;
    // Closed BIST: one more look 20 minutes after the close (15-minute delayed data).
    const closedSince = sessionAt(venue, last).open ? last : null;
    return closedSince !== null && t - last >= 20 * MIN;
  });
}

export const VENUE_LABEL: Record<Venue, string> = {
  BIST: 'Borsa İstanbul',
  NYSE: 'ABD borsaları',
  FX: 'Döviz ve emtia',
  CRYPTO: 'Kripto',
  TEFAS: 'TEFAS fonları',
};

export const marketOfVenue = (v: Venue): Market =>
  v === 'BIST'
    ? 'BIST'
    : v === 'NYSE'
      ? 'US'
      : v === 'CRYPTO'
        ? 'CRYPTO'
        : v === 'TEFAS'
          ? 'FUND'
          : 'FX';
