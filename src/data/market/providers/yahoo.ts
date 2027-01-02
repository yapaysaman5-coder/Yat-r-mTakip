import { parseJson } from '../http';
import { trDay, unixStart } from '../time';
import {
  dayRange,
  MarketError,
  type Bar,
  type DailyClose,
  type Http,
  type MarketSource,
  type SourceHistory,
  type SourceQuote,
  type SourceQuotes,
} from '../types';

/**
 * Yahoo Finance chart endpoint (no key; unofficial). Primary source for BIST (".IS", 15
 * minutes delayed), US stocks and indices, currencies ("USDTRY=X") and futures ("GC=F").
 *
 * Yahoo's daily closes are adjusted for splits. They are turned back into the prices that
 * were actually traded, so every source stores the same kind of close and the person's own
 * SPLIT records keep the books right; the splits themselves are returned separately.

 */
const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const CONCURRENCY = 4;

interface ChartResult {
  meta: {
    symbol?: string;
    currency?: string;
    regularMarketPrice?: number;
    regularMarketTime?: number;
    previousClose?: number;
    chartPreviousClose?: number;
  };
  timestamp?: number[];
  indicators?: {
    quote?: {
      open?: (number | null)[];
      high?: (number | null)[];
      low?: (number | null)[];
      close?: (number | null)[];
    }[];
  };
  events?: {
    splits?: Record<string, { date: number; numerator: number; denominator: number }>;
    dividends?: Record<string, { date: number; amount: number }>;
  };
}

interface ChartResponse {
  chart?: { result?: ChartResult[] | null; error?: { code?: string; description?: string } | null };
}

function result(text: string): ChartResult {
  const data = parseJson<ChartResponse>(text, 'Yahoo');
  const r = data.chart?.result?.[0];
  if (!r) {
    const err = data.chart?.error;
    throw new MarketError(
      err?.code === 'Not Found' ? 'not_found' : 'format',
      `Yahoo: ${err?.description ?? 'veri yok'}`,
    );
  }
  return r;
}

const delayFor = (symbol: string) => (symbol.endsWith('.IS') ? 15 : 0);

export function parseChartQuote(text: string, symbol: string): SourceQuote {
  const { meta } = result(text);
  const price = Number(meta.regularMarketPrice);
  if (!(price > 0)) throw new MarketError('format', `Yahoo: ${symbol} fiyatı yok`);
  const prev = meta.previousClose ?? meta.chartPreviousClose;
  return {
    price,
    prevClose: prev && prev > 0 ? prev : null,
    time: (meta.regularMarketTime ?? 0) * 1000,
    delayMinutes: delayFor(symbol),
  };
}

export function parseChartHistory(text: string): SourceHistory {
  const r = result(text);
  const times = r.timestamp ?? [];
  const q = r.indicators?.quote?.[0];
  const closes = q?.close ?? [];
  const splits = Object.values(r.events?.splits ?? {})
    .filter((s) => s.numerator > 0 && s.denominator > 0)
    .map((s) => ({ time: s.date * 1000, ratio: s.numerator / s.denominator }))
    .sort((a, b) => a.time - b.time);

  // Undo the split adjustment: a price before a split is multiplied by the splits after it.
  const out = new Map<string, DailyClose>();
  times.forEach((t, i) => {
    const c = closes[i];
    if (c === null || c === undefined || !(c > 0)) return;
    const ms = t * 1000;
    const factor = splits.filter((s) => s.time > ms).reduce((f, s) => f * s.ratio, 1);
    const at = (v: (number | null)[] | undefined) => {
      const x = v?.[i];
      return typeof x === 'number' ? x * factor : null;
    };
    const date = trDay(ms);
    const close = c * factor;
    out.set(date, { date, close, ...dayRange(close, at(q?.open), at(q?.high), at(q?.low)) });
  });
  return {
    closes: [...out.values()],
    splits: splits.map((s) => ({ date: trDay(s.time), ratio: String(s.ratio) })),
    // Per share as paid then: Yahoo gives the amounts split-adjusted, like the closes.
    dividends: Object.values(r.events?.dividends ?? {})
      .filter((d) => d.amount > 0)
      .map((d) => {
        const ms = d.date * 1000;
        const factor = splits.filter((s) => s.time > ms).reduce((f, s) => f * s.ratio, 1);
        return { date: trDay(ms), amount: d.amount * factor };
      }),
  };
}

