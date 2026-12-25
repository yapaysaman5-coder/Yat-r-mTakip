import { useEffect, useState } from 'react';

import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import type { IntradaySpan } from '@/data/market/types';
import {
  BarCache,
  hourlyBaseDay,
  intradayBaseDay,
  loadIntraday,
  type IntradaySeries,
} from '@/data/service/intraday';
import { drawsHourly, type HomeRange } from '@/data/view/chart';
import type { PortfolioView } from '@/data/view/portfolioView';

const CACHE = new BarCache();

/** How far back the hourly series goes: the small card, and the full screen (it pans). */
export const HOME_HOURLY_DAYS = 45;
export const FULL_HOURLY_DAYS = 90;

/**
 * Today's (5-minute) or the hourly series behind the portfolio chart. Recomputed whenever
 * the portfolio's figures change (new prices, a new record); the bars themselves are asked
 * from the sources at most once a minute (once every five for the hourly ones). Until it
 * arrives (or when it cannot be built) the chart shows its daily fallback.
 */
export function useIntraday(
  view: PortfolioView,
  range: HomeRange | null,
  days: number = HOME_HOURLY_DAYS,
): IntradaySeries | null {
  const span: IntradaySpan | null =
    range === '1G' ? 'day' : range !== null && drawsHourly(view, range) ? 'week' : null;
  const [state, setState] = useState<{ key: string; series: IntradaySeries } | null>(null);
  const since = span === 'week' ? hourlyBaseDay(view.today, view.series.dates[0], days) : undefined;
  const key = `${view.portfolio.id}|${span}|${since}|${view.currency}`;
  // In dollars: net invested carries on from the dollar view's base day.
  let startNetInvested: number | null = null;
  if (span && view.currency === 'USD') {
    const base = since ?? intradayBaseDay(view.today, span);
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
          since,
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
  }, [view.data, key, span, since, startNetInvested]);

  return state && state.key === key ? state.series : null;
}
