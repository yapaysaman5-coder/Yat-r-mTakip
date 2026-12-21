import { trDay } from '@/domain';

import { instrumentFor } from '../market/instruments';
import type { MarketRouter } from '../market/router';
import { venueOf } from '../market/session';
import { syntheticBars } from '../market/synthetic';
import type { Bar } from '../market/types';

/**
 * One asset's hourly bars for the full-screen chart's 1 sa / 4 sa candles
 * (docs/02-HESAPLAMA-MOTORU.md §18.9): the last 30 days from the first source with intraday
 * data (Binance for crypto, Yahoo for shares and indices). Funds have none. The example
 * portfolio and the web preview get illustrative bars that end at the asset's price.
 */
export const ASSET_BAR_DAYS = 30;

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

/** Bars already read, per asset, for five minutes (the screen asks again on each visit). */
const CACHE = new Map<string, AssetBars>();
const MAX_AGE = 5 * 60_000;

export function clearAssetBars() {
  CACHE.clear();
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
  },
): Promise<AssetBars> {
  const inst = instrumentFor(id);
  const venue = venueOf({ id, market: market as never });
  if (venue === 'TEFAS') return { bars: [], illustrative, at: now };
  const from = now - ASSET_BAR_DAYS * 86_400_000;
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
  const kept = CACHE.get(id);
  if (kept && now - kept.at < MAX_AGE) return kept;
  if (!inst) return { bars: [], illustrative, at: now };
  const { bars, four } = await router.bars(inst, 'week', from);
  const keep = (list: Bar[]) => list.filter((b) => b.t >= from && trDay(b.t) <= trDay(now));
  const out: AssetBars = { bars: keep(bars), illustrative, at: now };
  if (four?.length) {
    out.four = keep(four);
    out.pricesOnly = true;
  }
  CACHE.set(id, out);
  return out;
}