/**
 * Intraday bars (`interval=5m` / `60m`). Yahoo leaves gaps as nulls (no trade in that bar);
 * those are skipped. Only bars from `from` on are kept (a closed market answers with its
 * last session).
 */
export function parseChartBars(text: string, from: number): Bar[] {
  const r = result(text);
  const times = r.timestamp ?? [];
  const q = r.indicators?.quote?.[0] ?? {};
  const out: Bar[] = [];
  times.forEach((t, i) => {
    const close = q.close?.[i];
    if (close === null || close === undefined || !(close > 0)) return;
    const ms = t * 1000;
    if (ms < from) return;
    const pick = (v: number | null | undefined) =>
      v !== null && v !== undefined && v > 0 ? v : close;
    out.push({
      t: ms,
      open: pick(q.open?.[i]),
      high: pick(q.high?.[i]),
      low: pick(q.low?.[i]),
      close,
    });
  });
  return out;
}

async function get(http: Http, path: string) {
  let last: unknown;
  for (const host of HOSTS) {
    try {
      return await http(`${host}${path}`);
    } catch (e) {
      last = e;
      if (e instanceof MarketError && e.kind === 'not_found') throw e;
    }
  }
  throw last;
}

export const yahoo: MarketSource = {
  id: 'yahoo',

  async quotes(refs, http) {
    const out: SourceQuotes = new Map<string, SourceQuote>();
    const queue = [...refs];
    const errors: unknown[] = [];
    const worker = async () => {
      for (let ref = queue.shift(); ref !== undefined; ref = queue.shift()) {
        try {
          const text = await get(
            http,
            `/v8/finance/chart/${encodeURIComponent(ref)}?range=1d&interval=1d`,
          );
          out.set(ref, parseChartQuote(text, ref));
        } catch (e) {
          errors.push(e);
          if (e instanceof MarketError && e.status === 429) {
            out.throttled = e;
            queue.length = 0;
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, refs.length) }, worker));
    // Nothing at all came back: report why (offline, blocked…) so the next source is tried.
    if (out.size === 0 && errors.length) throw errors[0];
    return out;
  },

  async history(ref, from, to, http) {
    const p1 = unixStart(from);
    // Asked up to now even for an older range: Yahoo's prices are adjusted for every split
    // since, and only the splits inside the answer can be undone.
    const p2 = Math.max(unixStart(to), Math.floor(Date.now() / 1000)) + 86_400;
    const text = await get(
      http,
      `/v8/finance/chart/${encodeURIComponent(ref)}?period1=${p1}&period2=${p2}&interval=1d&events=div%2Csplits&includePrePost=false`,
    );
    const h = parseChartHistory(text);
    return { ...h, closes: h.closes.filter((c) => c.date >= from && c.date <= to) };
  },

  async bars(ref, span, from, http) {
    const path = `/v8/finance/chart/${encodeURIComponent(ref)}`;
    const ask = async (query: string) =>
      parseChartBars(await get(http, `${path}?${query}&includePrePost=false`), from);
    if (span === 'day') return ask('range=2d&interval=5m');
    // Hourly bars: the shortest range that reaches `from` (a week for the home chart, a month
    // or three for an asset's hourly candles, and up to two years for its whole history).
    const days = (Date.now() - from) / 86_400_000;
    if (days <= 92) {
      const range = days <= 7 ? '7d' : days <= 31 ? '1mo' : '3mo';
      return ask(`range=${range}&interval=60m`);
    }
    // Hours are kept for the last 730 days only.
    const p1 = Math.floor(Math.max(from, Date.now() - 729 * 86_400_000) / 1000);
    const p2 = Math.floor(Date.now() / 1000);
    try {
      return await ask(`period1=${p1}&period2=${p2}&interval=60m`);
    } catch {
      return ask('range=3mo&interval=60m');
    }
  },
};
