import { AppState } from 'react-native';
import { create } from 'zustand';

import { getDatabase } from '@/data/database';
import { newId } from '@/data/ids';
import { usesMockPrices } from '@/data/market';
import { deleteAlert, loadAlerts, saveAlert, type Alert } from '@/data/repo/alerts';
import { wantsChecks } from '@/data/service/alerts';
import { sideOf } from '@/domain/alerts';
import { notifyPrefs, runChecks, syncBackgroundCheck } from '@/notify/notifier';

import { useSettings } from './settings';

/**
 * The alarms on screen (Ayarlar › Bildirimler, an asset's page, the chart) and keeping the
 * background check registered while anything is switched on. In the web preview the alarms are
 * kept in memory only.
 */
interface AlertsState {
  alerts: Alert[];
  loaded: boolean;
  start: () => void;
  reload: () => Promise<void>;
  /** A price level for an asset; its side comes from the current price. */
  addPrice: (assetId: string, level: number, price: number | null) => Promise<Alert>;
  addMove: (assetId: string, pct: number, direction: Alert['direction']) => Promise<Alert>;
  addPortfolioMove: (
    portfolioId: string,
    pct: number,
    direction: Alert['direction'],
  ) => Promise<Alert>;
  update: (a: Alert) => Promise<void>;
  /** A price alarm's level dragged on the chart (switched on again, side from the price). */
  moveLevel: (id: string, level: number, price: number | null) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** The foreground check runs this often (stored prices only; the market store fetches). */
const FOREGROUND_MS = 60_000;
let started = false;

const memory = () => usesMockPrices();

async function persist(a: Alert): Promise<void> {
  if (!memory()) await saveAlert(await getDatabase(), a);
}

function fresh(a: Omit<Alert, 'id' | 'createdAt' | 'enabled' | 'firedAt' | 'firedDay'>): Alert {
  return {
    ...a,
    id: newId('al'),
    createdAt: Date.now(),
    enabled: true,
    firedAt: null,
    firedDay: null,
  };
}

export const useAlerts = create<AlertsState>((set, get) => {
  const changed = (alerts: Alert[]) => {
    set({ alerts });
    void syncBackgroundCheck(wantsChecks(alerts, notifyPrefs()));
  };
  const add = async (a: Alert) => {
    await persist(a);
    changed([...get().alerts, a]);
    return a;
  };
  return {
    alerts: [],
    loaded: false,

    reload: async () => {
      if (memory()) {
        set({ loaded: true });
        return;
      }
      const alerts = await loadAlerts(await getDatabase());
      set({ alerts, loaded: true });
      void syncBackgroundCheck(wantsChecks(alerts, notifyPrefs()));
    },

    addPrice: (assetId, level, price) =>
      add(
        fresh({
          kind: 'price',
          assetId,
          portfolioId: null,
          direction: sideOf(level, price),
          value: level,
          repeat: false,
        }),
      ),
    addMove: (assetId, pct, direction) =>
      add(fresh({ kind: 'move', assetId, portfolioId: null, direction, value: pct, repeat: true })),
    addPortfolioMove: (portfolioId, pct, direction) =>
      add(
        fresh({
          kind: 'portfolio',
          assetId: null,
          portfolioId,
          direction,
          value: pct,
          repeat: true,
        }),
      ),

    update: async (a) => {
      await persist(a);
      changed(get().alerts.map((x) => (x.id === a.id ? a : x)));
    },

    moveLevel: async (id, level, price) => {
      const a = get().alerts.find((x) => x.id === id);
      if (!a || a.kind !== 'price') return;
      await get().update({
        ...a,
        value: level,
        direction: sideOf(level, price),
        enabled: true,
        firedDay: null,
        // The level is of today's price scale (an earlier split no longer applies to it).
        createdAt: Date.now(),
      });
    },

    remove: async (id) => {
      if (!memory()) await deleteAlert(await getDatabase(), id);
      changed(get().alerts.filter((x) => x.id !== id));
    },

    start: () => {
      if (started) return;
      started = true;
      void get().reload();
      const tick = () => {
        if (AppState.currentState !== 'active') return;
        // A check (here or in the background) may have switched alarms off: show them as they are.
        void runChecks({ fetch: false })
          .catch(() => {})
          .then(() => get().reload())
          .catch(() => {});
      };
      setInterval(tick, FOREGROUND_MS);
      AppState.addEventListener('change', (s) => {
        if (s === 'active') tick();
      });
      // KAP or the summary switched on or off: the background check follows.
      useSettings.subscribe((s, prev) => {
        if (s.notifyKap !== prev.notifyKap || s.notifySummary !== prev.notifySummary)
          void syncBackgroundCheck(wantsChecks(get().alerts, notifyPrefs()));
      });
    },
  };
});

/** The alarms of one asset (price levels first, by level). */
export function alertsFor(alerts: readonly Alert[], assetId: string): Alert[] {
  return alerts
    .filter((a) => a.assetId === assetId)
    .sort((a, b) =>
      a.kind === b.kind
        ? a.kind === 'price'
          ? b.value - a.value
          : 0
        : a.kind === 'price'
          ? -1
          : 1,
    );
}
