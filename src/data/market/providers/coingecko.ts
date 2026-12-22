import { parseJson } from '../http';
import { trDay } from '../time';
import {
  EMPTY_HISTORY,
  MarketError,
  type Bar,
  type DailyClose,
  type Http,
  type MarketSource,
  type SourceQuote,
} from '../types';

/**
 * CoinGecko public API (no key; about 5–15 requests a minute). The fallback for crypto, and
 * the only source for coins that Binance does not list: prices in USD, "previous close"
 * derived from the 24-hour change, up to a year of daily history, hourly prices for the last
 * 90 days and real 4-hour candles for the last 30 on the free tier.
 */
const BASE = 'https://api.coingecko.com/api/v3';
const DAY = 86_400_000;

interface SimplePrice {
  usd?: number;
  usd_24h_change?: number;
  last_updated_at?: number;
}

export function parseSimplePrice(text: string): Map<string, SourceQuote> {
  const data = parseJson<Record<string, SimplePrice>>(text, 'CoinGecko');
  const out = new Map<string, SourceQuote>();
  for (const [id, v] of Object.entries(data)) {
    if (!v || !(Number(v.usd) > 0)) continue;
    const change = v.usd_24h_change;
    out.set(id, {
      price: Number(v.usd),
      prevClose: typeof change === 'number' ? Number(v.usd) / (1 + change / 100) : null,
      time: (v.last_updated_at ?? 0) * 1000,
      delayMinutes: 0,
    });
  }
  return out;
}

/**
 * Daily points sit at 00:00 UTC, three hours after an Istanbul day ends: the nearest price to
 * that day's close, so it is filed under the Istanbul day before. The last point is "now".
 */
export function parseMarketChart(text: string): { date: string; close: number }[] {
  const data = parseJson<{ prices?: [number, number][] }>(text, 'CoinGecko');
  if (!Array.isArray(data.prices)) throw new MarketError('format', 'CoinGecko: fiyat yok');
  const byDay = new Map<string, number>();
  for (const [ms, price] of data.prices) {
    if (!(price > 0)) continue;
    byDay.set(ms % DAY === 0 ? trDay(ms - 3 * 3_600_000 - 1) : trDay(ms), price);
  }
  return [...byDay.entries()].map(([date, close]) => ({ date, close }));
}

/** `market_chart` prices (epoch ms, price), ascending, positive only. */
function chartPrices(text: string): [number, number][] {
  const data = parseJson<{ prices?: [number, number][] }>(text, 'CoinGecko');
  if (!Array.isArray(data.prices)) throw new MarketError('format', 'CoinGecko: fiyat yok');
  return data.prices.filter(([, p]) => p > 0).sort((a, b) => a[0] - b[0]);
}

/**
 * Bars from a price every `step` ms (hourly, or every five minutes): each runs from one price
 * to the next. Prices alone carry no range, so the high and low are the two ends (no wick);
 * the last bar ends at the latest price.
 */
export function parsePriceBars(text: string, step: number): Bar[] {
  const prices = chartPrices(text);
  const out: Bar[] = [];
  for (let k = 1; k < prices.length; k++) {
    const open = prices[k - 1][1];
    const close = prices[k][1];
    const t = Math.floor(prices[k - 1][0] / step) * step;
    const cur = out[out.length - 1];
    if (cur && cur.t === t) {
      cur.close = close;
      cur.high = Math.max(cur.high, close);
      cur.low = Math.min(cur.low, close);
    } else out.push({ t, open, close, high: Math.max(open, close), low: Math.min(open, close) });
  }
  return out;
}

const FOUR_HOURS = 4 * 3_600_000;

/** `/ohlc` rows: [close time, open, high, low, close]; returned by their open time. */
export function parseOhlc(text: string, length = FOUR_HOURS): Bar[] {
  const rows = parseJson<[number, number, number, number, number][]>(text, 'CoinGecko');
  if (!Array.isArray(rows)) throw new MarketError('format', 'CoinGecko: beklenmeyen yanıt');
  return rows
    .filter((r) => Array.isArray(r) && r.length >= 5 && r[4] > 0 && r[2] >= r[3])
    .map(([end, open, high, low, close]) => ({ t: end - length, open, high, low, close }))
    .sort((a, b) => a.t - b.t);
}

/**
 * Each Istanbul day's open, high and low from its hourly prices (the open is the last price
 * before the day). Hourly prices miss what happens between them, so the range can be a little
 * narrower than the true one; it is kept only for days with most of their hours.
 */
