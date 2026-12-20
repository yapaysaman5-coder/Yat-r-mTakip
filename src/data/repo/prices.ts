import { insertMany, placeholders, type SqlExecutor } from '../db/driver';
import type { DailyClose } from '../market/types';
import type { CloseHistory } from '../types';

/**
 * Writes a day's price so far (a live quote, a trade's own price, an illustrative series).
 * A stored open stays; a stored high and low widen to take the new close in.
 */
export async function upsertCloses(
  db: SqlExecutor,
  rows: readonly (readonly [assetId: string, date: string, close: number])[],
): Promise<void> {
  await insertMany(db, 'price_daily', ['asset_id', 'date', 'close'], rows, {
    onConflict: `ON CONFLICT (asset_id, date) DO UPDATE SET
      close = excluded.close,
      high = MAX(high, excluded.close),
      low = MIN(low, excluded.close)`,
  });
}

/**
 * Writes whole days as a source reports them: the close with the day's open, high and low,
 * or without them (the source does not give them), replacing what was stored for that day.
 */
export async function upsertDays(
  db: SqlExecutor,
  assetId: string,
  days: readonly DailyClose[],
): Promise<void> {
  await insertMany(
    db,
    'price_daily',
    ['asset_id', 'date', 'close', 'open', 'high', 'low'],
    days.map((d) => [assetId, d.date, d.close, d.open ?? null, d.high ?? null, d.low ?? null]),
    { orReplace: true },
  );
}

/** An asset's stored days from `from` (inclusive) on, oldest first, with what is known of each. */
export async function loadDays(
  db: SqlExecutor,
  assetId: string,
  from = '0000-00-00',
): Promise<DailyClose[]> {
  const rows = await db.all<{
    date: string;
    close: number;
    open: number | null;
    high: number | null;
    low: number | null;
  }>(
    'SELECT date, close, open, high, low FROM price_daily WHERE asset_id = ? AND date >= ? ORDER BY date',
    [assetId, from],
  );
  return rows.map((r) => {
    const d: DailyClose = { date: r.date, close: r.close };
    if (r.open !== null) d.open = r.open;
    if (r.high !== null) d.high = r.high;
    if (r.low !== null) d.low = r.low;
    return d;
  });
}

/**
 * Closes from `from` (inclusive) on, plus the last close before `from` for each asset, so a
 * series that starts at `from` can carry the previous close into its first days.
 */
export async function loadCloses(
  db: SqlExecutor,
  assetIds: readonly string[],
  from?: string,
): Promise<CloseHistory> {
  const out: CloseHistory = Object.fromEntries(assetIds.map((id) => [id, {}]));
  if (assetIds.length === 0) return out;
  const ids = placeholders(assetIds.length);
  const rows = from
    ? await db.all<{ asset_id: string; date: string; close: number }>(
        `SELECT asset_id, date, close FROM price_daily WHERE asset_id IN (${ids}) AND date >= ?
         UNION ALL
         SELECT p.asset_id, p.date, p.close FROM price_daily p
         JOIN (SELECT asset_id, MAX(date) AS d FROM price_daily
               WHERE asset_id IN (${ids}) AND date < ? GROUP BY asset_id) m
           ON p.asset_id = m.asset_id AND p.date = m.d`,
        [...assetIds, from, ...assetIds, from],
      )
    : await db.all<{ asset_id: string; date: string; close: number }>(
        `SELECT asset_id, date, close FROM price_daily WHERE asset_id IN (${ids})`,
        [...assetIds],
      );
  for (const r of rows) out[r.asset_id][r.date] = r.close;
  return out;
}

/** The last `n` closes of each asset, oldest first. */
export async function latestCloses(
  db: SqlExecutor,
  assetIds: readonly string[],
  n: number,
): Promise<Record<string, { date: string; close: number }[]>> {
  const out: Record<string, { date: string; close: number }[]> = Object.fromEntries(
    assetIds.map((id) => [id, []]),
  );
  if (assetIds.length === 0) return out;
  const rows = await db.all<{ asset_id: string; date: string; close: number }>(
    `SELECT asset_id, date, close FROM (
       SELECT asset_id, date, close,
              ROW_NUMBER() OVER (PARTITION BY asset_id ORDER BY date DESC) AS rn
       FROM price_daily WHERE asset_id IN (${placeholders(assetIds.length)})
     ) WHERE rn <= ? ORDER BY asset_id, date`,
    [...assetIds, n],
  );
  for (const r of rows) out[r.asset_id].push({ date: r.date, close: r.close });
  return out;
}

export async function deleteCloses(db: SqlExecutor, idPrefix: string): Promise<void> {
  await db.run('DELETE FROM price_daily WHERE asset_id LIKE ?', [`${idPrefix}%`]);
}

export async function countCloses(db: SqlExecutor): Promise<number> {
  const row = await db.first<{ n: number }>('SELECT COUNT(*) AS n FROM price_daily');
  return row?.n ?? 0;
}
