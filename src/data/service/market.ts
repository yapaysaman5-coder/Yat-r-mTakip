import { tradingDay, venueOf } from '../market/session';
import { MarketError } from '../market/types';
import { addDays, trDay, type Currency } from '@/domain';

import { BENCHMARKS, benchmarkAssetId } from '../benchmarks';
import type { SqlDriver, SqlExecutor } from '../db/driver';
import {
  fxInstrumentId,
  instrumentFor,
  providerSymbolOf,
  type Instrument,
} from '../market/instruments';
import {
  INDEX_REDENOMINATION,
  type MarketRouter,
  type Quote,
  type QuoteResult,
} from '../market/router';
import type { DailyClose } from '../market/types';
import { getAssets, upsertAssets } from '../repo/assets';
import {
  loadQuotes,
  loadSyncStates,
  loadCompareAssets,
  loadWatchEntries,
  saveSyncState,
  upsertQuotes,
  upsertDividends,
  upsertSplits,
  type SyncState,
} from '../repo/market';
import { listPortfolios, markSeriesDirty } from '../repo/portfolios';
import { loadDays, upsertCloses, upsertDays } from '../repo/prices';

/**
 * Keeps the stored prices current (docs/03-TEKNIK-MIMARI.md §6–7):
 * - which instruments the app needs, and from which day,
 * - downloading missing daily history (only the missing part),
 * - storing live quotes; a live price is also that day's close, so the daily value cache,
 *   the charts and "today" all read one set of prices.
 * Every price change marks the affected portfolios' cached values stale from that day.
 * The example portfolio has its own fictional prices and is never touched here.
 */

export interface MarketNeeds {
  instruments: Map<string, Instrument>;
  /** Instrument id → first day history is needed for. */
  historyFrom: Map<string, string>;
  /** Instruments to keep live (held assets, their currencies, the watchlist). */
  live: string[];
}

/** Days of history kept for watchlist items (their chart, 30-day change, mini charts). */
const WATCH_DAYS = 400;
/** Risk and behaviour figures look back a year (and a bit) from today, before the first record. */
export const RISK_LOOKBACK_DAYS = 400;
/** Recent closes are fetched again after this long (late corrections, missed days). */
const REFRESH_MS = 6 * 3_600_000;
/** After a failure, history is tried again after this long. */
const RETRY_MS = 10 * 60_000;

export async function marketNeeds(db: SqlExecutor, now: Date): Promise<MarketNeeds> {
  const today = trDay(now);
  const instruments = new Map<string, Instrument>();
  const historyFrom = new Map<string, string>();
  const live = new Set<string>();
  const need = (id: string, from: string, isLive: boolean, name?: string) => {
    const inst = instruments.get(id) ?? instrumentFor(id, name);
    if (!inst) return;
    instruments.set(id, inst);
    const prev = historyFrom.get(id);
    if (!prev || from < prev) historyFrom.set(id, from);
    if (isLive) live.add(id);
  };

  const users = new Set(
    (await listPortfolios(db)).filter((p) => p.kind === 'user').map((p) => p.id),
  );
  const rows = (
    await db.all<{ portfolio_id: string; asset_id: string | null; first: string }>(
      'SELECT portfolio_id, asset_id, MIN(ts) AS first FROM txn GROUP BY portfolio_id, asset_id',
    )
  ).filter((r) => users.has(r.portfolio_id));
  const assets = await getAssets(db, [
    ...new Set(rows.flatMap((r) => (r.asset_id ? [r.asset_id] : []))),
  ]);

  let portfoliosStart: string | null = null;
  for (const r of rows) {
    const day = trDay(r.first);
    if (!portfoliosStart || day < portfoliosStart) portfoliosStart = day;
    if (!r.asset_id) continue;
    const asset = assets.get(r.asset_id);
    const back = addDays(today, -RISK_LOOKBACK_DAYS);
    const from = back < day ? back : day;
    need(r.asset_id, from, true, asset?.name);
    if (asset && asset.currency !== 'TRY') need(fxInstrumentId(asset.currency), from, true);
  }
  // "Karşılaştır" compares from the first record on; USD series also need USD/TRY.
  if (portfoliosStart) {
    for (const b of BENCHMARKS) {
      const id = benchmarkAssetId('user', b.key);
      if (!id) continue;
      need(id, portfoliosStart, false);
      const inst = instruments.get(id);
      if (inst && inst.currency !== 'TRY')
        need(fxInstrumentId(inst.currency), portfoliosStart, false);
    }
  }
  // Instruments added to the comparisons: like the benchmarks, from the first record on.
  if (portfoliosStart) {
    for (const id of await loadCompareAssets(db)) {
      need(id, portfoliosStart, false);
      const inst = instruments.get(id);
      if (inst && inst.currency !== 'TRY')
        need(fxInstrumentId(inst.currency), portfoliosStart, false);
    }
  }
  // İzleme: a year back, and from a little before the day it was put on the list (its mark).
  for (const e of await loadWatchEntries(db)) {
    const back = addDays(today, -WATCH_DAYS);
    const added = e.addedAt === null ? back : addDays(trDay(e.addedAt), -30);
    need(e.assetId, added < back ? added : back, true);
  }
  return { instruments, historyFrom, live: [...live] };
}

