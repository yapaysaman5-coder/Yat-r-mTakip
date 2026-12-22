import { trDay } from '@/domain';

import type { SqlExecutor } from '../db/driver';
import {
  addToWatchlist,
  arrangeWatchlist,
  loadQuotes,
  loadWatchEntries,
  setWatchMark,
  type WatchEntry,
} from '../repo/market';

/**
 * İzleme (docs/01-PROJE-DOKUMANI.md §6.19): the watchlist, its groups and the mark each
 * instrument gets on its chart, the moment and price it was put on the list.
 */

/**
 * The instrument's price at a moment, in its own currency: the live price for today, else
 * the close of that Istanbul day (or the last one before it, or the first one after it when
 * the history starts later). null when nothing is stored yet.
 */
export async function priceAt(db: SqlExecutor, assetId: string, t: number): Promise<number | null> {
  const day = trDay(t);
  if (day === trDay(Date.now())) {
    const q = (await loadQuotes(db, [assetId])).get(assetId);
    if (q) return q.price;
  }
  const before = await db.first<{ close: number }>(
    'SELECT close FROM price_daily WHERE asset_id = ? AND date <= ? ORDER BY date DESC LIMIT 1',
    [assetId, day],
  );
  if (before) return before.close;
  const after = await db.first<{ close: number }>(
    'SELECT close FROM price_daily WHERE asset_id = ? AND date > ? ORDER BY date LIMIT 1',
    [assetId, day],
  );
  return after?.close ?? null;
}

/** Puts an instrument on the list now, marked at its price if one is stored. */
export async function watch(
  db: SqlExecutor,
  assetId: string,
  groupId: string | null = null,
  now = Date.now(),
): Promise<void> {
  await addToWatchlist(db, assetId, {
    groupId,
    addedAt: now,
    addedPrice: await priceAt(db, assetId, now),
  });
}

/**
 * Prices the marks that were set before any price was stored (a new instrument's history
 * arrives a moment after it is added). Returns whether any was priced.
 */
export async function priceWatchMarks(db: SqlExecutor): Promise<boolean> {
  let changed = false;
  for (const e of await loadWatchEntries(db)) {
    if (e.addedAt === null || e.addedPrice !== null) continue;
    const p = await priceAt(db, e.assetId, e.addedAt);
    if (p === null) continue;
    await setWatchMark(db, e.assetId, e.addedAt, p);
    changed = true;
  }
  return changed;
}

/**
 * Moves an instrument to `groupId` (null: the top), at `index` among that group's
 * instruments (the end when past it).
 */
export async function moveWatch(
  db: SqlExecutor,
  assetId: string,
  groupId: string | null,
  index: number,
): Promise<void> {
  const entries = await loadWatchEntries(db);
  const others = entries
    .filter((e) => e.groupId === groupId && e.assetId !== assetId)
    .map((e) => e.assetId);
  const at = Math.max(0, Math.min(index, others.length));
  await arrangeWatchlist(db, groupId, [...others.slice(0, at), assetId, ...others.slice(at)]);
}

/** The instruments of one group in order (null: the top). */
export const inGroup = (entries: readonly WatchEntry[], groupId: string | null) =>
  entries.filter((e) => e.groupId === groupId);
