import { mergeSplits, type Split } from '@/domain/splits';
import { trDay } from '@/domain/order';
import { insertMany, placeholders, type SqlExecutor } from '../db/driver';

export interface StoredQuote {
  assetId: string;
  price: number;
  prevClose: number | null;
  /** When the price was set at the source (epoch ms). */
  time: number;
  source: string;
  delayMinutes: number;
  endOfDay: boolean;
  /** When this device received it (epoch ms). */
  fetchedAt: number;
}

interface QuoteRow {
  asset_id: string;
  price: number;
  prev_close: number | null;
  time: number;
  source: string;
  delay_minutes: number;
  end_of_day: number;
  fetched_at: number;
}

const fromRow = (r: QuoteRow): StoredQuote => ({
  assetId: r.asset_id,
  price: r.price,
  prevClose: r.prev_close,
  time: r.time,
  source: r.source,
  delayMinutes: r.delay_minutes,
  endOfDay: r.end_of_day === 1,
  fetchedAt: r.fetched_at,
});

export async function upsertQuotes(db: SqlExecutor, quotes: readonly StoredQuote[]): Promise<void> {
  await insertMany(
    db,
    'quote',
    [
      'asset_id',
      'price',
      'prev_close',
      'time',
      'source',
      'delay_minutes',
      'end_of_day',
      'fetched_at',
    ],
    quotes.map((q) => [
      q.assetId,
      q.price,
      q.prevClose,
      q.time,
      q.source,
      q.delayMinutes,
      q.endOfDay ? 1 : 0,
      q.fetchedAt,
    ]),
    { orReplace: true },
  );
}

export async function loadQuotes(
  db: SqlExecutor,
  assetIds?: readonly string[],
): Promise<Map<string, StoredQuote>> {
  const rows = assetIds
    ? assetIds.length
      ? await db.all<QuoteRow>(
          `SELECT * FROM quote WHERE asset_id IN (${placeholders(assetIds.length)})`,
          assetIds,
        )
      : []
    : await db.all<QuoteRow>('SELECT * FROM quote');
  return new Map(rows.map((r) => [r.asset_id, fromRow(r)]));
}

export interface SyncState {
  assetId: string;
  firstDate: string | null;
  lastDate: string | null;
  source: string | null;
  syncedAt: number;
  error: string | null;
}

export async function loadSyncStates(db: SqlExecutor): Promise<Map<string, SyncState>> {
  const rows = await db.all<{
    asset_id: string;
    first_date: string | null;
    last_date: string | null;
    source: string | null;
    synced_at: number;
    error: string | null;
  }>('SELECT * FROM price_sync');
  return new Map(
    rows.map((r) => [
      r.asset_id,
      {
        assetId: r.asset_id,
        firstDate: r.first_date,
        lastDate: r.last_date,
        source: r.source,
        syncedAt: r.synced_at,
        error: r.error,
      },
    ]),
  );
}

export async function saveSyncState(db: SqlExecutor, s: SyncState): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO price_sync (asset_id, first_date, last_date, source, synced_at, error)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [s.assetId, s.firstDate, s.lastDate, s.source, s.syncedAt, s.error],
  );
}

export async function upsertSplits(
  db: SqlExecutor,
  assetId: string,
  splits: readonly { date: string; ratio: string }[],
  source: string,
): Promise<void> {
  await insertMany(
    db,
    'corporate_action',
    ['asset_id', 'date', 'type', 'value', 'source'],
    splits.map((s) => [assetId, s.date, 'SPLIT', s.ratio, source]),
    { orReplace: true },
  );
}

export async function loadSplits(
  db: SqlExecutor,
  assetIds: readonly string[],
): Promise<{ assetId: string; date: string; ratio: string }[]> {
  if (assetIds.length === 0) return [];
  const rows = await db.all<{ asset_id: string; date: string; value: string }>(
    `SELECT asset_id, date, value FROM corporate_action
     WHERE type = 'SPLIT' AND asset_id IN (${placeholders(assetIds.length)}) ORDER BY date`,
    assetIds,
  );
  return rows.map((r) => ({ assetId: r.asset_id, date: r.date, ratio: r.value }));
}

