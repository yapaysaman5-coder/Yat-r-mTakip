import {
  addDays,
  assetsHeldBetween,
  buildIntradaySeries,
  trDayEnd,
  trDayStart,
  type Currency,
  type IntradayPoint,
  type PricePath,
} from '@/domain';

import type { SqlDriver } from '../db/driver';
import { fxAssetId } from '../engine';
import { instrumentFor } from '../market/instruments';
import type { MarketRouter } from '../market/router';
import { venueOf } from '../market/session';
import { syntheticBars } from '../market/synthetic';
import { BAR_MS, type Bar, type IntradaySpan } from '../market/types';
import { loadCloses } from '../repo/prices';
import type { PortfolioData } from '../view/portfolioView';

/**
 * The portfolio inside today (5-minute steps) or the last week (hourly steps)
 * (docs/02-HESAPLAMA-MOTORU.md §18.8). Prices come from the sources' intraday bars; funds
 * (one price a day) and assets whose bars could not be read move only when their own price
 * changes. The example portfolio and the web preview use illustrative bars.
 */
export interface IntradaySeries {
  span: IntradaySpan;
  /** The day whose close the chart starts from (its first point). */
  baseDay: string;
  points: IntradayPoint[];
  /** Held assets whose intraday prices could not be read this time. */
  missing: string[];
  /** Fictional bars (example portfolio, web preview). */
  illustrative: boolean;
  /** When it was built (epoch ms). */
  at: number;
}

/**
 * Bars already fetched, per asset and span: a refresh of the screen (new quotes every few
 * seconds) recomputes the series without asking the sources again until the bars are a
 * minute (today) or five minutes (the week) old.
 */
export class BarCache {
  private entries = new Map<string, { at: number; from: number; bars: Bar[] }>();
  constructor(
    private readonly maxAge: Record<IntradaySpan, number> = { day: 60_000, week: 300_000 },
  ) {}

  get(id: string, span: IntradaySpan, from: number, now: number): Bar[] | undefined {
    const e = this.entries.get(`${id}|${span}`);
    if (!e || e.from > from || now - e.at > this.maxAge[span]) return undefined;
    return e.bars.filter((b) => b.t >= from);
  }

  set(id: string, span: IntradaySpan, from: number, now: number, bars: Bar[]) {
    this.entries.set(`${id}|${span}`, { at: now, from, bars });
  }

  clear() {
    this.entries.clear();
  }
}

/** A daily close is drawn at 18:00 Istanbul (BIST's close; funds are priced once a day). */
const closeTime = (day: string) => trDayStart(day) + 18 * 3_600_000;

