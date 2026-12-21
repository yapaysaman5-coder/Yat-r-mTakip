import type { StateStorage } from 'zustand/middleware';

import type { SqlExecutor } from '../db/driver';
import { coingeckoIdWithoutBinance } from '../market/instruments';
import type { Http } from '../market/types';
import { discoverVenues } from '../market/venues';

/**
 * Finds the exchanges for the coins priced without Binance (docs/03-TEKNIK-MIMARI.md §6.9)
 * and, for a coin whose first exchange changed, forgets the stored range so its history is
 * downloaded again with that exchange's candles. True when something changed (the
 * instruments then list new sources).
 */
export async function refreshCryptoVenues(
  db: SqlExecutor,
  assetIds: Iterable<string>,
  http: Http,
  storage: StateStorage | null,
  now = Date.now(),
): Promise<boolean> {
  const byCoin = new Map<string, string[]>();
  for (const id of assetIds) {
    const coin = coingeckoIdWithoutBinance(id);
    if (coin) byCoin.set(coin, [...(byCoin.get(coin) ?? []), id]);
  }
  if (byCoin.size === 0) return false;
  const changed = await discoverVenues(byCoin.keys(), http, storage, now);
  for (const coin of changed) {
    for (const assetId of byCoin.get(coin) ?? []) {
      await db.run('UPDATE price_sync SET first_date = NULL, last_date = NULL WHERE asset_id = ?', [
        assetId,
      ]);
    }
  }
  return changed.length > 0;
}