/** Marks the user portfolios whose value depends on these prices (day by asset). */
/**
 * Dividends that came with a price history: kept for US shares (Yahoo), whose net
 * depends on the person's treaty rate. BIST's come from İş Yatırım's table (dividends.ts).
 */
function sourceDividends(
  inst: Instrument,
  list: readonly { date: string; amount: number }[],
): { date: string; gross: string; net: null }[] {
  if (inst.market !== 'US') return [];
  return list
    .filter((d) => d.amount > 0)
    .map((d) => ({ date: d.date, gross: String(Math.round(d.amount * 1e6) / 1e6), net: null }));
}

/** Redraws the value series of the portfolios holding these assets from the changed day on. */
export async function markDirty(tx: SqlExecutor, changed: Map<string, string>): Promise<void> {
  if (changed.size === 0) return;
  const rows = await tx.all<{ portfolio_id: string; asset_id: string; currency: string | null }>(
    `SELECT DISTINCT t.portfolio_id, t.asset_id, a.currency
     FROM txn t JOIN portfolio p ON p.id = t.portfolio_id LEFT JOIN asset a ON a.id = t.asset_id
     WHERE p.kind = 'user' AND t.asset_id IS NOT NULL`,
  );
  const earliest = new Map<string, string>();
  for (const r of rows) {
    const days = [changed.get(r.asset_id)];
    if (r.currency && r.currency !== 'TRY')
      days.push(changed.get(fxInstrumentId(r.currency as Currency)));
    for (const d of days) {
      if (!d) continue;
      const prev = earliest.get(r.portfolio_id);
      if (!prev || d < prev) earliest.set(r.portfolio_id, d);
    }
  }
  for (const [id, day] of earliest) await markSeriesDirty(tx, id, day);
}

async function storeInstrument(tx: SqlExecutor, inst: Instrument, stamp: string) {
  await upsertAssets(
    tx,
    [
      {
        id: inst.id,
        symbol: inst.symbol,
        name: inst.name,
        market: inst.market,
        currency: inst.currency,
        providerSymbol: providerSymbolOf(inst),
      },
    ],
    stamp,
  );
}

export interface SyncReport {
  synced: string[];
  failed: Map<string, string>;
  skipped: number;
}

/**
 * Downloads the daily closes each instrument is missing: older days when an earlier record
 * appears, and the last few days when the stored history is older than a few hours.
 */
