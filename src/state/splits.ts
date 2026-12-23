import { useEffect, useMemo, useState } from 'react';

import { getDatabase } from '@/data/database';
import { loadSplits } from '@/data/repo/market';
import { suggestMissingSplits, type SplitEvent, type SplitSuggestion } from '@/domain';

import { usePortfolioView } from './portfolio';
import { useSettings } from './settings';

const NONE: SplitEvent[] = [];

/**
 * Splits and bonus issues the sources report for assets of the open portfolio that are not in
 * the records yet (docs/02 §13.1); only for the asset when one is given. None for the example
 * portfolio. The reports arrive with the price sync, which reloads the portfolio.
 */
export function useSplitSuggestions(assetId?: string): SplitSuggestion[] {
  const view = usePortfolioView();
  const dismissed = useSettings((s) => s.splitDismissed);
  const [loaded, setLoaded] = useState<{ key: string; events: SplitEvent[] }>({
    key: '',
    events: [],
  });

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
      const events = await loadSplits(await getDatabase(), key.split(','));
      if (alive) setLoaded({ key, events });
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [key, view.data]);

  // Reports read for another set of assets are not used (the open portfolio changed).
  const events = key && loaded.key === key ? loaded.events : NONE;
  return useMemo(
    () =>
      view.isDemo
        ? []
        : suggestMissingSplits(view.data.txns, events, { dismissed: new Set(dismissed) }),
    [view.isDemo, view.data.txns, events, dismissed],
  );
}
