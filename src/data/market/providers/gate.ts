import { parseJson } from '../http';
import { MarketError, type SourceQuote } from '../types';
import {
  askPair,
  exchangeSource,
  num,
  tickerQuote,
  type Candle,
  type ExchangeApi,
} from './exchange';

/**
 * Gate public market data (no key). Pairs are written `LOFI_USDT`. Candles come oldest first,
 * as [open time (s), quote volume, close, high, low, open, base volume, finished], at most
 * 1 000 a request (a wider range is refused). An unknown pair answers HTTP 400.
 */
const BASE = 'https://api.gateio.ws/api/v4';

export function parseGateCandles(text: string): Candle[] {
  const rows = parseJson<string[][]>(text, 'Gate');
  if (!Array.isArray(rows)) throw new MarketError('format', 'Gate: beklenmeyen yanıt');
  return rows
    .map((r) => ({
      t: num(r[0]) * 1000,
      close: num(r[2]),
      high: num(r[3]),
      low: num(r[4]),
      open: num(r[5]),
      volume: num(r[6]),
    }))
    .filter((b) => b.close > 0 && b.high >= b.low)
    .sort((a, b) => a.t - b.t);
}

export function parseGateTicker(text: string, now = Date.now()): SourceQuote | null {
  const rows = parseJson<{ last?: string; change_percentage?: string }[]>(text, 'Gate');
  const r = Array.isArray(rows) ? rows[0] : undefined;
  if (!r) return null;
  const last = num(r.last);
  const pct = num(r.change_percentage);
  return tickerQuote(last, Number.isFinite(pct) ? last / (1 + pct / 100) : NaN, now);
}

export const gateApi: ExchangeApi = {
  id: 'gate',
  maxCandles: 1000,
  async candles(ref, interval, start, end, http) {
    const s = Math.floor(start / 1000);
    const e = Math.floor(end / 1000);
    return parseGateCandles(
      await askPair(
        http,
        `${BASE}/spot/candlesticks?currency_pair=${encodeURIComponent(ref)}&interval=${interval}&from=${s}&to=${e}`,
        `Gate ${ref}`,
      ),
    );
  },
  async ticker(ref, http) {
    return parseGateTicker(
      await askPair(
        http,
        `${BASE}/spot/tickers?currency_pair=${encodeURIComponent(ref)}`,
        `Gate ${ref}`,
      ),
    );
  },
};

export const gate = exchangeSource(gateApi);
