import { trDay } from '@/domain';

import { instrumentFor } from '../market/instruments';
import type { MarketRouter } from '../market/router';
import { venueOf } from '../market/session';
import { syntheticBars } from '../market/synthetic';
import type { Bar } from '../market/types';

/**
 * One asset's hourly bars for the full-screen chart's 1 sa / 4 sa candles
 * (docs/02-HESAPLAMA-MOTORU.md §18.9), from the first source with intraday data (Binance for
 * crypto, Yahoo for shares and indices). The screen asks twice: the last 30 days (quick, to
 * draw at once), then the whole history (a year of hours, four years of 4-hour candles, or as
 * far as the source goes: Yahoo two years, CoinGecko 90 days). Funds have none. The example
 * portfolio and the web preview get illustrative bars that end at the asset's price.
 */
export const ASSET_BAR_DAYS = 30;
export type BarPeriod = 'hour' | 'hour4';
export const FULL_BAR_DAYS: Record<BarPeriod, number> = { hour: 365, hour4: 4 * 365 };
/** The made-up history is kept shorter: it is built from five-minute steps. */
const ILLUSTRATIVE_DAYS: Record<BarPeriod, number> = { hour: 90, hour4: 180 };
const DAY = 86_400_000;

export interface AssetBars {
  bars: Bar[];
  /**
   * Real 4-hour candles, where the hourly bars are only hourly prices (coins that only
   * CoinGecko lists); the 4 sa candles use these instead of grouping the hourly bars.
   */
  four?: Bar[];
  /** The hourly bars are prices without a range (no wicks). */
  pricesOnly?: boolean;
  illustrative: boolean;
  /** When they were read (epoch ms). */
  at: number;
}

/** Bars already read, per asset and depth, for five minutes (the screen asks on each visit). */
const CACHE = new Map<string, AssetBars>();
const MAX_AGE = 5 * 60_000;

export function clearAssetBars() {
  CACHE.clear();
}

/** The older bars, with the freshly read ones replacing everything from their first on. */
function merge(old: readonly Bar[], fresh: readonly Bar[], from: number): Bar[] {
  if (fresh.length === 0) return old.filter((b) => b.t >= from);
  return [...old.filter((b) => b.t >= from && b.t < fresh[0].t), ...fresh];
}

export async function loadAssetBars(
  id: string,
  {
    router,
    market,
    now = Date.now(),
    illustrative = false,
    closes,
    price,
    period = 'hour',
    full = false,
  }: {
    router: MarketRouter;
    /** The asset's market (BIST, US, CRYPTO…). */
    market: string;
    now?: number;
    illustrative?: boolean;
    /** The asset's daily closes (they shape the illustrative bars). */
    closes: ReadonlyMap<string, number>;
    /** The current price (the illustrative bars end at it). */
    price: number | null;
    /** The candles wanted: they decide how far back the whole history goes. */
    period?: BarPeriod;
    /** The whole history (false: the last 30 days only). */
    full?: boolean;
  },
): Promise<AssetBars> {
  const inst = instrumentFor(id);
  const venue = venueOf({ id, market: market as never });
  if (venue === 'TEFAS') return { bars: [], illustrative, at: now };
  const depth = !full ? ASSET_BAR_DAYS : illustrative ? ILLUSTRATIVE_DAYS[period] : null;
  const days = depth ?? FULL_BAR_DAYS[period];
  const from = now - days * DAY;
  if (illustrative) {
    const last = price ?? [...closes.values()].at(-1);
    if (last === undefined) return { bars: [], illustrative, at: now };
    const bars = syntheticBars({
      key: id,
      venue,
      span: 'week',
      from,
      now,
      closeOn: (d) => closes.get(d),
      price: last,
    });
    return { bars, illustrative, at: now };
  }
  const key = `${id}|${full ? period : 'recent'}`;
  const kept = CACHE.get(key);
  if (kept && now - kept.at < MAX_AGE) return kept;
  if (!inst) return { bars: [], illustrative, at: now };
  // A history already held is only topped up with the last days.
  const since = kept && full ? now - ASSET_BAR_DAYS * DAY : from;
  const span = full && period === 'hour4' ? 'four' : 'week';
  const res = await router.bars(inst, span, since);
  const keep = (list: Bar[]) => list.filter((b) => b.t >= since && trDay(b.t) <= trDay(now));
  let bars = keep(res.bars);
  let four = res.four?.length ? keep(res.four) : undefined;
  if (kept && full) {
    bars = merge(kept.bars, bars, from);
    four = four || kept.four ? merge(kept.four ?? [], four ?? [], from) : undefined;
  }
  // Price-only source: older hours as they are, the real 4-hour candles from where they begin.
  if (full && period === 'hour4' && four?.length && !kept) {
    const start = four[0].t;
    four = [...bars.filter((b) => b.t < start), ...four];
  }
  const out: AssetBars = { bars, illustrative, at: now };
  if (four?.length) {
    out.four = four;
    out.pricesOnly = true;
  }
  if (bars.length > 0) CACHE.set(key, out);
  return out;
}
