import { parseJson } from '../http';
import { MarketError, type SourceQuote } from '../types';
import {
  exchangeSource,
  num,
  tickerQuote,
  type Candle,
  type ExchangeApi,
  type Interval,
} from './exchange';

/**
 * KuCoin public market data (no key). Pairs are written `LOFI-USDT`. Candles come newest
 * first, as [open time (s), open, close, high, low, volume, turnover], up to 1 500 a request.
 * An unknown pair answers HTTP 200 with code "400100".
 */
const BASE = 'https://api.kucoin.com';
const TYPE: Record<Interval, string> = { '5m': '5min', '1h': '1hour', '4h': '4hour', '1d': '1day' };

interface Envelope<T> {
  code?: string;
  msg?: string;
  data?: T;
}

function unwrap<T>(text: string): T {
  const r = parseJson<Envelope<T>>(text, 'KuCoin');
  if (r.code !== '200000' || r.data === undefined || r.data === null) {
    throw new MarketError(
      r.code === '400100' ? 'not_found' : 'format',
      `KuCoin: ${r.msg ?? 'beklenmeyen yanıt'}`,
    );
  }
  return r.data;
}

export function parseKucoinCandles(text: string): Candle[] {
  const rows = unwrap<string[][]>(text);
  if (!Array.isArray(rows)) throw new MarketError('format', 'KuCoin: beklenmeyen yanıt');
  return rows
    .map((r) => ({
      t: num(r[0]) * 1000,
      open: num(r[1]),
      close: num(r[2]),
      high: num(r[3]),
      low: num(r[4]),
      volume: num(r[5]),
    }))
    .filter((b) => b.close > 0 && b.high >= b.low)
    .sort((a, b) => a.t - b.t);
}

export function parseKucoinStats(text: string): SourceQuote | null {
  const d = unwrap<{ time?: number; last?: string | null; changeRate?: string | null }>(text);
  const last = num(d.last);
  const rate = num(d.changeRate);
  return tickerQuote(last, Number.isFinite(rate) ? last / (1 + rate) : NaN, d.time ?? Date.now());
}

export const kucoinApi: ExchangeApi = {
  id: 'kucoin',
  maxCandles: 1500,
  async candles(ref, interval, start, end, http) {
    const s = Math.floor(start / 1000);
    const e = Math.floor(end / 1000);
    return parseKucoinCandles(
      await http(
        `${BASE}/api/v1/market/candles?type=${TYPE[interval]}&symbol=${encodeURIComponent(ref)}&startAt=${s}&endAt=${e}`,
      ),
    );
  },
  async ticker(ref, http) {
    return parseKucoinStats(
      await http(`${BASE}/api/v1/market/stats?symbol=${encodeURIComponent(ref)}`),
    );
  },
};

export const kucoin = exchangeSource(kucoinApi);