export async function syncHistory(
  db: SqlDriver,
  router: MarketRouter,
  needs: MarketNeeds,
  { now = new Date() }: { now?: Date } = {},
): Promise<SyncReport> {
  const today = trDay(now);
  const t = now.getTime();
  const states = await loadSyncStates(db);
  const report: SyncReport = { synced: [], failed: new Map(), skipped: 0 };

  for (const [id, from] of needs.historyFrom) {
    const inst = needs.instruments.get(id)!;
    const s = states.get(id);
    const ranges: [string, string][] = [];
    if (!s?.firstDate || !s.lastDate) {
      if (s?.error && t - s.syncedAt < RETRY_MS) {
        report.skipped++;
        continue;
      }
      ranges.push([from, today]);
    } else {
      if (from < s.firstDate) ranges.push([from, addDays(s.firstDate, -1)]);
      const stale = t - s.syncedAt > (s.error ? RETRY_MS : REFRESH_MS) || s.lastDate < today;
      if (stale) {
        const back = inst.refreshDays ?? 5;
        ranges.push([addDays(s.lastDate < today ? s.lastDate : today, -back), today]);
      }
    }
    if (ranges.length === 0) {
      report.skipped++;
      continue;
    }

    try {
      const changed = new Map<string, string>();
      let source = s?.source ?? null;
      const days: DailyClose[] = [];
      const splits: { date: string; ratio: string }[] = [];
      const dividends: { date: string; gross: string; net: null }[] = [];
      for (const [a, b] of ranges) {
        let h;
        try {
          h = await router.history(inst, a, b);
        } catch (e) {
          // Nothing older to add (not listed yet): the recent days are still wanted.
          const older = !!s?.firstDate && b < s.firstDate;
          if (older && e instanceof MarketError && e.kind === 'not_found') continue;
          throw e;
        }
        source = h.source;
        for (const c of h.closes) if (c.date >= a && c.date <= b) days.push(c);
        splits.push(...h.splits);
        dividends.push(...sourceDividends(inst, h.dividends));
      }
      const first = days.reduce<string | null>((m, d) => (!m || d.date < m ? d.date : m), null);
      if (first) changed.set(id, first);
      const state: SyncState = {
        assetId: id,
        firstDate: s?.firstDate && s.firstDate < from ? s.firstDate : from,
        lastDate: today,
        source,
        syncedAt: t,
        error: null,
      };
      await db.transaction(async (tx) => {
        await storeInstrument(tx, inst, now.toISOString());
        await upsertDays(tx, id, days);
        if (splits.length && source) await upsertSplits(tx, id, splits, source);
        if (dividends.length && source) await upsertDividends(tx, id, dividends, source);
        await saveSyncState(tx, state);
        await markDirty(tx, changed);
      });
      report.synced.push(id);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      report.failed.set(id, message);
      await saveSyncState(db, {
        assetId: id,
        firstDate: s?.firstDate ?? null,
        lastDate: s?.lastDate ?? null,
        source: s?.source ?? null,
        syncedAt: t,
        error: message,
      });
    }
  }
  return report;
}

/** The oldest day asked for when an asset's whole history is wanted (its chart). */
export const WHOLE_FROM = '1970-01-01';
/**
 * The mark of a whole history fetched before İş Yatırım's BIST 100 and USD/TRY reached back to
 * 1997 and old-point index days were rewritten: such an asset is fetched whole once more.
 */
const WHOLE_BEFORE = '1971-01-01';

/**
 * Downloads an asset's whole history, as far back as its sources go (once: the stored range
 * then starts at `WHOLE_FROM`, so later syncs only refresh the recent days). The days before
 * the first source's come from the source behind it reaching furthest back, if its prices join
 * (`MarketRouter.history`, `whole`). Older days than were stored change no portfolio value
 * (those start at the first record, and their look-backs were already covered), so nothing is
 * marked stale. Returns how many days were added.
 */
export async function syncWholeHistory(
  db: SqlDriver,
  router: MarketRouter,
  id: string,
  { now = new Date(), name }: { now?: Date; name?: string } = {},
): Promise<number> {
  const inst = instrumentFor(id, name);
  if (!inst) return 0;
  const s = (await loadSyncStates(db)).get(id);
  if (s?.firstDate && s.firstDate <= WHOLE_FROM) return 0;
  const today = trDay(now);
  // Once more over everything (the stored days are written again from the joined series).
  const again = s?.firstDate === WHOLE_BEFORE;
  const to = s?.firstDate && !again ? addDays(s.firstDate, -1) : today;
  const h = await router.history(inst, WHOLE_FROM, to, { whole: true });
  let days = h.closes.filter((c) => c.date <= to);
  if (again) {
    // Asked again: the days before those stored, and a lira index's days before it lost two
    // zeros (a source may have kept the old points). The rest stays as stored.
    const first = (await loadDays(db, id))[0]?.date ?? to;
    const rewrite = inst.market === 'INDEX' && inst.currency === 'TRY';
    days = days.filter((c) => c.date < first || (rewrite && c.date < INDEX_REDENOMINATION));
  }
  const known = (await getAssets(db, [id])).has(id);
  await db.transaction(async (tx) => {
    if (!known) await storeInstrument(tx, inst, now.toISOString());
    await upsertDays(tx, id, days);
    if (h.splits.length && (!s?.source || s.source === h.source))
      await upsertSplits(tx, id, h.splits, h.source);
    const dividends = sourceDividends(inst, h.dividends);
    if (dividends.length) await upsertDividends(tx, id, dividends, h.source);
    await saveSyncState(tx, {
      assetId: id,
      firstDate: WHOLE_FROM,
      lastDate: s?.lastDate ?? today,
      source: s?.source ?? h.source,
      // Never synced: the next sync fetches the recent days as usual.
      syncedAt: s?.syncedAt ?? 0,
      error: s?.error ?? null,
    });
  });
  return days.length;
}

