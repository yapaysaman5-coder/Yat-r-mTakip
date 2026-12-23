import { addDays, trDay, trDayEnd, trDayStart } from '@/domain';

import {
  dayRange,
  EMPTY_HISTORY,
  MarketError,
  type Bar,
  type DailyClose,
  type Http,
  type MarketSource,
  type SourceId,
  type SourceQuote,
} from '../types';

/**
 * What the crypto exchanges that list the smaller coins (KuCoin, Gate, MEXC) share
 * (docs/03-TEKNIK-MIMARI.md §6.9): each gives candles of a few lengths and a 24-hour ticker,
 * without a key. One adapter describes how to ask; this turns it into a price source.
 *
 * - Days: the exchanges cut daily candles at 00:00 UTC (03:00 in Istanbul). The last
 *   `HOURLY_DAYS` days are built from hourly candles on Istanbul days instead, so recent days,
 *   the ones a refresh rewrites, match the Binance coins'. Older days keep the UTC cut.
 * - The previous close is the price 24 hours ago (the exchanges give no Istanbul-day open).
 */
export type Interval = '5m' | '1h' | '4h' | '1d';

export const INTERVAL_MS: Record<Interval, number> = {
  '5m': 5 * 60_000,
  '1h': 3_600_000,
  '4h': 4 * 3_600_000,
  '1d': 86_400_000,
};

/** A candle with its traded amount (in the coin), to tell a live pair from a frozen one. */
export interface Candle extends Bar {
  volume: number;
}

export interface ExchangeApi {
  id: SourceId;
  /** Most candles one request may cover. */
  maxCandles: number;
  /**
   * Candles whose open time is in [start, end] (epoch ms; `start` a whole interval step),
   * ascending by open time.
   */
  candles(
    ref: string,
    interval: Interval,
    start: number,
    end: number,
    http: Http,
  ): Promise<Candle[]>;
  /** The pair's latest price and the price 24 hours before; null when it does not trade. */
  ticker(ref: string, http: Http): Promise<SourceQuote | null>;
}

/** Days filled from hourly candles (960 hours: one request, two on MEXC). */
export const HOURLY_DAYS = 40;
/** Requests one call may make while paging (a long history at 1 000 days a request). */
const MAX_PAGES = 20;

/** Candles over [start, end], in as many requests as the exchange's limit needs. */
export async function candleRange(
  api: ExchangeApi,
  ref: string,
  interval: Interval,
  start: number,
  end: number,
  http: Http,
): Promise<Candle[]> {
  const step = INTERVAL_MS[interval];
  const byTime = new Map<number, Candle>();
  let s = Math.floor(start / step) * step;
  const last = Math.floor(end / step) * step;
  for (let page = 0; s <= last && page < MAX_PAGES; page++) {
    const e = Math.min(last, s + (api.maxCandles - 1) * step);
    // Up to just before the next candle: KuCoin and MEXC stop before the end they are given,
    // Gate at it.
    for (const b of await api.candles(ref, interval, s, e + step - 1, http)) {
      if (b.t >= s && b.t <= e && b.close > 0) byTime.set(b.t, b);
    }
    s = e + step;
  }
  const list = [...byTime.values()].sort((a, b) => a.t - b.t);
  // Not one trade in the whole range: the exchange only repeats a stale price (a pair nobody
  // trades). That is no answer, so the source behind it is asked instead.
  return list.some((c) => c.volume > 0) ? list : [];
}

const bar = ({ t, open, high, low, close }: Candle): Bar => ({ t, open, high, low, close });

/** Hourly candles gathered into Istanbul days: first open, highest high, lowest low, last close. */
export function istanbulDays(hourly: readonly Bar[]): DailyClose[] {
  const days = new Map<string, Bar>();
  for (const b of hourly) {
    const d = trDay(b.t);
    const cur = days.get(d);
    if (!cur) days.set(d, { ...b });
    else {
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
    }
  }
  return [...days.entries()].map(([date, b]) => ({
    date,
    close: b.close,
    ...dayRange(b.close, b.open, b.high, b.low),
  }));
}

/** A UTC daily candle as a day: filed under its own calendar date. */
function utcDay(b: Bar): DailyClose {
  return {
    date: new Date(b.t).toISOString().slice(0, 10),
    close: b.close,
    ...dayRange(b.close, b.open, b.high, b.low),
  };
}

export function exchangeSource(api: ExchangeApi): MarketSource {
  return {
    id: api.id,

    async quotes(refs, http) {
      const out = new Map<string, SourceQuote>();
      // One request a pair; a pair that fails is left out, the rest are kept.
      const results = await Promise.allSettled(refs.map((r) => api.ticker(r, http)));
      let lastError: unknown = null;
      results.forEach((r, i) => {
        if (r.status === 'fulfilled') {
          if (r.value) out.set(refs[i], r.value);
        } else lastError = r.reason;
      });
      if (out.size === 0 && lastError) throw lastError;
      return out;
    },

    async history(ref, from, to, http) {
      const now = Date.now();
      const today = trDay(now);
      const end = to < today ? to : today;
      if (end < from) return EMPTY_HISTORY;
      const hoursFrom =
        addDays(today, -(HOURLY_DAYS - 1)) > from ? addDays(today, -(HOURLY_DAYS - 1)) : from;
      const closes: DailyClose[] = [];
      if (from < hoursFrom) {
        // Older days: the exchange's own daily candles, up to the day before the hourly part.
        const daily = await candleRange(
          api,
          ref,
          '1d',
          Date.parse(`${from}T00:00:00Z`),
          Date.parse(`${addDays(hoursFrom, -1)}T00:00:00Z`),
          http,
        );
        closes.push(...daily.map(utcDay).filter((d) => d.date >= from && d.date < hoursFrom));
      }
      if (hoursFrom <= end) {
        const hourly = await candleRange(
          api,
          ref,
          '1h',
          trDayStart(hoursFrom),
          Math.min(now, trDayEnd(end)),
          http,
        );
        closes.push(...istanbulDays(hourly).filter((d) => d.date >= hoursFrom && d.date <= end));
      }
      return { ...EMPTY_HISTORY, closes };
    },

    async bars(ref, span, from, http) {
      const interval: Interval = span === 'day' ? '5m' : span === 'four' ? '4h' : '1h';
      return (await candleRange(api, ref, interval, from, Date.now(), http)).map(bar);
    },
  };
}

/**
 * A request about one pair. Gate and MEXC answer an unknown pair with HTTP 400: that is "not
 * listed here" (the next source is asked), not a failing exchange to rest.
 */
export async function askPair(http: Http, url: string, what: string): Promise<string> {
  try {
    return await http(url);
  } catch (e) {
    if (e instanceof MarketError && e.status === 400) {
      throw new MarketError('not_found', `${what}: parite yok`, 400);
    }
    throw e;
  }
}

/** A number from an exchange's string field; NaN when missing. */
export const num = (v: unknown): number =>
  v === null || v === undefined || v === '' ? NaN : Number(v);

/** A 24-hour ticker as a quote: `prev` is the price 24 hours ago. */
export function tickerQuote(last: number, prev: number, time: number): SourceQuote | null {
  if (!(last > 0)) return null;
  return {
    price: last,
    prevClose: prev > 0 ? prev : null,
    time,
    delayMinutes: 0,
  };
}
