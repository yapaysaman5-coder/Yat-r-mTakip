import { customCloses, type CustomTerms } from '@/domain';

import type { SqlDriver } from '../db/driver';
import { getAssets } from '../repo/assets';
import { upsertCloses } from '../repo/prices';
import type { StoredAsset } from '../types';
import { markDirty } from './market';

const EPS = 1e-12;

/** CUSTOM assets with terms: deposits, bills and bonds priced by hand. */
export async function listCustomAssets(db: SqlDriver): Promise<StoredAsset[]> {
  const rows = await db.all<{ id: string }>(
    "SELECT id FROM asset WHERE market = 'CUSTOM' AND meta_json IS NOT NULL",
  );
  if (rows.length === 0) return [];
  return [
    ...(
      await getAssets(
        db,
        rows.map((r) => r.id),
      )
    ).values(),
  ].filter((a) => a.terms);
}

/**
 * Writes the daily closes CUSTOM holdings' terms give, up to `today` (docs/01 §6.24): a
 * deposit's and a bill's accrued value, a bond's entered prices. Only what differs from the
 * stored closes is written; closes the terms no longer give are removed. The value series of
 * the portfolios holding them is redrawn from the first changed day.
 *
 * Returns the assets whose closes changed.
 */
export async function syncCustomPrices(db: SqlDriver, today: string): Promise<string[]> {
  const assets = await listCustomAssets(db);
  if (assets.length === 0) return [];
  return db.transaction(async (tx) => {
    const changed = new Map<string, string>();
    for (const a of assets) {
      const want = customCloses(a.terms as CustomTerms, '0000-01-01', today);
      const have = new Map(
        (
          await tx.all<{ date: string; close: number }>(
            'SELECT date, close FROM price_daily WHERE asset_id = ?',
            [a.id],
          )
        ).map((r) => [r.date, r.close]),
      );
      const wanted = new Set(want.map(([d]) => d));
      const stale = [...have.keys()].filter((d) => !wanted.has(d)).sort();
      const write = want.filter(([d, c]) => {
        const old = have.get(d);
        return old === undefined || Math.abs(old - c) > EPS;
      });
      if (stale.length === 0 && write.length === 0) continue;
      for (const d of stale) {
        await tx.run('DELETE FROM price_daily WHERE asset_id = ? AND date = ?', [a.id, d]);
      }
      await upsertCloses(
        tx,
        write.map(([d, c]) => [a.id, d, c] as const),
      );
      const first = [stale[0], write[0]?.[0]].filter((d): d is string => !!d).sort()[0];
      changed.set(a.id, first);
    }
    await markDirty(tx, changed);
    return [...changed.keys()];
  });
}