export function dayRangesFromHourly(
  text: string,
): Map<string, { open: number; high: number; low: number }> {
  const prices = chartPrices(text);
  const out = new Map<string, { open: number; high: number; low: number; n: number }>();
  let prev: number | null = null;
  for (const [ms, p] of prices) {
    const day = trDay(ms);
    const cur = out.get(day);
    if (cur) {
      cur.high = Math.max(cur.high, p);
      cur.low = Math.min(cur.low, p);
      cur.n++;
    } else {
      const open = prev ?? p;
      out.set(day, { open, high: Math.max(open, p), low: Math.min(open, p), n: 1 });
    }
    prev = p;
  }
  const today = trDay(Date.now());
  const kept = new Map<string, { open: number; high: number; low: number }>();
  for (const [day, r] of out)
    if (r.n >= 18 || day === today) kept.set(day, { open: r.open, high: r.high, low: r.low });
  return kept;
}

/** A daily close with the range its hourly prices give (widened to take the close in). */
export function withDayRange(
  c: DailyClose,
  r: { open: number; high: number; low: number } | undefined,
): DailyClose {
  if (!r) return c;
  return {
    ...c,
    open: r.open,
    high: Math.max(r.high, r.open, c.close),
    low: Math.min(r.low, r.open, c.close),
  };
}

export interface CoinSearchHit {
  id: string;
  symbol: string;
  name: string;
  /** Market-cap rank; null for unranked coins. */
  rank: number | null;
}

/** Reads `/api/v3/search` (coins only, in CoinGecko's order). */
export function parseCoinSearch(text: string): CoinSearchHit[] {
  const data = parseJson<{
    coins?: { id?: string; symbol?: string; name?: string; market_cap_rank?: number | null }[];
  }>(text, 'CoinGecko');
  if (!Array.isArray(data.coins)) throw new MarketError('format', 'CoinGecko: beklenmeyen yanıt');
  return data.coins.flatMap((c) =>
    c.id && c.symbol && c.name
      ? [
          {
            id: c.id,
            symbol: c.symbol.toUpperCase(),
            name: c.name,
            rank: typeof c.market_cap_rank === 'number' ? c.market_cap_rank : null,
          },
        ]
      : [],
  );
}

export async function coingeckoSearch(query: string, http: Http): Promise<CoinSearchHit[]> {
  return parseCoinSearch(await http(`${BASE}/search?query=${encodeURIComponent(query)}`));
}

export const coingecko: MarketSource = {
  id: 'coingecko',
  // The free tier gives daily prices for the last 365 days only.
  earliest: () => trDay(new Date(Date.now() - 364 * DAY)),

  async quotes(refs, http) {
    if (refs.length === 0) return new Map();
    const ids = refs.map(encodeURIComponent).join(',');
    return parseSimplePrice(
      await http(
        `${BASE}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true&include_last_updated_at=true`,
      ),
    );
  },

  async history(ref, from, to, http) {
    const coin = encodeURIComponent(ref);
    const days = Math.min(365, Math.max(1, Math.ceil((Date.now() - Date.parse(from)) / DAY) + 1));
    const closes = parseMarketChart(
      await http(`${BASE}/coins/${coin}/market_chart?vs_currency=usd&days=${days}&interval=daily`),
    ).filter((c) => c.date >= from && c.date <= to);
    // The last 90 days also get their range, from hourly prices (one more request; without
    // it the closes stand alone).
    if (closes.length && closes[closes.length - 1].date >= trDay(Date.now() - 90 * DAY)) {
      const ranges = await http(`${BASE}/coins/${coin}/market_chart?vs_currency=usd&days=90`)
        .then(dayRangesFromHourly)
        .catch(() => null);
      if (ranges)
        return { ...EMPTY_HISTORY, closes: closes.map((c) => withDayRange(c, ranges.get(c.date))) };
    }
    return { ...EMPTY_HISTORY, closes };
  },

  async bars(ref, span, from, http) {
    const coin = encodeURIComponent(ref);
    // An hour's leeway: a caller's "30 days ago" is a little more than 30 days by now (the
    // extra day below covers the rest).
    const back = Math.ceil((Date.now() - from - 3_600_000) / DAY);
    // One day gives five-minute prices, 2 to 90 days hourly ones.
    const days = span === 'day' ? 1 : Math.min(90, Math.max(2, back + 1));
    const step = span === 'day' ? 5 * 60_000 : 3_600_000;
    const text = await http(`${BASE}/coins/${coin}/market_chart?vs_currency=usd&days=${days}`);
    return parsePriceBars(text, step).filter((b) => b.t >= from - step);
  },

  async candles4h(ref, from, http) {
    // The free tier gives 4-hour candles for up to 30 days (longer asks give 4-day ones).
    // An hour's leeway: a caller's "30 days ago" is a little more than 30 days by now.
    const days = [7, 14, 30].find((d) => d * DAY >= Date.now() - from - 3_600_000);
    if (!days) return [];
    const text = await http(
      `${BASE}/coins/${encodeURIComponent(ref)}/ohlc?vs_currency=usd&days=${days}`,
    );
    return parseOhlc(text).filter((b) => b.t >= from - FOUR_HOURS);
  },
};
