import { describe, expect, it } from '@jest/globals';

import type { Transaction } from '@/domain';

import type { SqlDriver } from '../db/driver';
import { migrate, schemaVersion } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { removeDemo } from '../demo/seed';
import { upsertAssets } from '../repo/assets';
import {
  addToWatchlist,
  removeFromWatchlist,
  saveSyncState,
  upsertQuotes,
  upsertSplits,
} from '../repo/market';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { refreshSeries } from '../service/series';
import { ensureStarterData, factoryReset } from '../service/starter';
import { saveTransaction } from '../service/transactions';

const NOW = new Date('2026-12-14T10:00:00Z');

/** Every table's schema and rows, in a stable order. */
async function dump(db: SqlDriver) {
  const tables = await db.all<{ name: string; sql: string }>(
    "SELECT name, sql FROM sqlite_master WHERE type IN ('table', 'index') AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const rows: Record<string, string[]> = {};
  for (const t of tables) {
    if (!t.sql?.startsWith('CREATE TABLE')) continue;
    rows[t.name] = (await db.all<Record<string, unknown>>(`SELECT * FROM "${t.name}"`))
      .map((r) => JSON.stringify(r))
      .sort();
  }
  return { version: await schemaVersion(db), schema: tables.map((t) => t.sql), rows };
}

async function fresh() {
  const db = openNodeDriver();
  await migrate(db);
  await ensureStarterData(db, NOW);
  return db;
}

describe('Her şeyi sıfırla', () => {
  it('brings a used database back to exactly a fresh install', async () => {
    const expected = await dump(await fresh());

    const db = await fresh();
    // A year of use: own records, another portfolio, prices, quotes, splits, factors,
    // a changed watchlist, cached daily values, the example portfolio removed.
    await upsertAssets(
      db,
      [{ id: 'BIST:AAA', symbol: 'AAA', market: 'BIST', currency: 'TRY' }],
      NOW.toISOString(),
    );
    await upsertCloses(db, [
      ['BIST:AAA', '2026-12-01', 10],
      ['BIST:AAA', '2026-12-14', 12],
      ['FACTOR:Mkt-RF', '2026-11-30', 0.004],
    ]);
    const buy: Transaction = {
      id: '',
      type: 'BUY',
      ts: '2026-12-01T09:00:00Z',
      assetId: 'BIST:AAA',
      quantity: '100',
      price: '10',
    };
    expect((await saveTransaction(db, 'main', buy, { now: NOW })).ok).toBe(true);
    await insertPortfolio(db, {
      id: 'p2',
      name: 'Emeklilik',
      kind: 'user',
      sortOrder: 2,
      seriesDirtyFrom: null,
      createdAt: NOW.toISOString(),
    });
    await refreshSeries(db, 'main', { today: '2026-12-14' });
    await upsertQuotes(db, [
      {
        assetId: 'BIST:AAA',
        price: 12,
        prevClose: 11,
        time: NOW.getTime(),
        source: 'yahoo',
        delayMinutes: 15,
        endOfDay: false,
        fetchedAt: NOW.getTime(),
      },
    ]);
    await saveSyncState(db, {
      assetId: 'BIST:AAA',
      firstDate: '2026-12-01',
      lastDate: '2026-12-14',
      source: 'yahoo',
      syncedAt: NOW.getTime(),
      error: null,
    });
    await upsertSplits(db, 'BIST:AAA', [{ date: '2026-12-10', ratio: '2' }], 'yahoo');
    await addToWatchlist(db, 'BIST:AAA');
    await removeFromWatchlist(db, 'INDEX:XU100');
    await removeDemo(db);
    expect(await dump(db)).not.toEqual(expected);

    await factoryReset(db, NOW);
    expect(await dump(db)).toEqual(expected);
  });

  it('works on an empty and on an already fresh database', async () => {
    const expected = await dump(await fresh());
    const empty = openNodeDriver();
    await factoryReset(empty, NOW);
    expect(await dump(empty)).toEqual(expected);
    const db = await fresh();
    await factoryReset(db, NOW);
    expect(await dump(db)).toEqual(expected);
  });
});