/**
 * Cash dividends a source reports (docs/03 §7.5), per share in the asset's currency; `net` is
 * the source's own net (BIST) or null. Kept as corporate actions of type DIVIDEND.
 */
export async function upsertDividends(
  db: SqlExecutor,
  assetId: string,
  dividends: readonly { date: string; gross: string; net: string | null }[],
  source: string,
): Promise<void> {
  await insertMany(
    db,
    'corporate_action',
    ['asset_id', 'date', 'type', 'value', 'source'],
    dividends.map((d) => [
      assetId,
      d.date,
      'DIVIDEND',
      JSON.stringify(d.net === null ? { gross: d.gross } : { gross: d.gross, net: d.net }),
      source,
    ]),
    { orReplace: true },
  );
}

export async function loadDividends(
  db: SqlExecutor,
  assetIds: readonly string[],
): Promise<{ assetId: string; date: string; gross: string; net: string | null }[]> {
  if (assetIds.length === 0) return [];
  const rows = await db.all<{ asset_id: string; date: string; value: string }>(
    `SELECT asset_id, date, value FROM corporate_action
     WHERE type = 'DIVIDEND' AND asset_id IN (${placeholders(assetIds.length)}) ORDER BY date`,
    assetIds,
  );
  return rows.flatMap((r) => {
    try {
      const v = JSON.parse(r.value) as { gross?: unknown; net?: unknown };
      if (typeof v.gross !== 'string') return [];
      return [
        {
          assetId: r.asset_id,
          date: r.date,
          gross: v.gross,
          net: typeof v.net === 'string' ? v.net : null,
        },
      ];
    } catch {
      return [];
    }
  });
}

export async function loadWatchlist(db: SqlExecutor): Promise<string[]> {
  return (await loadWatchEntries(db)).map((e) => e.assetId);
}

/** An instrument on the watchlist (İzleme). */
export interface WatchEntry {
  assetId: string;
  /** null: above the first group. */
  groupId: string | null;
  sortOrder: number;
  /** When it was put on the list (epoch ms); null for the starter list. */
  addedAt: number | null;
  /** Its price then, in its own currency (the chart's mark); null until known. */
  addedPrice: number | null;
}

export interface WatchGroup {
  id: string;
  name: string;
  sortOrder: number;
  collapsed: boolean;
}

export async function loadWatchEntries(db: SqlExecutor): Promise<WatchEntry[]> {
  const rows = await db.all<{
    asset_id: string;
    group_id: string | null;
    sort_order: number;
    added_at: number | null;
    added_price: number | null;
  }>(
    `SELECT w.asset_id, w.group_id, w.sort_order, w.added_at, w.added_price
     FROM watchlist w LEFT JOIN watch_group g ON g.id = w.group_id
     ORDER BY CASE WHEN g.id IS NULL THEN -1 ELSE g.sort_order END, w.sort_order, w.asset_id`,
  );
  return rows.map((r) => ({
    assetId: r.asset_id,
    groupId: r.group_id,
    sortOrder: r.sort_order,
    addedAt: r.added_at,
    addedPrice: r.added_price,
  }));
}

/** Puts an instrument on the list (at the end of its group); one already there stays put. */
export async function addToWatchlist(
  db: SqlExecutor,
  assetId: string,
  opts: { groupId?: string | null; addedAt?: number; addedPrice?: number | null } = {},
): Promise<void> {
  await db.run(
    `INSERT OR IGNORE INTO watchlist (asset_id, sort_order, group_id, added_at, added_price)
     VALUES (?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM watchlist), ?, ?, ?)`,
    [assetId, opts.groupId ?? null, opts.addedAt ?? null, opts.addedPrice ?? null],
  );
}

export async function removeFromWatchlist(db: SqlExecutor, assetId: string): Promise<void> {
  await db.run('DELETE FROM watchlist WHERE asset_id = ?', [assetId]);
}

