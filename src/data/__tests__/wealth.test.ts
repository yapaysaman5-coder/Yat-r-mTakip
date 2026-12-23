import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { deleteWealth, loadWealth, saveWealth, type WealthItem } from '../repo/wealth';
import { exportBackup, importBackup, parseBackup } from '../service/backup';
import { saveTransaction } from '../service/transactions';
import { netWorth, wealthTotals } from '../service/wealth';

const NOW = new Date('2026-12-23T12:00:00Z');
const item = (over: Partial<WealthItem>): WealthItem => ({
  id: 'w1',
  kind: 'property',
  name: 'Ev',
  value: '5000000',
  currency: 'TRY',
  sortOrder: 0,
  updatedAt: NOW.toISOString(),
  createdAt: NOW.toISOString(),
  ...over,
});

describe('other wealth', () => {
  it('adds what is owned, takes off what is owed, at the day’s rates', () => {
    const t = wealthTotals(
      [
        item({}),
        item({ id: 'w2', kind: 'vehicle', value: '20000', currency: 'USD' }),
        item({ id: 'w3', kind: 'debt', value: '1200000' }),
        item({ id: 'w4', kind: 'receivable', value: '1000', currency: 'EUR' }),
      ],
      { USD: 42 },
    );
    expect(t.other).toBe(5_000_000 + 20_000 * 42);
    expect(t.debts).toBe(1_200_000);
    // No euro rate yet: left out, and said so.
    expect(t.unpriced.map((w) => w.id)).toEqual(['w4']);
  });

  it('sums every own portfolio at today’s value, without the example', async () => {
    const db = openNodeDriver();
    await migrate(db);
    for (const [id, kind] of [
      ['a', 'user'],
      ['b', 'user'],
      ['demo', 'demo'],
    ] as const) {
      await insertPortfolio(db, {
        id,
        name: id,
        kind,
        sortOrder: 0,
        seriesDirtyFrom: null,
        createdAt: NOW.toISOString(),
      });
    }
    await upsertAssets(
      db,
      [{ id: 'BIST:THYAO', market: 'BIST', symbol: 'THYAO', currency: 'TRY' }],
      NOW.toISOString(),
    );
    await upsertCloses(db, [
      ['BIST:THYAO', '2026-12-01', 300],
      ['BIST:THYAO', '2026-12-23', 320],
      ['FX:USDTRY', '2026-12-23', 42.5],
    ]);
    const opts = { now: NOW };
    const t = { id: '', ts: '2026-12-01T09:00:00Z' };
    await saveTransaction(db, 'a', { ...t, type: 'DEPOSIT', amount: '50000' }, opts);
    await saveTransaction(
      db,
      'a',
      { ...t, type: 'BUY', assetId: 'BIST:THYAO', quantity: '100', price: '300' },
      opts,
    );
    await saveTransaction(db, 'b', { ...t, type: 'DEPOSIT', amount: '10000' }, opts);
    await saveTransaction(db, 'demo', { ...t, type: 'DEPOSIT', amount: '999999' }, opts);
    await saveWealth(db, item({}));
    await saveWealth(
      db,
      item({
        id: 'car',
        kind: 'vehicle',
        value: '10000',
        currency: 'USD',
        createdAt: '2026-12-23T13:00:00Z',
      }),
    );
    await saveWealth(db, item({ id: 'loan', kind: 'debt', value: '800000' }));

    const n = await netWorth(db, { today: '2026-12-23' });
    // a: 20.000 cash + 100 × 320; b: 10.000 cash.
    expect(n.portfolios).toEqual([
      { id: 'a', name: 'a', value: 52_000 },
      { id: 'b', name: 'b', value: 10_000 },
    ]);
    expect(n.portfoliosTotal).toBe(62_000);
    expect(n.other).toBe(5_000_000 + 425_000);
    expect(n.debts).toBe(800_000);
    expect(n.total).toBe(62_000 + 5_425_000 - 800_000);

    await deleteWealth(db, 'loan');
    expect((await loadWealth(db)).map((w) => w.id)).toEqual(['w1', 'car']);
  });

  it('goes into the backup and comes back; a malformed item is refused', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await saveWealth(db, item({ note: 'tapu değeri' }));
    const text = JSON.stringify(await exportBackup(db, { now: NOW }));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const fresh = openNodeDriver();
    await migrate(fresh);
    await saveWealth(fresh, item({ id: 'old', name: 'Eski' }));
    await importBackup(fresh, parsed.backup, { now: NOW });
    expect(await loadWealth(fresh)).toEqual([item({ note: 'tapu değeri' })]);

    const bad = JSON.parse(text);
    bad.wealth[0].kind = 'yacht';
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
    bad.wealth[0].kind = 'debt';
    bad.wealth[0].value = '-5';
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });
});
