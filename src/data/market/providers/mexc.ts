import { parseJson } from '../http';
import { MarketError, type SourceQuote } from '../types';
import {
  askPair,
  exchangeSource,
  num,
  tickerQuote,
  type Candle,
  type ExchangeApi,
  type Interval,
} from './exchange';

/**
 * MEXC public market data (no key), in Binance's format: pairs `LOFIUSDT`, candles oldest
 * first as [open time (ms), open, high, low, close, volume, close time, quote volume], at most
 * 500 a request. An unknown pair answers HTTP 400. A pair nobody trades keeps giving flat
 * candles with no volume: such a range counts as no answer (see `candleRange`).
 */
const BASE = 'https://api.mexc.com/api/v3';
const INTERVAL: Record<Interval, string> = { '5m': '5m', '1h': '60m', '4h': '4h', '1d': '1d' };

export function parseMexcKlines(text: string): Candle[] {
  const rows = parseJson<(string | number)[][]>(text, 'MEXC');
  if (!Array.isArray(rows)) throw new MarketError('format', 'MEXC: beklenmeyen yanıt');
  return rows
    .map((r) => ({
      t: num(r[0]),
      open: num(r[1]),
      high: num(r[2]),
      low: num(r[3]),
      close: num(r[4]),
      volume: num(r[5]),
    }))
    .filter((b) => b.close > 0 && b.high >= b.low)
    .sort((a, b) => a.t - b.t);
}

export function parseMexcTicker(text: string, now = Date.now()): SourceQuote | null {
  const r = parseJson<{ lastPrice?: string; priceChange?: string; closeTime?: number }>(
    text,
    'MEXC',
  );
  const last = num(r.lastPrice);
  const change = num(r.priceChange);
  return tickerQuote(last, Number.isFinite(change) ? last - change : NaN, r.closeTime ?? now);
}

export const mexcApi: ExchangeApi = {
  id: 'mexc',
  // `limit` takes up to 1 000, but the answer stops at 500 candles.
  maxCandles: 500,
  async candles(ref, interval, start, end, http) {
    return parseMexcKlines(
      await askPair(
        http,
        `${BASE}/klines?symbol=${encodeURIComponent(ref)}&interval=${INTERVAL[interval]}&startTime=${start}&endTime=${end}&limit=1000`,
        `MEXC ${ref}`,
      ),
    );
  },
  async ticker(ref, http) {
    return parseMexcTicker(
      await askPair(http, `${BASE}/ticker/24hr?symbol=${encodeURIComponent(ref)}`, `MEXC ${ref}`),
    );
  },
};

export const mexc = exchangeSource(mexcApi);
