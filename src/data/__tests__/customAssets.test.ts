import { describe, expect, it } from '@jest/globals';

import { withMark, type CustomTerms } from '@/domain';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { getAssets, upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { exportBackup, importBackup, parseBackup } from '../service/backup';
import { syncCustomPrices } from '../service/customAssets';
import { loadPortfolioData } from '../service/load';
import { heldNewsAssets } from '../service/news';
import { saveTransaction } from '../service/transactions';
import type { StoredAsset } from '../types';
import { buildPortfolioView } from '../view/portfolioView';

const deposit: StoredAsset = {
  id: 'CUSTOM:dep1',
  market: 'CUSTOM',
  symbol: 'MEVDUAT',
  name: 'Banka 32 gün',
  currency: 'TRY',
  terms: { kind: 'deposit', start: '2026-12-01', end: '2027-01-02', rate: '45', taxPct: '17.5' },
};
const bond: StoredAsset & { terms: Extract<CustomTerms, { kind: 'bond' }> } = {
  id: 'CUSTOM:bond1',
  market: 'CUSTOM',
  symbol: 'EUROBOND',
  name: 'Türkiye 2030 USD',
  currency: 'USD',
  terms: { kind: 'bond', end: '2030-02-01', marks: [['2026-12-01', '0.98']] },
};

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await insertPortfolio(db, {
    id: 'main',
    name: 'Ana Portföy',
    kind: 'user',
    sortOrder: 0,
    seriesDirtyFrom: null,
    createdAt: '2026-12-01T00:00:00Z',
  });
  await upsertAssets(
    db,
    [
      deposit,
      bond,
      { id: 'FX:USDTRY', market: 'FX', symbol: 'USD/TRY', name: 'Dolar', currency: 'TRY' },
    ],
    '2026-12-01T00:00:00Z',
  );
  await upsertCloses(db, [
    ['FX:USDTRY', '2026-12-01', 42],
    ['FX:USDTRY', '2026-12-17', 43],
  ]);
  const opts = { now: new Date('2026-12-17T12:00:00Z') };
  const save = (t: Parameters<typeof saveTransaction>[2]) => saveTransaction(db, 'main', t, opts);
  for (const t of [
    { type: 'DEPOSIT', amount: '200000' },
    { type: 'BUY', assetId: deposit.id, quantity: '100000', price: '1', fxRate: '1' },
    // 1.000 nominal for 980 dollars at 42.
    { type: 'BUY', assetId: bond.id, quantity: '1000', price: '0.98', fxRate: '42' },
  ] as const) {
    expect((await save({ id: '', ts: '2026-12-01T09:00:00Z', ...t })).ok).toBe(true);
  }
  return db;
}

const viewAt = async (db: Awaited<ReturnType<typeof setup>>, iso: string) =>
  buildPortfolioView((await loadPortfolioData(db, 'main', { now: new Date(iso) }))!);

describe('deposits and bonds in a portfolio', () => {
  it('values a deposit at its accrued net interest, flat after maturity', async () => {
    const db = await setup();
    let view = await viewAt(db, '2026-12-17T12:00:00Z');
    const dep = view.holdings.find((h) => h.assetId === deposit.id)!;
    expect(dep.market).toBe('fixed');
    // 16 days of 45 % on 100.000, 17,5 % withheld: 1.627,40 net so far.
    expect(dep.valueTRY).toBeCloseTo(101_627.4, 1);
    expect(dep.unrealizedTRY).toBeCloseTo(1_627.4, 1);
    // One day's interest is today's change.
    expect(dep.dailyChangeTRY).toBeCloseTo((100_000 * 45 * 0.825) / 36_500, 6);

    view = await viewAt(db, '2027-01-20T12:00:00Z');
    const later = view.holdings.find((h) => h.assetId === deposit.id)!;
    expect(later.valueTRY).toBeCloseTo(103_254.79, 1); // 32 days' net interest
    expect(later.dailyChangeTRY).toBe(0);
    expect(view.summary.allocation.fixed).toBeCloseTo(103_254.79 + 1000 * 0.98 * 43, 1);
  });

  it('values a bond at the last price entered, in its currency at the day’s rate', async () => {
    const db = await setup();
    let view = await viewAt(db, '2026-12-17T12:00:00Z');
    expect(view.holdings.find((h) => h.assetId === bond.id)!.valueTRY).toBeCloseTo(980 * 43, 6);

    await upsertAssets(
      db,
      [{ ...bond, terms: withMark(bond.terms, '2026-12-15', '1.01') }],
      '2026-12-17T00:00:00Z',
    );
    view = await viewAt(db, '2026-12-17T12:00:00Z');
    const b = view.holdings.find((h) => h.assetId === bond.id)!;
    expect(b.valueTRY).toBeCloseTo(1010 * 43, 6);
    // The value series was redrawn from the new price's day.
    const i = view.series.dates.indexOf('2026-12-15');
    const j = view.series.dates.indexOf('2026-12-14');
    expect(view.series.values[i] - view.series.values[j]).toBeGreaterThan(29 * 42 - 1);
  });

  it('keeps the terms when the asset is saved again without them', async () => {
    const db = await setup();
    const { terms: _t, ...bare } = deposit;
    await upsertAssets(db, [bare], '2026-12-18T00:00:00Z');
    expect((await getAssets(db, [deposit.id])).get(deposit.id)!.terms).toEqual(deposit.terms);
  });

  it('writes only what changed and nothing when nothing did', async () => {
    const db = await setup();
    expect((await syncCustomPrices(db, '2026-12-17')).sort()).toEqual([bond.id, deposit.id]);
    expect(await syncCustomPrices(db, '2026-12-17')).toEqual([]);
    expect(await syncCustomPrices(db, '2026-12-18')).toEqual([deposit.id]);
  });

  it('carries the terms through a backup, and the prices follow from them', async () => {
    const db = await setup();
    await viewAt(db, '2026-12-17T12:00:00Z');
    const text = JSON.stringify(await exportBackup(db));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.backup.assets.find((a) => a.id === deposit.id)!.terms).toEqual(deposit.terms);

    const fresh = openNodeDriver();
    await migrate(fresh);
    await importBackup(fresh, parsed.backup);
    await upsertCloses(fresh, [['FX:USDTRY', '2026-12-17', 43]]);
    const view = await viewAt(fresh, '2026-12-17T12:00:00Z');
    expect(view.holdings.find((h) => h.assetId === deposit.id)!.valueTRY).toBeCloseTo(101_627.4, 1);

    // Terms that do not hold up are refused.
    const bad = JSON.parse(text);
    bad.assets.find((a: StoredAsset) => a.id === deposit.id).terms.rate = 'x';
    expect(parseBackup(JSON.stringify(bad)).ok).toBe(false);
  });

  it('looks for no news about them', async () => {
    const db = await setup();
    expect((await heldNewsAssets(db)).map((a) => a.id)).not.toContain(deposit.id);
  });
});
