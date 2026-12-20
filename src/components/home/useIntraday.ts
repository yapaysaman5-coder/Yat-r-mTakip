import { useEffect, useState } from 'react';

import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import type { IntradaySpan } from '@/data/market/types';
import { BarCache, loadIntraday, type IntradaySeries } from '@/data/service/intraday';
import type { HomeRange } from '@/data/view/chart';
import type { PortfolioView } from '@/data/view/portfolioView';

const CACHE = new BarCache();

export const spanOf = (range: HomeRange | null): IntradaySpan | null =>
  range === '1G' ? 'day' : range === '1H' ? 'week' : null;

/**
 * Today's (5-minute) or the week's (hourly) series for the home chart. Recomputed whenever
 * the portfolio's figures change (new prices, a new record); the bars themselves are asked
 * from the sources at most once a minute (once every five for the week). Until it arrives
 * (or when it cannot be built) the chart shows its daily fallback.
 */
export function useIntraday(view: PortfolioView, range: HomeRange | null): IntradaySeries | null {
  const span = spanOf(range);
  const [state, setState] = useState<{ key: string; series: IntradaySeries } | null>(null);
  const key = `${view.portfolio.id}|${span}`;

  useEffect(() => {
    if (!span) return;
    let alive = true;
    void (async () => {
      try {
        const db = await getDatabase();
        const series = await loadIntraday(db, view.data, span, {
          router: getMarketRouter(),
          illustrative: usesMockPrices(),
          cache: CACHE,
        });
        if (alive) setState({ key: `${view.portfolio.id}|${span}`, series });
      } catch {
        // Keep the daily fallback; the next refresh tries again.
      }
    })();
    return () => {
      alive = false;
    };
  }, [view.data, view.portfolio.id, span]);

  return state && state.key === key ? state.series : null;
}
