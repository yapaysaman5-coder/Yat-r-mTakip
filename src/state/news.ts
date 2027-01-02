import { AppState } from 'react-native';
import { create } from 'zustand';

import { getDatabase } from '@/data/database';
import { usesMockPrices } from '@/data/market';
import { createHttp } from '@/data/market/http';
import { disabledSources, inChosenLanguage } from '@/data/news/feeds';
import type { NewsItem, NewsSourceId } from '@/data/news/types';
import { loadNews, markAllNewsRead, markNewsRead } from '@/data/repo/news';
import {
  heldNewsAssets,
  newsAssets,
  scanFailed,
  scanNews,
  watchedNewsAssets,
} from '@/data/service/news';
import { kvStorage } from '@/lib/storage';

import { useMarketStore } from './market';
import { usePortfolioStore } from './portfolio';
import { useSettings } from './settings';

/**
 * News about the holdings (docs/03-TEKNIK-MIMARI.md §15.3). The phone reads the sources itself:
 * when the app opens, when it comes back to the screen, and every few hours while it is open.
 * No server of ours is involved.
 */

/** Sources are read again after this long. */
export const NEWS_SCAN_MS = 3 * 3_600_000;
/** The home card and the list show this far back. */
const SHOWN_DAYS = 14;
const LAST_SCAN_KEY = 'news.lastScan';

interface NewsState {
  items: NewsItem[];
  /** Holdings with news looked for, and watched instruments not held (İzleme). */
  heldIds: string[];
  watchedIds: string[];
  unread: number;
  scanning: boolean;
  lastScan: number | null;
  failed: { source: NewsSourceId; error: string }[];
  /** The web preview: sample headlines, not real ones. */
  sample: boolean;
  start: () => void;
  scan: (force?: boolean) => Promise<void>;
  /** True when the held assets changed since the last reload. */
  reload: () => Promise<boolean>;
  markRead: (ids: readonly string[]) => Promise<void>;
  markAllRead: () => Promise<void>;
}

let started = false;
let busy = false;
/** A forced scan asked for while one ran: run again after it. */
let again = false;
/** New holdings or watched instruments: the next scan looks back the whole week for them. */
let lookBack = false;
/** The held assets at the last reload: a new one is looked for at once. */
let heldKey: string | null = null;

