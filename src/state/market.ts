import { AppState, type AppStateStatus } from 'react-native';
import { trDay } from '@/domain/order';
import { adjustDays, splitFactor } from '@/domain/splits';
import { create } from 'zustand';

import { getDatabase } from '@/data/database';
import { findCryptoVenues, getMarketRouter, refreshDividends, usesMockPrices } from '@/data/market';
import { instrumentFor, type Instrument } from '@/data/market/instruments';
import { dueInstruments } from '@/data/market/session';
import {
  PriceStream,
  streamablePairs,
  type SocketLike,
  type StreamPrice,
  type StreamStatus,
} from '@/data/market/stream';
import {
  addCompareAsset,
  deleteWatchGroup,
  loadCompareAssets,
  loadQuotes,
  loadSyncStates,
  loadWatchEntries,
  loadWatchGroups,
  removeCompareAsset,
  removeFromWatchlist,
  saveWatchGroup,
  setWatchMark,
  type StoredQuote,
  type WatchGroup,
  loadSplitMap,
} from '@/data/repo/market';
import { latestCloses } from '@/data/repo/prices';
import {
  marketNeeds,
  refreshQuotes,
  storeStreamPrices,
  syncHistory,
  type MarketNeeds,
} from '@/data/service/market';
import { moveWatch, priceWatchMarks, watch } from '@/data/service/watch';
import { placeItem } from '@/lib/reorder';

import { usePortfolioStore } from './portfolio';

/**
 * Live market data while the app is in front (docs/03-TEKNIK-MIMARI.md §7):
 * - on start: stored prices show at once; then missing history and fresh quotes are fetched,
 * - every few seconds the instruments whose interval has passed are refreshed (crypto 15 s,
 *   US 15 s, currencies 30 s, BIST 60 s while open),
 * - in the background nothing runs; coming back refreshes everything due,
 * - without internet the last stored prices stay on screen with an "offline" mark,
 * - crypto with a Binance pair also comes over a WebSocket: prices are collected and written
 *   every 3 seconds; while the socket is open those coins are polled only every 5 minutes
 *   (for the day's reference price), and if it drops, polling takes over again.
 */
export interface WatchItem {
  instrument: Instrument;
  quote: StoredQuote | null;
  /** Last 30 daily closes for the mini chart. */
  spark: number[];
  /** İzleme group (null: above the first one). */
  groupId: string | null;
  /** When it was put on the list and at what price (the chart's mark). */
  addedAt: number | null;
  addedPrice: number | null;
}

interface MarketState {
  /** null until the first attempt. */
  online: boolean | null;
  /** Last time any price arrived (epoch ms). */
  lastUpdate: number | null;
  syncing: boolean;
  lastSync: { at: number; failed: [string, string][] } | null;
  watchlist: WatchItem[];
  sources: ReturnType<ReturnType<typeof getMarketRouter>['status']>;
  mock: boolean;
  /** Live crypto socket. */
  stream: StreamStatus;
  /** Coins followed over the socket. */
  streamCount: number;
  /** When dividend data last changed (epoch ms): dividend views read again. */
  dividendsAt: number;

