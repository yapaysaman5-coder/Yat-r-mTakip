import { instrumentFor, type Instrument } from '../market/instruments';
import type { PortfolioView } from '../view/portfolioView';

/**
 * The instruments to fetch before valuing portfolios in the background: what they hold, the
 * exchange rates of foreign holdings, and any asset asked for by id.
 */
export function quoteNeeds(
  views: readonly (PortfolioView | null)[],
  assetIds: readonly string[] = [],
): Instrument[] {
  const ids = new Set(assetIds);
  for (const view of views) {
    for (const h of view?.holdings ?? []) {
      if (h.quantity <= 0) continue;
      ids.add(h.assetId);
      if (h.currency !== 'TRY') ids.add(`FX:${h.currency}TRY`);
    }
  }
  return [...ids].flatMap((id) => {
    const inst = instrumentFor(id);
    return inst ? [inst] : [];
  });
}