function readLastScan(): number | null {
  try {
    const v = Number(kvStorage.getItem(LAST_SCAN_KEY));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/** Sample headlines for the web preview, one per holding, clearly marked as samples. */
async function sampleNews(): Promise<{ items: NewsItem[]; held: string[]; watched: string[] }> {
  const db = await getDatabase();
  const assets = await heldNewsAssets(db, { includeDemo: true });
  const named = (a: { market: string; symbol: string }) => `${a.market}:${a.symbol}`;
  const held = assets.map(named);
  const watched = (await watchedNewsAssets(db)).filter((a) => !held.includes(a.id));
  const now = Date.now();
  const items = [...assets.slice(0, 6), ...watched.slice(0, 3)].map((a, i) => ({
    id: `sample:${a.id}`,
    source: 'sample' as const,
    title: `${a.name}: örnek başlık. Telefonda bu varlıkla ilgili gerçek haberler burada görünür.`,
    link: 'https://www.kap.org.tr/tr/',
    publishedAt: now - (i + 1) * 47 * 60_000,
    // Named like a real holding, so its badge has its market's colour.
    assets: [{ id: named(a), strength: 'source' as const }],
    disclosure: a.market === 'BIST' || a.market === 'FUND' ? true : undefined,
    label: a.market === 'BIST' || a.market === 'FUND' ? 'Örnek bildirim' : undefined,
    read: i > 1,
  }));
  return { items, held, watched: watched.map((a) => a.id) };
}

export const useNewsStore = create<NewsState>()((set, get) => ({
  items: [],
  heldIds: [],
  watchedIds: [],
  unread: 0,
  scanning: false,
  lastScan: null,
  failed: [],
  sample: usesMockPrices(),

  reload: async () => {
    if (get().sample) {
      const { items, held, watched } = await sampleNews();
      set({
        items,
        heldIds: held,
        watchedIds: watched,
        unread: items.filter((n) => !n.read).length,
      });
      return false;
    }
    const db = await getDatabase();
    const heldIds = (await heldNewsAssets(db)).map((a) => a.id);
    const held = new Set((await newsAssets(db)).map((a) => a.id));
    const watchedIds = [...held].filter((id) => !heldIds.includes(id));
    const key = [...held].sort().join(',');
    const changed = heldKey !== null && key !== heldKey;
    heldKey = key;
    const stored = await loadNews(db, {
      since: Date.now() - SHOWN_DAYS * 86_400_000,
      routine: useSettings.getState().newsRoutine,
    });
    const items = inChosenLanguage(stored, useSettings.getState().newsForeign)
      // A holding sold since keeps its old headlines out of the way.
      .map((n) => ({ ...n, assets: n.assets.filter((a) => held.has(a.id)) }))
      .filter((n) => n.assets.length > 0);
    set({ items, heldIds, watchedIds, unread: items.filter((n) => !n.read).length });
    return changed;
  },

  scan: async (force = false) => {
    const settings = useSettings.getState();
    if (get().sample || !settings.newsEnabled) return;
    if (busy) {
      if (force) again = true;
      return;
    }
    const last = get().lastScan ?? readLastScan();
    if (!force && last && Date.now() - last < NEWS_SCAN_MS) return;
    busy = true;
    set({ scanning: true });
    const whole = lookBack;
    lookBack = false;
    try {
      const report = await scanNews(await getDatabase(), createHttp(fetch, 20_000), {
        disabled: disabledSources(settings),
        lastScan: whole ? null : last,
      });
      if (scanFailed(report)) {
        lookBack ||= whole;
        set({ failed: report.failed });
      } else {
        const at = Date.now();
        try {
          kvStorage.setItem(LAST_SCAN_KEY, String(at));
        } catch {
          // Scanned again on the next start.
        }
        set({ lastScan: at, failed: report.failed });
      }
      await get().reload();
    } catch (e) {
      console.warn('news scan failed', e);
    } finally {
      busy = false;
      set({ scanning: false });
      if (again) {
        again = false;
        void get().scan(true);
      }
    }
  },

  markRead: async (ids) => {
    if (ids.length === 0) return;
    if (!get().sample) await markNewsRead(await getDatabase(), ids);
    const items = get().items.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n));
    set({ items, unread: items.filter((n) => !n.read).length });
  },

  markAllRead: async () => {
    if (!get().sample) await markAllNewsRead(await getDatabase());
    const items = get().items.map((n) => ({ ...n, read: true }));
    set({ items, unread: 0 });
  },

  start: () => {
    if (started) return;
    started = true;
    set({ lastScan: readLastScan() });
    get()
      .reload()
      .catch(() => undefined)
      .finally(() => void get().scan());
    setInterval(() => void get().scan(), 15 * 60_000);
    AppState.addEventListener('change', (next) => {
      if (next === 'active') void get().scan();
    });
    // A new holding: look for its news now rather than at the next scan.
    const scanForNew = (changed: boolean) => {
      if (!changed) return undefined;
      lookBack = true;
      return get().scan(true);
    };
    const keyOf = (s: ReturnType<typeof usePortfolioStore.getState>) =>
      `${s.portfolios.length}:${s.view?.data.txns.length}`;
    usePortfolioStore.subscribe((now, before) => {
      if (keyOf(now) !== keyOf(before)) {
        void get().reload().then(scanForNew);
      }
    });
    // A newly watched instrument too.
    useMarketStore.subscribe((now, before) => {
      const ids = (s: typeof now) => s.watchlist.map((w) => w.instrument.id).join(',');
      if (ids(now) !== ids(before)) {
        void get().reload().then(scanForNew);
      }
    });
    // Turning routine filings on or off changes the list; turning news on reads the sources.
    useSettings.subscribe((now, before) => {
      if (now.newsRoutine !== before.newsRoutine) void get().reload();
      if (now.newsEnabled && !before.newsEnabled) void get().scan(true);
      if (now.newsDisabled !== before.newsDisabled) void get().reload();
      if (now.newsForeign !== before.newsForeign) {
        void get().reload();
        if (now.newsForeign) void get().scan(true);
      }
    });
  },
}));