  start: () => void;
  refreshNow: () => Promise<void>;
  /** Records changed: the set of needed instruments may have changed too. */
  invalidate: () => void;
  /** "Her şeyi sıfırla": stop writing prices and wait for a running update to finish. */
  pause: () => Promise<void>;
  /** After a reset: forget what was fetched and start again. */
  resume: () => void;
  watchGroups: WatchGroup[];
  /** Instruments added to the comparisons (Ya Olsaydı?, Performans), beside the benchmarks. */
  compareIds: string[];
  addCompare: (assetId: string) => Promise<void>;
  removeCompare: (assetId: string) => Promise<void>;
  addWatch: (assetId: string, groupId?: string | null) => Promise<void>;
  removeWatch: (assetId: string) => Promise<void>;
  /** Moves an instrument to a group (null: the top) at a position. */
  moveWatch: (assetId: string, groupId: string | null, index: number) => Promise<void>;
  /** The chart's watch mark dragged to a new moment and price. */
  setWatchMark: (assetId: string, t: number, price: number) => Promise<void>;
  addWatchGroup: (name: string) => Promise<string>;
  renameWatchGroup: (id: string, name: string) => Promise<void>;
  toggleWatchGroup: (id: string) => Promise<void>;
  /** A dragged instrument dropped: shown at once, written after. */
  placeWatch: (assetId: string, groupId: string | null, index: number) => Promise<void>;
  /** The groups in a new order (a dragged group dropped). */
  arrangeWatchGroups: (order: readonly string[]) => Promise<void>;
  /** Moves a group one place up (-1) or down (+1). */
  shiftWatchGroup: (id: string, by: -1 | 1) => Promise<void>;
  deleteWatchGroup: (id: string) => Promise<void>;
}

const TICK_MS = 5_000;
const NEEDS_MS = 5 * 60_000;
const SYNC_MS = 30 * 60_000;
const RELOAD_MIN_GAP_MS = 4_000;
const FLUSH_MS = 3_000;
const STREAM_POLL_MS = 5 * 60_000;
/** How often to ask whether dividend data is due (the service keeps its own 12 h / 30 d). */
const DIVIDEND_CHECK_MS = 60 * 60_000;

let started = false;
let busy = false;
let paused = false;
let needs: MarketNeeds | null = null;
let needsAt = 0;
let needsKey = '';
let lastSyncAt = 0;
let dividendsCheckedAt = 0;
let dividendsBusy = false;
let lastReload = 0;
let reloadTimer: ReturnType<typeof setTimeout> | null = null;
const lastFetched = new Map<string, number>();
/** Instruments whose last request gave no price (asked again soon, not at the next session). */
const failedAt = new Map<string, number>();
let stream: PriceStream | null = null;
let streamIds = new Map<string, string>(); // Binance pair → instrument id
const streamed = new Map<string, { price: number; time: number }>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let appState: AppStateStatus = (AppState.currentState as AppStateStatus | null) ?? 'active';

function reloadPortfolio() {
  const view = usePortfolioStore.getState().view;
  if (!view || view.isDemo) return; // the example has its own prices
  const wait = lastReload + RELOAD_MIN_GAP_MS - Date.now();
  if (wait > 0) {
    reloadTimer ??= setTimeout(() => {
      reloadTimer = null;
      reloadPortfolio();
    }, wait);
    return;
  }
  lastReload = Date.now();
  usePortfolioStore.getState().reload();
}

async function readWatchlist(): Promise<WatchItem[]> {
  const db = await getDatabase();
  // Marks set before a new instrument's first price get it now.
  await priceWatchMarks(db).catch(() => false);
  const entries = await loadWatchEntries(db);
  const ids = entries.map((e) => e.assetId);
  const quotes = await loadQuotes(db, ids);
  const closes = await latestCloses(db, ids, 30);
  // Across a split, the earlier prices and the mark are shown in today's units.
  const splits = await loadSplitMap(db, ids);
  useMarketStore.setState({
    watchGroups: await loadWatchGroups(db),
    compareIds: await loadCompareAssets(db),
  });
  return entries.flatMap((e) => {
    const instrument = instrumentFor(e.assetId);
    if (!instrument) return [];
    return [
      {
        instrument,
        quote: quotes.get(instrument.id) ?? null,
        spark: adjustDays(closes[instrument.id] ?? [], splits.get(instrument.id) ?? []).map(
          (c) => c.close,
        ),
        groupId: e.groupId,
        addedAt: e.addedAt,
        addedPrice:
          e.addedPrice === null || e.addedAt === null
            ? e.addedPrice
            : e.addedPrice / splitFactor(splits.get(instrument.id) ?? [], trDay(e.addedAt)),
      },
    ];
  });
}

