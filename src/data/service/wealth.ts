import type { Currency } from '@/domain';

import type { SqlDriver } from '../db/driver';
import { DEFAULT_ENGINE, type EngineOptions } from '../engine';
import { listPortfolios } from '../repo/portfolios';
import { latestCloses } from '../repo/prices';
import { loadWealth, type WealthItem } from '../repo/wealth';
import { syncCustomPrices } from './customAssets';
import { refreshSeries } from './series';

export interface NetWorth {
  /** The person's own portfolios at today's value (the example is left out). */
  portfolios: { id: string; name: string; value: number }[];
  portfoliosTotal: number;
  /** Other things owned, in lira. */
  other: number;
  /** What is owed, in lira (a positive number). */
  debts: number;
  /** Portfolios + other − debts. */
  total: number;
  /** Items left out because their currency's rate is not known yet. */
  unpriced: WealthItem[];
  items: WealthItem[];
}

/** Other wealth in lira at the given rates; items without a rate are left out and listed. */
export function wealthTotals(
  items: readonly WealthItem[],
  rates: Partial<Record<Currency, number>>,
): { other: number; debts: number; unpriced: WealthItem[] } {
  let other = 0;
  let debts = 0;
  const unpriced: WealthItem[] = [];
  for (const w of items) {
    const rate = w.currency === 'TRY' ? 1 : rates[w.currency];
    if (!rate) {
      unpriced.push(w);
      continue;
    }
    const lira = Number(w.value) * rate;
    if (w.kind === 'debt') debts += lira;
    else other += lira;
  }
  return { other, debts, unpriced };
}

/**
 * Toplam servet (docs/01 §6.25): every own portfolio at today's value plus the other wealth
 * entered, less debts. Nothing here feeds a return or profit figure.
 */
export async function netWorth(
  db: SqlDriver,
  { today, engine = DEFAULT_ENGINE }: { today: string; engine?: EngineOptions },
): Promise<NetWorth> {
  await syncCustomPrices(db, today);
  const portfolios: NetWorth['portfolios'] = [];
  for (const p of await listPortfolios(db)) {
    if (p.kind !== 'user') continue;
    const { points } = await refreshSeries(db, p.id, { today, engine });
    portfolios.push({ id: p.id, name: p.name, value: points[points.length - 1]?.value ?? 0 });
  }
  const items = await loadWealth(db);
  const fx = await latestCloses(db, ['FX:USDTRY', 'FX:EURTRY'], 1);
  const rates = {
    USD: fx['FX:USDTRY']?.[0]?.close,
    EUR: fx['FX:EURTRY']?.[0]?.close,
  };
  const { other, debts, unpriced } = wealthTotals(items, rates);
  const portfoliosTotal = portfolios.reduce((s, p) => s + p.value, 0);
  return {
    portfolios,
    portfoliosTotal,
    other,
    debts,
    total: portfoliosTotal + other - debts,
    unpriced,
    items,
  };
}
