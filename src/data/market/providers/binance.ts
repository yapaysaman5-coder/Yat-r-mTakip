import { parseJson } from '../http';
import { trDay, trDayEnd, trDayStart } from '../time';
import {
  BAR_MS,
  dayRange,
  EMPTY_HISTORY,
  MarketError,
  type Bar,
  type DailyClose,
  type Http,
  type MarketSource,
  type SourceQuote,
} from '../types';

/**
 * Binance public market data (no key). `data-api.binance.vision` serves only market data and
 * answers everywhere; `api.binance.com` is refused in some regions (HTTP 451), so it is only
 * the fallback host. `timeZone=3` makes daily candles and "today" follow Istanbul midnight.
 */
const HOSTS = ['https://data-api.binance.vision', 'https://api.binance.com'];
const MAX_SYMBOLS = 100;

interface TradingDay {
  symbol: string;
  openPrice: string;
  lastPrice: string;
  closeTime: number;
}

type Kline = [number, string, string, string, string, ...unknown[]];

async function get(http: Http, path: string): Promise<string> {
  let last: unknown;
  for (const host of HOSTS) {
    try {
      return await http(`${host}${path}`);
    } catch (e) {
      last = e;
      // A refused region or a server error: try the other host. A bad symbol stays bad.
      if (e instanceof MarketError && e.kind === 'http' && e.status === 400) throw e;
    }
  }
  throw last;
}

export function parseTradingDay(text: string, now: number): Map<string, SourceQuote> {
  const rows = parseJson<TradingDay[] | TradingDay>(text, 'Binance');
  const list = Array.isArray(rows) ? rows : [rows];
  const out = new Map<string, SourceQuote>();
  for (const r of list) {
    const price = Number(r.lastPrice);
    const open = Number(r.openPrice);
    if (!r.symbol || !(price > 0)) continue;
    out.set(r.symbol, {
      price,
      prevClose: open > 0 ? open : null,
      time: Math.min(now, r.closeTime ?? now),
      delayMinutes: 0,
    });
  }
  return out;
}

export function parseKlines(text: string): DailyClose[] {
  const rows = parseJson<Kline[]>(text, 'Binance');
  if (!Array.isArray(rows)) throw new MarketError('format', 'Binance: beklenmeyen yanıt');
  return rows.map((k) => {
    const close = Number(k[4]);
    return {
      date: trDay(k[0]),
      close,
      ...dayRange(close, Number(k[1]), Number(k[2]), Number(k[3])),
    };
  });
}

/** Intraday candles as bars (open time, OHLC). */
export function parseKlineBars(text: string): Bar[] {
  const rows = parseJson<Kline[]>(text, 'Binance');
  if (!Array.isArray(rows)) throw new MarketError('format', 'Binance: beklenmeyen yanıt');
  return rows
    .map((k) => ({
      t: k[0],
      open: Number(k[1]),
      high: Number(k[2]),
      low: Number(k[3]),
      close: Number(k[4]),
    }))
    .filter((b) => b.close > 0);
}

/** Reads `/api/v3/ticker/price` (one symbol). */
export function parseTickerPrice(text: string): number | null {
  const r = parseJson<{ symbol?: string; price?: string }>(text, 'Binance');
  const price = Number(r.price);
  return price > 0 && Number.isFinite(price) ? price : null;
}

/** The pair's last price, or null when Binance does not list it ("Invalid symbol"). */
export async function binancePairPrice(pair: string, http: Http): Promise<number | null> {
  try {
    return parseTickerPrice(
      await get(http, `/api/v3/ticker/price?symbol=${encodeURIComponent(pair)}`),
    );
  } catch (e) {
    if (e instanceof MarketError && e.kind === 'http' && e.status === 400) return null;
    throw e;
  }
}

/** Requests one intraday call may page through (a year of hours is nine). */
const MAX_BAR_PAGES = 40;

export const binance: MarketSource = {
  id: 'binance',

  async quotes(refs, http) {
    const out = new Map<string, SourceQuote>();
    const query = async (symbols: readonly string[]) => {
      const list = encodeURIComponent(JSON.stringify(symbols));
      const text = await get(
        http,
        `/api/v3/ticker/tradingDay?symbols=${list}&timeZone=3&type=MINI`,
      );
      for (const [k, v] of parseTradingDay(text, Date.now())) out.set(k, v);
    };
    for (let i = 0; i < refs.length; i += MAX_SYMBOLS) {
      const chunk = refs.slice(i, i + MAX_SYMBOLS);
      try {
        await query(chunk);
      } catch (e) {
        // One unknown symbol fails the whole request: ask one by one to keep the rest.
        if (!(e instanceof MarketError && e.status === 400) || chunk.length === 1) throw e;
        for (const s of chunk) await query([s]).catch(() => undefined);
      }
    }
    return out;
  },

  async history(ref, from, to, http) {
    const closes: DailyClose[] = [];
    let start = trDayStart(from);
    const end = trDayEnd(to);
    while (start <= end) {
      const text = await get(
        http,
        `/api/v3/klines?symbol=${ref}&interval=1d&timeZone=3&startTime=${start}&endTime=${end}&limit=1000`,
      );
      const page = parseKlines(text);
      if (page.length === 0) break;
      closes.push(...page);
      if (page.length < 1000) break;
      start = trDayStart(page[page.length - 1].date) + 86_400_000;
    }
    return { ...EMPTY_HISTORY, closes };
  },

  async bars(ref, span, from, http) {
    const interval = span === 'day' ? '5m' : span === 'four' ? '4h' : '1h';
    const step = BAR_MS[span];
    const out: Bar[] = [];
    let start = from;
    // One request gives at most 1 000 candles (from `startTime` on): page until now.
    for (let page = 0; page < MAX_BAR_PAGES && start <= Date.now(); page++) {
      const limit = Math.max(1, Math.min(1000, Math.ceil((Date.now() - start) / step) + 2));
      const text = await get(
        http,
        `/api/v3/klines?symbol=${ref}&interval=${interval}&startTime=${start}&limit=${limit}`,
      );
      const list = parseKlineBars(text);
      out.push(...list.filter((b) => b.t >= start));
      if (list.length < 1000) break;
      start = list[list.length - 1].t + step;
    }
    return out;
  },
};