const newGroupId = () => `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

function onStreamPrices(prices: StreamPrice[]) {
  for (const p of prices) {
    const id = streamIds.get(p.pair);
    if (id) streamed.set(id, { price: p.price, time: p.time });
  }
  if (streamed.size) flushTimer ??= setTimeout(flushStream, FLUSH_MS);
}

async function flushStream() {
  flushTimer = null;
  if (paused || !streamed.size || !needs || appState !== 'active') return;
  const batch = new Map(streamed);
  streamed.clear();
  const now = Date.now();
  try {
    await storeStreamPrices(await getDatabase(), [...needs.instruments.values()], batch, {
      now: new Date(now),
    });
    const watched = useMarketStore.getState().watchlist.some((w) => batch.has(w.instrument.id));
    useMarketStore.setState({
      online: true,
      lastUpdate: now,
      ...(watched ? { watchlist: await readWatchlist() } : {}),
    });
    const holdings = usePortfolioStore.getState().view?.holdings ?? [];
    if (holdings.some((h) => h.quantity > 0 && batch.has(h.assetId))) reloadPortfolio();
  } catch (e) {
    console.warn('stream update failed', e);
  }
}

/** Points the socket at the coins needed now (none in the background or with sample prices). */
function syncStream() {
  if (usesMockPrices() || typeof WebSocket === 'undefined' || !needs) return;
  const live = needs.live.flatMap((id) => {
    const i = needs!.instruments.get(id);
    return i ? [i] : [];
  });
  streamIds = streamablePairs(live);
  useMarketStore.setState({ streamCount: streamIds.size });
  stream ??= new PriceStream({
    connect: (url) => new WebSocket(url) as unknown as SocketLike,
    onPrices: onStreamPrices,
    onStatus: (status) => useMarketStore.setState({ stream: status }),
  });
  if (appState === 'active') stream.watch(streamIds.keys());
  else stream.stop();
}

async function tick(force = false) {
  if (busy || paused || appState !== 'active') return;
  busy = true;
  const set = useMarketStore.setState;
  try {
    const db = await getDatabase();
    const router = getMarketRouter();
    const now = Date.now();
    let changed = false;

    if (!needs || force || now - needsAt > NEEDS_MS) {
      needs = await marketNeeds(db, new Date(now));
      // Coins Binance does not list: their exchanges (a change lists new sources).
      if (await findCryptoVenues(db, needs.instruments.keys()).catch(() => false)) {
        needs = await marketNeeds(db, new Date(now));
        lastSyncAt = 0;
      }
      needsAt = now;
      const key = [...needs.historyFrom].map(([k, v]) => `${k}@${v}`).join('|');
      if (key !== needsKey) {
        needsKey = key;
        lastSyncAt = 0; // something new to download
      }
      syncStream();
    }

    if (now - lastSyncAt > SYNC_MS) {
      set({ syncing: true });
      const report = await syncHistory(db, router, needs, { now: new Date(now) });
      lastSyncAt = now;
      changed ||= report.synced.length > 0;
      set({ syncing: false, lastSync: { at: now, failed: [...report.failed] } });
    }

    if (!dividendsBusy && now - dividendsCheckedAt > DIVIDEND_CHECK_MS) {
      // On its own: a year list can take a while, prices go on meanwhile.
      dividendsCheckedAt = now;
      dividendsBusy = true;
      refreshDividends(db, new Date(now))
        .then((r) => {
          if (r && (r.calendar || r.stocks.length)) set({ dividendsAt: Date.now() });
        })
        .catch(() => undefined)
        .finally(() => {
          dividendsBusy = false;
        });
    }

    const live = needs.live.flatMap((id) => {
      const i = needs!.instruments.get(id);
      return i ? [i] : [];
    });
    // Coins on an open socket only need an occasional poll (the day's reference price).
    const onSocket = new Set(stream?.state === 'open' ? streamIds.values() : []);
    const due = (force ? live : dueInstruments(live, lastFetched, now, failedAt)).filter(
      (i) => force || !onSocket.has(i.id) || now - (lastFetched.get(i.id) ?? 0) >= STREAM_POLL_MS,
    );
    if (due.length) {
      const r = await refreshQuotes(db, router, due, { now: new Date(now) });
      for (const i of due) {
        lastFetched.set(i.id, now);
        if (r.quotes.has(i.id)) failedAt.delete(i.id);
        else failedAt.set(i.id, now);
      }
      changed ||= r.quotes.size > 0;
      set({
        online: r.quotes.size > 0 ? true : r.offline ? false : useMarketStore.getState().online,
        lastUpdate: r.quotes.size > 0 ? now : useMarketStore.getState().lastUpdate,
      });
    }

    set({ watchlist: await readWatchlist(), sources: router.status() });
    if (changed) reloadPortfolio();
  } catch (e) {
    console.warn('market update failed', e);
    set({ syncing: false });
  } finally {
    busy = false;
  }
}

export const useMarketStore = create<MarketState>()((set) => ({
  online: null,
  lastUpdate: null,
  syncing: false,
  lastSync: null,
  watchlist: [],
  sources: [],
  mock: usesMockPrices(),
  stream: 'idle',
  streamCount: 0,
  dividendsAt: 0,
  watchGroups: [],
  compareIds: [],

  start: () => {
    if (started) return;
    started = true;
    // Stored prices first (instant, offline too), then the network.
    readWatchlist()
      .then(async (watchlist) => {
        const db = await getDatabase();
        const quotes = await loadQuotes(db);
        const latest = Math.max(0, ...[...quotes.values()].map((q) => q.fetchedAt));
        const states = await loadSyncStates(db);
        const syncedAt = Math.max(0, ...[...states.values()].map((s) => s.syncedAt));
        set({
          watchlist,
          lastUpdate: latest || null,
          lastSync: syncedAt ? { at: syncedAt, failed: [] } : null,
        });
      })
      .catch(() => undefined)
      .finally(() => tick(true));
    setInterval(() => tick(), TICK_MS);
    // New records (a new asset, an earlier date) can change what needs prices.
    const keyOf = (s: ReturnType<typeof usePortfolioStore.getState>) =>
      `${s.portfolios.length}:${s.view?.portfolio.id}:${s.view?.data.txns.length}`;
    usePortfolioStore.subscribe((now, before) => {
      if (keyOf(now) === keyOf(before)) return;
      needs = null;
      tick();
    });
    AppState.addEventListener('change', (next) => {
      const wasBackground = appState !== 'active';
      appState = next;
      if (next !== 'active') stream?.stop();
      if (next === 'active' && wasBackground) {
        syncStream();
        tick();
      }
    });
  },

  refreshNow: async () => {
    lastSyncAt = 0;
    lastFetched.clear();
    failedAt.clear();
    getMarketRouter().wake();
    await tick(true);
  },

  invalidate: () => {
    needs = null;
  },

  pause: async () => {
    paused = true;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = null;
    streamed.clear();
    stream?.stop();
    for (let waited = 0; busy && waited < 15_000; waited += 50) {
      await new Promise((r) => setTimeout(r, 50));
    }
  },

  resume: () => {
    paused = false;
    needs = null;
    needsAt = 0;
    needsKey = '';
    lastSyncAt = 0;
    dividendsCheckedAt = 0;
    lastFetched.clear();
    streamed.clear();
    set({ online: null, lastUpdate: null, lastSync: null, syncing: false, streamCount: 0 });
    readWatchlist()
      .then((watchlist) => set({ watchlist }))
      .catch(() => undefined);
    if (started) tick(true);
  },

  addWatch: async (assetId, groupId = null) => {
    await watch(await getDatabase(), assetId, groupId);
    needs = null;
    set({ watchlist: await readWatchlist() });
    tick();
  },

  removeWatch: async (assetId) => {
    await removeFromWatchlist(await getDatabase(), assetId);
    needs = null;
    set({ watchlist: await readWatchlist() });
  },

  addCompare: async (assetId) => {
    const db = await getDatabase();
    await addCompareAsset(db, assetId);
    set({ compareIds: await loadCompareAssets(db) });
    needs = null;
    // Stored prices show at once; missing history follows and reloads the figures again.
    void usePortfolioStore.getState().reload();
    tick();
  },

  removeCompare: async (assetId) => {
    const db = await getDatabase();
    await removeCompareAsset(db, assetId);
    set({ compareIds: await loadCompareAssets(db) });
    needs = null;
    void usePortfolioStore.getState().reload();
  },

  moveWatch: async (assetId, groupId, index) => {
    await moveWatch(await getDatabase(), assetId, groupId, index);
    set({ watchlist: await readWatchlist() });
  },

  placeWatch: async (assetId, groupId, index) => {
    set((s) => ({
      watchlist: placeItem(s.watchlist, (w) => w.instrument.id, assetId, groupId, index),
    }));
    await moveWatch(await getDatabase(), assetId, groupId, index);
    set({ watchlist: await readWatchlist() });
  },

  arrangeWatchGroups: async (order) => {
    const rank = new Map(order.map((id, i) => [id, i]));
    const sortGroups = (gs: readonly WatchGroup[]) =>
      gs
        .map((g) => ({ ...g, sortOrder: rank.get(g.id) ?? order.length + g.sortOrder }))
        .sort((a, b) => a.sortOrder - b.sortOrder);
    set((s) => ({ watchGroups: sortGroups(s.watchGroups) }));
    const db = await getDatabase();
    for (const g of sortGroups(await loadWatchGroups(db))) await saveWatchGroup(db, g);
    set({ watchlist: await readWatchlist() });
  },

  setWatchMark: async (assetId, t, price) => {
    // Stored as traded on its day; the chart gives it in today's units.
    const db = await getDatabase();
    const splits = (await loadSplitMap(db, [assetId])).get(assetId) ?? [];
    await setWatchMark(db, assetId, t, price * splitFactor(splits, trDay(t)));
    set({ watchlist: await readWatchlist() });
  },

  addWatchGroup: async (name) => {
    const db = await getDatabase();
    const groups = await loadWatchGroups(db);
    const id = newGroupId();
    await saveWatchGroup(db, {
      id,
      name,
      sortOrder: groups.length ? Math.max(...groups.map((g) => g.sortOrder)) + 1 : 0,
      collapsed: false,
    });
    set({ watchlist: await readWatchlist() });
    return id;
  },

  renameWatchGroup: async (id, name) => {
    const db = await getDatabase();
    const g = (await loadWatchGroups(db)).find((x) => x.id === id);
    if (!g) return;
    await saveWatchGroup(db, { ...g, name });
    set({ watchlist: await readWatchlist() });
  },

  toggleWatchGroup: async (id) => {
    const db = await getDatabase();
    const g = (await loadWatchGroups(db)).find((x) => x.id === id);
    if (!g) return;
    // Shown at once; written after.
    set((s) => ({
      watchGroups: s.watchGroups.map((x) => (x.id === id ? { ...x, collapsed: !x.collapsed } : x)),
    }));
    await saveWatchGroup(db, { ...g, collapsed: !g.collapsed });
  },

  shiftWatchGroup: async (id, by) => {
    const db = await getDatabase();
    const groups = await loadWatchGroups(db);
    const i = groups.findIndex((g) => g.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= groups.length) return;
    [groups[i], groups[j]] = [groups[j], groups[i]];
    for (let k = 0; k < groups.length; k++)
      await saveWatchGroup(db, { ...groups[k], sortOrder: k });
    set({ watchlist: await readWatchlist() });
  },

  deleteWatchGroup: async (id) => {
    await deleteWatchGroup(await getDatabase(), id);
    set({ watchlist: await readWatchlist() });
  },
}));
