import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import { refreshQuotes } from '@/data/service/market';
import { loadWidgetSnapshot } from '@/data/service/widget';
import { hideAmounts, type WidgetSnapshot } from '@/data/view/widgetView';
import { currentEngine } from '@/state/portfolio';
import { useSettings } from '@/state/settings';

import { widgetRepresentation, type WidgetSize } from './PortfolioWidget';

/**
 * Tutarları gizle, "start with amounts hidden", or the app lock: what is locked away in the
 * app must not be readable on the home screen.
 */
function amountsHidden(): boolean {
  const s = useSettings.getState();
  return s.privacyMode || s.startHidden || s.lockEnabled;
}

/** The widget's figures and look, from the database and the settings. */
export async function readWidget(refresh: boolean): Promise<WidgetSnapshot | null> {
  const db = await getDatabase();
  const s = useSettings.getState();
  return loadWidgetSnapshot(
    db,
    {
      portfolioId: s.activePortfolioId,
      hidden: amountsHidden(),
      currency: s.displayCurrency,
      engine: currentEngine(),
      depositRate: s.depositRate,
    },
    {
      refresh:
        refresh && !usesMockPrices()
          ? async (instruments) => {
              await refreshQuotes(db, getMarketRouter(), instruments);
            }
          : undefined,
    },
  );
}

export function drawWidget(snap: WidgetSnapshot | null, size: WidgetSize) {
  const s = useSettings.getState();
  // Asked again at drawing time: amounts may have been hidden while the figures were being read.
  const safe = snap && amountsHidden() ? hideAmounts(snap) : snap;
  return widgetRepresentation(safe, size, s.themePreference, s.colorBlindSafe);
}
