import { useEffect, useState } from 'react';

import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import type { IntradaySpan } from '@/data/market/types';
import {
  BarCache,
  intradayBaseDay,
  loadIntraday,
  type IntradaySeries,
} from '@/data/service/intraday';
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
  const key = `${view.portfolio.id}|${span}|${view.currency}`;
  // In dollars: net invested carries on from the dollar view's base day.
  let startNetInvested: number | null = null;
  if (span && view.currency === 'USD') {
    const base = intradayBaseDay(view.today, span);
    const { dates, netInvested } = view.series;
    let i = -1;
    while (i + 1 < dates.length && dates[i + 1] <= base) i++;
    startNetInvested = i >= 0 ? netInvested[i] : 0;
  }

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
          dollars: startNetInvested !== null ? { startNetInvested } : undefined,
        });
        if (alive) setState({ key, series });
      } catch {
        // Keep the daily fallback; the next refresh tries again.
      }
    })();
    return () => {
      alive = false;
    };
  }, [view.data, key, span, startNetInvested]);

  return state && state.key === key ? state.series : null;
}
