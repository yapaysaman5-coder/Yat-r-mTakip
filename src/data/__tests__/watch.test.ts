import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import {
  deleteWatchGroup,
  loadWatchEntries,
  loadWatchGroups,
  loadWatchlist,
  saveWatchGroup,
  setWatchMark,
} from '../repo/market';
import { upsertCloses } from '../repo/prices';
import { marketNeeds } from '../service/market';
import { moveWatch, priceAt, priceWatchMarks, watch } from '../service/watch';

const NOW = Date.parse('2026-12-22T09:00:00Z'); // 12:00 in Istanbul

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await db.run('DELETE FROM watchlist');
  return db;
}

describe('the watchlist (İzleme)', () => {
  it('keeps the starter list of a new phone, unmarked and ungrouped', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const entries = await loadWatchEntries(db);
    expect(entries.map((e) => e.assetId).slice(0, 3)).toEqual([
      'INDEX:XU100',
      'FX:USDTRY',
      'FX:EURTRY',
    ]);
    expect(entries.every((e) => e.groupId === null && e.addedAt === null)).toBe(true);
  });

  it('marks the moment and price an instrument is put on the list', async () => {
    const db = await setup();
    await upsertCloses(db, [
      ['CRYPTO:SOL', '2026-12-19', 182],
      ['CRYPTO:SOL', '2026-12-21', 190],
    ]);
    await watch(db, 'CRYPTO:SOL', null, NOW);
    const [e] = await loadWatchEntries(db);
    // No quote today: the last close before.
    expect(e).toEqual({
      assetId: 'CRYPTO:SOL',
      groupId: null,
      sortOrder: 0,
      addedAt: NOW,
      addedPrice: 190,
    });
    // Added again: stays as it was.
    await watch(db, 'CRYPTO:SOL', null, NOW + 86_400_000);
    expect((await loadWatchEntries(db))[0].addedAt).toBe(NOW);
  });

  it('prices a mark set before the first price arrived, and a dragged one', async () => {
    const db = await setup();
    await watch(db, 'US:NVDA', null, NOW);
    expect((await loadWatchEntries(db))[0].addedPrice).toBeNull();
    expect(await priceWatchMarks(db)).toBe(false);
    await upsertCloses(db, [['US:NVDA', '2026-12-18', 141.5]]);
    expect(await priceWatchMarks(db)).toBe(true);
    expect((await loadWatchEntries(db))[0].addedPrice).toBe(141.5);

    const earlier = Date.parse('2026-11-03T15:00:00Z');
    await setWatchMark(db, 'US:NVDA', earlier, 128);
    expect((await loadWatchEntries(db))[0]).toMatchObject({ addedAt: earlier, addedPrice: 128 });
    // Before the history starts: its first close.
    expect(await priceAt(db, 'US:NVDA', Date.parse('2026-01-02T12:00:00Z'))).toBe(141.5);
  });

  it('keeps groups in order; the ungrouped come first; a deleted group frees its instruments', async () => {
    const db = await setup();
    await saveWatchGroup(db, { id: 'b', name: 'Bankalar', sortOrder: 1, collapsed: false });
    await saveWatchGroup(db, { id: 'a', name: 'Altcoinler', sortOrder: 0, collapsed: true });
    await watch(db, 'BIST:AKBNK', 'b', NOW);
    await watch(db, 'CRYPTO:SOL', 'a', NOW);
    await watch(db, 'BIST:GARAN', 'b', NOW);
    await watch(db, 'FX:USDTRY', null, NOW);
    expect(await loadWatchlist(db)).toEqual([
      'FX:USDTRY',
      'CRYPTO:SOL',
      'BIST:AKBNK',
      'BIST:GARAN',
    ]);
    expect((await loadWatchGroups(db)).map((g) => [g.name, g.collapsed])).toEqual([
      ['Altcoinler', true],
      ['Bankalar', false],
    ]);

    // Move GARAN to the top of Bankalar, then SOL into Bankalar's end.
    await moveWatch(db, 'BIST:GARAN', 'b', 0);
    await moveWatch(db, 'CRYPTO:SOL', 'b', 99);
    expect(await loadWatchlist(db)).toEqual([
      'FX:USDTRY',
      'BIST:GARAN',
      'BIST:AKBNK',
      'CRYPTO:SOL',
    ]);

    await deleteWatchGroup(db, 'b');
    const entries = await loadWatchEntries(db);
    expect(entries.every((e) => e.groupId === null)).toBe(true);
    expect(await loadWatchGroups(db)).toEqual([
      { id: 'a', name: 'Altcoinler', sortOrder: 0, collapsed: true },
    ]);
  });

  it('downloads a year of history, and from before the mark when it is older', async () => {
    const db = await setup();
    await watch(db, 'CRYPTO:SOL', null, NOW);
    await setWatchMark(db, 'CRYPTO:SOL', Date.parse('2025-06-10T12:00:00Z'), 150);
    const needs = await marketNeeds(db, new Date(NOW));
    expect(needs.historyFrom.get('CRYPTO:SOL')).toBe('2025-05-11');
    expect(needs.live).toContain('CRYPTO:SOL');
  });
});