/** Fetches live quotes and stores them (quote table + that day's close). */
export async function refreshQuotes(
  db: SqlDriver,
  router: MarketRouter,
  instruments: readonly Instrument[],
  { now = new Date() }: { now?: Date } = {},
): Promise<QuoteResult> {
  const result = await router.quotes(instruments);
  if (result.quotes.size === 0) return result;
  await storeQuotes(db, instruments, result.quotes, now);
  return result;
}

/**
 * Prices from the live crypto stream (instrument id → last price and its time). The day's
 * reference price (prevClose) is kept from the stored quote, since the stream's own open is a
 * rolling 24-hour one.
 */
export async function storeStreamPrices(
  db: SqlDriver,
  instruments: readonly Instrument[],
  prices: ReadonlyMap<string, { price: number; time: number }>,
  { now = new Date() }: { now?: Date } = {},
): Promise<void> {
  if (prices.size === 0) return;
  const stored = await loadQuotes(db, [...prices.keys()]);
  const quotes = new Map<string, Quote>();
  for (const [id, p] of prices) {
    const prev = stored.get(id);
    // A stored quote from an earlier day has yesterday's reference: its price is the best
    // "start of today" we have until the next poll.
    const sameDay = prev && trDay(prev.time) === trDay(p.time || now.getTime());
    quotes.set(id, {
      price: p.price,
      prevClose: prev ? (sameDay ? prev.prevClose : prev.price) : null,
      time: p.time,
      source: 'binance',
      delayMinutes: 0,
    });
  }
  await storeQuotes(db, instruments, quotes, now);
}

async function storeQuotes(
  db: SqlDriver,
  instruments: readonly Instrument[],
  quotes: ReadonlyMap<string, Quote>,
  now: Date,
): Promise<void> {
  const fetchedAt = now.getTime();
  const byId = new Map(instruments.map((i) => [i.id, i]));
  await db.transaction(async (tx) => {
    // A fallback source can answer with an older price than the one stored: keep the newer.
    const stored = await loadQuotes(tx, [...quotes.keys()]);
    const timeOf = (q: Quote) => Math.min(q.time || fetchedAt, fetchedAt);
    const newer = new Map(
      [...quotes].filter(([id, q]) => timeOf(q) >= (stored.get(id)?.time ?? 0)),
    );
    const changed = new Map<string, string>();
    const closes: [string, string, number][] = [];
    for (const [id, q] of newer) {
      const inst = byId.get(id);
      if (inst) await storeInstrument(tx, inst, now.toISOString());
      // A price is that trading day's close so far; never a day in the future.
      const day = inst ? tradingDay(venueOf(inst), timeOf(q)) : trDay(timeOf(q));
      closes.push([id, day, q.price]);
      changed.set(id, day);
    }
    await upsertQuotes(
      tx,
      [...newer].map(([assetId, q]) => ({
        assetId,
        price: q.price,
        prevClose: q.prevClose,
        time: timeOf(q),
        source: q.source,
        delayMinutes: q.delayMinutes,
        endOfDay: !!q.endOfDay,
        fetchedAt,
      })),
    );
    await upsertCloses(tx, closes);
    await markDirty(tx, changed);
  });
}