/** The chart's watch mark moved (or first priced): when and at what price it was watched. */
export async function setWatchMark(
  db: SqlExecutor,
  assetId: string,
  addedAt: number,
  addedPrice: number | null,
): Promise<void> {
  await db.run('UPDATE watchlist SET added_at = ?, added_price = ? WHERE asset_id = ?', [
    addedAt,
    addedPrice,
    assetId,
  ]);
}

/** Puts the instruments of one group (null: the top) in this order. */
export async function arrangeWatchlist(
  db: SqlExecutor,
  groupId: string | null,
  assetIds: readonly string[],
): Promise<void> {
  for (let i = 0; i < assetIds.length; i++) {
    await db.run('UPDATE watchlist SET group_id = ?, sort_order = ? WHERE asset_id = ?', [
      groupId,
      i,
      assetIds[i],
    ]);
  }
}

export async function loadWatchGroups(db: SqlExecutor): Promise<WatchGroup[]> {
  const rows = await db.all<{ id: string; name: string; sort_order: number; collapsed: number }>(
    'SELECT id, name, sort_order, collapsed FROM watch_group ORDER BY sort_order, name',
  );
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    sortOrder: r.sort_order,
    collapsed: r.collapsed === 1,
  }));
}

export async function saveWatchGroup(db: SqlExecutor, g: WatchGroup): Promise<void> {
  await db.run(
    `INSERT INTO watch_group (id, name, sort_order, collapsed) VALUES (?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, sort_order = excluded.sort_order,
       collapsed = excluded.collapsed`,
    [g.id, g.name, g.sortOrder, g.collapsed ? 1 : 0],
  );
}

/** Removes a group; its instruments stay on the list, at the top. */
export async function deleteWatchGroup(db: SqlExecutor, id: string): Promise<void> {
  await db.run('UPDATE watchlist SET group_id = NULL WHERE group_id = ?', [id]);
  await db.run('DELETE FROM watch_group WHERE id = ?', [id]);
}

// ── Comparisons (Analiz › Karşılaştır) ────────────────────────────────────

/** Instruments the person added to the comparisons, beside the fixed benchmarks. */
export async function loadCompareAssets(db: SqlExecutor): Promise<string[]> {
  const rows = await db.all<{ asset_id: string }>(
    'SELECT asset_id FROM compare_asset ORDER BY sort_order, asset_id',
  );
  return rows.map((r) => r.asset_id);
}

export async function addCompareAsset(db: SqlExecutor, assetId: string): Promise<void> {
  await db.run(
    `INSERT OR IGNORE INTO compare_asset (asset_id, sort_order)
     VALUES (?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM compare_asset))`,
    [assetId],
  );
}

export async function removeCompareAsset(db: SqlExecutor, assetId: string): Promise<void> {
  await db.run('DELETE FROM compare_asset WHERE asset_id = ?', [assetId]);
}

/**
 * Each asset's splits (the source's and the person's SPLIT records), for showing stored
 * as-traded prices in today's units.
 */
export async function loadSplitMap(
  db: SqlExecutor,
  assetIds: readonly string[],
): Promise<Map<string, Split[]>> {
  if (assetIds.length === 0) return new Map();
  const reported = await loadSplits(db, assetIds);
  const recorded = await db.all<{ asset_id: string; ts: string; split_ratio: string | null }>(
    `SELECT asset_id, ts, split_ratio FROM txn
     WHERE type = 'SPLIT' AND asset_id IN (${placeholders(assetIds.length)})`,
    assetIds,
  );
  const out = new Map<string, Split[]>();
  for (const id of assetIds) {
    const splits = mergeSplits(
      recorded
        .filter((r) => r.asset_id === id)
        .map((r) => ({ date: trDay(r.ts), ratio: Number(r.split_ratio) })),
      reported
        .filter((r) => r.assetId === id)
        .map((r) => ({ date: r.date, ratio: Number(r.ratio) })),
    );
    if (splits.length) out.set(id, splits);
  }
  return out;
}
