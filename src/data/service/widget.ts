import type { SqlDriver } from '../db/driver';
import type { EngineOptions } from '../engine';
import type { Instrument } from '../market/instruments';
import { listPortfolios } from '../repo/portfolios';
import { inDollars } from '../view/dollarView';
import { buildPortfolioView, type PortfolioView } from '../view/portfolioView';
import { widgetSnapshot, type WidgetSnapshot } from '../view/widgetView';
import { loadPortfolioData } from './load';
import { quoteNeeds } from './quoteNeeds';

/**
 * The home screen widget's figures, read from the database without the app's screens (Android
 * starts the app's code alone to redraw a widget). It shows what the Portföy screen shows: the
 * same portfolio, the same currency.
 */
export interface WidgetPrefs {
  portfolioId: string | null;
  /** Tutarları gizle, or "start with amounts hidden". */
  hidden: boolean;
  currency: 'TRY' | 'USD';
  engine?: EngineOptions;
  depositRate?: number;
}

export interface WidgetDeps {
  now?: number;
  /** Fetches fresh quotes first; absent or failing: the stored prices. */
  refresh?: (instruments: Instrument[]) => Promise<void>;
}

/** null when there is no portfolio at all. */
export async function loadWidgetSnapshot(
  db: SqlDriver,
  prefs: WidgetPrefs,
  deps: WidgetDeps = {},
): Promise<WidgetSnapshot | null> {
  const now = deps.now ?? Date.now();
  const all = await listPortfolios(db);
  const chosen =
    all.find((p) => p.id === prefs.portfolioId) ?? all.find((p) => p.kind === 'demo') ?? all[0];
  if (!chosen) return null;

  const loadView = async (): Promise<PortfolioView | null> => {
    const data = await loadPortfolioData(db, chosen.id, {
      now: new Date(now),
      engine: prefs.engine,
      depositRate: prefs.depositRate,
    });
    return data ? buildPortfolioView(data) : null;
  };

  let view = await loadView();
  if (!view) return null;
  if (deps.refresh) {
    const rate = prefs.currency === 'USD' ? ['FX:USDTRY'] : [];
    const instruments = quoteNeeds([view], rate);
    if (instruments.length) {
      await deps.refresh(instruments).catch(() => undefined);
      view = (await loadView()) ?? view;
    }
  }
  // A BES is a lira contract; without daily rates the lira figures are shown.
  const shown = prefs.currency === 'USD' && !view.portfolio.bes ? (inDollars(view) ?? view) : view;
  return widgetSnapshot(shown, { hidden: prefs.hidden, now });
}
