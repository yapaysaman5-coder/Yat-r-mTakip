import { useEffect, useMemo, useState } from 'react';

import { getDatabase } from '@/data/database';
import { defaultDividendTax } from '@/data/trade';
import { loadDividends } from '@/data/repo/market';
import { readCalendar, type DividendCalendar } from '@/data/service/dividends';
import {
  impliedWithholding,
  suggestMissingDividends,
  trDay,
  type DividendEvent,
  type DividendSuggestion,
  type Market,
} from '@/domain';

import { useNow } from '@/lib/useNow';

import { useMarketStore } from './market';
import { usePortfolioView } from './portfolio';
import { useSettings } from './settings';

const NONE: DividendEvent[] = [];

/**
 * Dividends the sources report for shares held in the open portfolio and not yet recorded
 * (docs/01 §6.22); only for the asset when one is given. None for the example portfolio.
 */
export function useDividendSuggestions(assetId?: string): DividendSuggestion[] {
  const view = usePortfolioView();
  const dismissed = useSettings((s) => s.dividendDismissed);
  const stamp = useMarketStore((s) => s.dividendsAt);
  const [loaded, setLoaded] = useState<{ key: string; events: DividendEvent[] }>({
    key: '',
    events: [],
  });
  const now = useNow(60 * 60_000);

  const ids = useMemo(() => {
    if (view.isDemo) return [];
    if (assetId) return [assetId];
    const set = new Set<string>();
    for (const t of view.data.txns) if (t.type === 'BUY' && t.assetId) set.add(t.assetId);
    return [...set].sort();
  }, [view.isDemo, view.data.txns, assetId]);
  const key = ids.join(',');

  useEffect(() => {
    let alive = true;
    if (!key) return;
    (async () => {
      const db = await getDatabase();
      const events = await loadDividends(db, key.split(','));
      if (alive) setLoaded({ key, events });
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, stamp]);

  // Events read for another set of assets are not used (the open portfolio changed).
  const events = key && loaded.key === key ? loaded.events : NONE;
  return useMemo(
    () =>
      view.isDemo
        ? []
        : suggestMissingDividends(view.data.txns, events, {
            today: trDay(now),
            dismissed: new Set(dismissed),
          }),
    [view.isDemo, view.data.txns, events, dismissed, now],
  );
}

/** The withholding to suggest in %: the source's (BIST), else the market's default. */
export function suggestedTaxPct(s: DividendSuggestion, market: Market): number {
  const rate = impliedWithholding(s.event) ?? defaultDividendTax(market);
  return Math.round(rate * 10_000) / 100;
}

/** The form's parameters for recording a suggestion (the person confirms there). */
export function dividendFormParams(s: DividendSuggestion, market: Market) {
  return {
    assetId: s.event.assetId,
    date: s.event.date,
    gross: String(Math.round(s.gross.toNumber() * 1e6) / 1e6),
    taxPct: String(suggestedTaxPct(s, market)),
  };
}

/** The BIST dividend calendar as last read (null before the first read). */
export function useDividendCalendar(): DividendCalendar | null | undefined {
  const stamp = useMarketStore((s) => s.dividendsAt);
  const [cal, setCal] = useState<DividendCalendar | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    (async () => {
      const c = await readCalendar(await getDatabase());
      if (alive) setCal(c);
    })().catch(() => {
      if (alive) setCal(null);
    });
    return () => {
      alive = false;
    };
  }, [stamp]);
  return cal;
}
