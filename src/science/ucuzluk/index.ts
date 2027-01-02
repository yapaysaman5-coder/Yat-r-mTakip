/**
 * Ucuzluk for one asset of the app: which tested system applies (docs/arastirma/ucuzluk/
 * 05-tasarim.md), and the weekly levels of its history.
 *
 * Not investment advice and not a buy/sell signal: a level says how often, in the research's
 * exam, weeks that looked like this one turned out to sit near a two-year low.
 */
import type { Market } from '@/domain/types';
import { inDollars, measures, type Measures } from './features';
import { levelOf, type WeekAnswer } from './model';
import { decodePool, type Group, type Pool } from './pool';
import { CUTS, POOL_BIST, POOL_US, SCALE } from './pools';

export { CUTS };
export { LEVEL_NAMES } from './levels';

export type Support =
  { ok: true; group: Group; dollars: boolean; note?: string } | { ok: false; reason: string };

const BIST_INDICES = new Set(['INDEX:XU100', 'INDEX:XU030']);
const US_INDICES = new Set(['INDEX:SPX', 'INDEX:NDX', 'INDEX:RUT']);

export const US_NOTE = 'ABD sektör portföylerinde sınandı; tek tek hisselerde sınanmadı.';

/** US-listed funds that hold no shares: the share system says nothing about them. */
const US_NOT_SHARES = new Set(
  (
    'GLD IAU GLDM SGOL SLV SIVR PPLT PALL TLT IEF SHY SHV BIL SGOV BND AGG LQD HYG TIP ' +
    'IBIT FBTC GBTC BITB ARKB ETHA ETHE USO UNG DBC PDBC CPER'
  )
    .split(' ')
    .map((s) => `US:${s}`),
);

/** The tested system for an asset, or why there is none. */
export function supportFor(market: Market, id: string): Support {
  if (market === 'BIST' || BIST_INDICES.has(id)) return { ok: true, group: 'bist', dollars: true };
  if (US_INDICES.has(id)) return { ok: true, group: 'us', dollars: false };
  if (US_NOT_SHARES.has(id))
    return {
      ok: false,
      reason: 'Altın, gümüş, tahvil, emtia ve kripto fonları araştırmada sınanmadı.',
    };
  if (market === 'US') return { ok: true, group: 'us', dollars: false, note: US_NOTE };
  if (market === 'CRYPTO')
    return {
      ok: false,
      reason:
        'Kriptoda sınavı geçen bir sistem yok: geçmiş kısa, sınanan model ters çalıştı (araştırma 4c).',
    };
  if (market === 'COMMODITY')
    return {
      ok: false,
      reason:
        'Altın ve gümüşte kanıt yok: emtia sistemi sanayi metalleri ve petrolle sınandı, gümüşte ayırt edemedi.',
    };
  return { ok: false, reason: 'Bu varlık türü araştırmada sınanmadı.' };
}

const decoded: Partial<Record<Group, Pool>> = {};

/** A system's pool (decoded once). */
export function poolOf(group: Group): Pool {
  return (decoded[group] ??= decodePool(group === 'bist' ? POOL_BIST : POOL_US, SCALE));
}

export interface Prices {
  /** Days since 1970-01-01, oldest first. */
  days: number[];
  closes: number[];
}

/** The series the system reads: in dollars for BIST, as it is otherwise. */
export function seriesFor(
  support: Extract<Support, { ok: true }>,
  own: Prices,
  usd?: Prices,
): Prices | null {
  if (!support.dollars) return own;
  if (!usd || usd.days.length === 0) return null;
  return inDollars(own.days, own.closes, usd.days, usd.closes);
}

export interface UcuzlukSeries {
  group: Group;
  prices: Prices;
  measures: Measures;
}

export function prepareSeries(group: Group, prices: Prices): UcuzlukSeries {
  return { group, prices, measures: measures(prices.days, prices.closes) };
}

/**
 * The levels per day of `days` (the chart's days): 1…4 from a week's last trading day until the
 * next week's answer, NaN before the first answer and where there was not enough history.
 */
export function levelsByDay(days: readonly number[], answers: readonly WeekAnswer[]): number[] {
  const sorted = [...answers].sort((a, b) => a.day - b.day);
  const out = new Array<number>(days.length).fill(NaN);
  let k = -1;
  for (let i = 0; i < days.length; i++) {
    while (k + 1 < sorted.length && sorted[k + 1].day <= days[i]) k++;
    // A week's answer holds for that week only: the next one comes at most 7 days later.
    if (k >= 0 && days[i] - sorted[k].day < 7 && Number.isFinite(sorted[k].p))
      out[i] = levelOf(sorted[k].p, CUTS) + 1;
  }
  return out;
}