export async function loadIntraday(
  db: SqlDriver,
  data: PortfolioData,
  span: IntradaySpan,
  {
    router,
    now = Date.now(),
    illustrative = false,
    cache,
  }: {
    router: MarketRouter;
    now?: number;
    /** Fictional bars for every asset (the web preview). */
    illustrative?: boolean;
    cache?: BarCache;
  },
): Promise<IntradaySeries> {
  const step = BAR_MS[span];
  const baseDay = addDays(data.today, span === 'day' ? -1 : -7);
  const t0 = trDayEnd(baseDay);
  const fictional = illustrative || data.portfolio.kind === 'demo';
  const method = data.engine.method;

  const held = assetsHeldBetween(data.txns, t0, now, method);
  const currencies = [...new Set(held.map((id) => data.assets.get(id)?.currency ?? 'TRY'))].filter(
    (c): c is Exclude<Currency, 'TRY'> => c !== 'TRY',
  );
  const fxIds = new Map(currencies.map((c) => [c, fxAssetId(data.portfolio.kind, c)]));

  // Daily closes from the base day on (and the last one before it).
  const closes = await loadCloses(db, [...held, ...fxIds.values()], addDays(baseDay, 1));
  const closeOnOrBefore = (id: string, day: string) => {
    let best: string | undefined;
    for (const d in closes[id] ?? {}) if (d <= day && (best === undefined || d > best)) best = d;
    return best === undefined ? undefined : closes[id][best];
  };

  const missing: string[] = [];
  const fetchBars = async (id: string, market: string): Promise<Bar[]> => {
    const venue = venueOf({ id, market: market as never });
    if (venue === 'TEFAS') return [];
    if (fictional) {
      const own = closes[id] ?? {};
      const price = currentPrice(id);
      if (price === undefined) return [];
      return syntheticBars({ key: id, venue, span, from: t0, now, closeOn: (d) => own[d], price });
    }
    const inst = instrumentFor(id);
    if (!inst) return [];
    const kept = cache?.get(id, span, t0, now);
    if (kept) return kept;
    try {
      const { bars } = await router.bars(inst, span, t0);
      cache?.set(id, span, t0, now, bars);
      return bars;
    } catch {
      missing.push(id);
      return [];
    }
  };

  const currentPrice = (id: string): number | undefined => {
    const q = data.quotes[id];
    if (q) return Number(q.price);
    for (const [cur, fxId] of fxIds) {
      if (fxId !== id) continue;
      const withRate = Object.entries(data.quotes).find(
        ([aid, x]) => data.assets.get(aid)?.currency === cur && x.fx !== undefined,
      );
      if (withRate) return Number(withRate[1].fx);
    }
    return closeOnOrBefore(id, data.today);
  };

  /** Bars → (end time, close), then today's price at `now`; a fund: its daily closes. */
  const pathOf = (id: string, bars: readonly Bar[], start: number): PricePath => {
    const path: [number, number][] = [];
    if (bars.length) {
      for (const b of bars) path.push([Math.min(now, b.t + step), b.close]);
    } else {
      for (const d of Object.keys(closes[id] ?? {}).sort()) {
        const t = closeTime(d);
        if (d > baseDay && t > t0 && t <= now) path.push([t, closes[id][d]]);
      }
    }
    const price = currentPrice(id);
    const info = data.quoteInfo?.[id];
    if (price !== undefined) {
      const last = path.length ? path[path.length - 1][1] : start;
      if (Math.abs(last - price) > 1e-12 * Math.max(1, price)) {
        // The latest price joins when the source set it (inside the window), else now.
        const t =
          info && info.time > (path.at(-1)?.[0] ?? t0) && info.time <= now ? info.time : now;
        path.push([t, price]);
      }
    }
    return { start, path };
  };

  const startPrice = (id: string): number | undefined => {
    if (span === 'day') {
      const q = data.quotes[id];
      if (q?.prevClose !== undefined) return Number(q.prevClose);
    }
    return closeOnOrBefore(id, baseDay);
  };

  const prices: Record<string, PricePath> = {};
  await Promise.all(
    held.map(async (id) => {
      const asset = data.assets.get(id);
      if (!asset) return;
      const bars = await fetchBars(id, asset.market);
      // Bought inside the window without an earlier close: the start does not matter (none
      // was held), the first bar or today's price does.
      const start = startPrice(id) ?? bars[0]?.open ?? currentPrice(id);
      if (start === undefined) return; // no price at all yet: its last trade price stands in
      prices[id] = pathOf(id, bars, start);
    }),
  );

  const fx: Partial<Record<Currency, PricePath>> = {};
  await Promise.all(
    [...fxIds].map(async ([cur, id]) => {
      const bars = await fetchBars(id, 'FX');
      const withRate = Object.entries(data.quotes).find(
        ([aid]) => data.assets.get(aid)?.currency === cur,
      )?.[1];
      const start =
        span === 'day' && withRate?.fxPrev !== undefined
          ? Number(withRate.fxPrev)
          : closeOnOrBefore(id, baseDay);
      if (start !== undefined) fx[cur] = pathOf(id, bars, start);
    }),
  );

  // Points: the start, the end of every bar (on the step's grid), the moments prices changed
  // without bars, and now.
  const grid = new Set<number>([t0, now]);
  for (const p of [...Object.values(prices), ...Object.values(fx)]) {
    for (const [t] of p.path) {
      if (t <= t0 || t > now) continue;
      grid.add(Math.min(now, Math.ceil(t / step) * step));
    }
  }
  // Records inside the window get a point of their own, so a deposit is not smeared.
  for (const t of data.txns) {
    const at = Date.parse(t.ts);
    if (at > t0 && at <= now) grid.add(Math.min(now, Math.ceil(at / step) * step));
  }
  const times = [...grid].sort((a, b) => a - b);

  return {
    span,
    baseDay,
    points: buildIntradaySeries(data.txns, data.assets, prices, fx, times, method),
    missing,
    illustrative: fictional,
    at: now,
  };
}
