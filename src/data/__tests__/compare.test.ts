import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { upsertAssets } from '../repo/assets';
import { addCompareAsset, loadCompareAssets, removeCompareAsset } from '../repo/market';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { loadPortfolioData } from '../service/load';
import { marketNeeds } from '../service/market';
import { saveTransaction } from '../service/transactions';
import { buildAnalysis, periodBounds, returnPath, type ComparedSeries } from '../view/analysisView';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2026-06-15T12:00:00Z');

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await insertPortfolio(db, {
    id: 'p',
    name: 'Ana',
    kind: 'user',
    sortOrder: 0,
    seriesDirtyFrom: null,
    createdAt: NOW.toISOString(),
  });
  await upsertAssets(
    db,
    [{ id: 'BIST:AAA', symbol: 'AAA', market: 'BIST', currency: 'TRY' }],
    NOW.toISOString(),
  );
  await upsertCloses(db, [
    ['BIST:AAA', '2026-01-05', 100],
    ['BIST:AAA', '2026-03-02', 130],
    // An added comparison in dollars, and the rate.
    ['CRYPTO:SOL', '2026-01-02', 100],
    ['CRYPTO:SOL', '2026-03-02', 150],
    ['FX:USDTRY', '2026-01-02', 40],
    ['FX:USDTRY', '2026-03-02', 44],
  ]);
  await saveTransaction(
    db,
    'p',
    { id: '', type: 'DEPOSIT', ts: '2026-01-05T09:00:00Z', amount: '10000' },
    { now: NOW },
  );
  await saveTransaction(
    db,
    'p',
    {
      id: '',
      type: 'BUY',
      ts: '2026-01-05T09:00:00Z',
      assetId: 'BIST:AAA',
      quantity: '100',
      price: '100',
    },
    { now: NOW },
  );
  return db;
}

describe('instruments added to the comparisons', () => {
  it('are kept in order, once each', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await addCompareAsset(db, 'CRYPTO:SOL');
    await addCompareAsset(db, 'US:NVDA');
    await addCompareAsset(db, 'CRYPTO:SOL');
    expect(await loadCompareAssets(db)).toEqual(['CRYPTO:SOL', 'US:NVDA']);
    await removeCompareAsset(db, 'CRYPTO:SOL');
    expect(await loadCompareAssets(db)).toEqual(['US:NVDA']);
  });

  it('become a line in TL, replayed like a benchmark, with history from the first record', async () => {
    const db = await setup();
    await addCompareAsset(db, 'CRYPTO:SOL');
    const needs = await marketNeeds(db, NOW);
    expect(needs.historyFrom.get('CRYPTO:SOL')).toBe('2026-01-05');

    const view = buildPortfolioView((await loadPortfolioData(db, 'p', { now: NOW }))!);
    const sol = view.data.benchmarks.find((b) => b.key === 'CRYPTO:SOL')!;
    expect(sol.name).toBe('Solana');
    const day = (d: string) => view.series.dates.indexOf(d);
    expect(sol.prices[day('2026-01-05')]).toBe(4000); // $100 × 40
    expect(sol.prices[day('2026-03-02')]).toBe(6600); // $150 × 44

    const analysis = buildAnalysis(view);
    const line = analysis.series.find((s) => s.key === 'CRYPTO:SOL')!;
    // ₺10.000 put in on the first day: 2,5 SOL-in-TL units, worth ₺16.500 on 02.03.
    expect(line.values[day('2026-03-02')]).toBeCloseTo(16_500, 6);
  });
});

describe('periods to compare over', () => {
  const a = {
    dates: ['2026-01-05', '2026-01-06', '2026-01-07', '2026-01-08'],
    periodStart: { '1G': 2, '1H': 0, '1A': 0, '3A': 0, '6A': 0, YB: 0, '1Y': 0, Tümü: 0 },
    periodInception: {
      '1G': false,
      '1H': true,
      '1A': true,
      '3A': true,
      '6A': true,
      YB: true,
      '1Y': true,
      Tümü: true,
    },
  };

  it('a template uses its start; a chosen day starts at the first day on or after it', () => {
    expect(periodBounds(a, { kind: 'preset', period: '1G' })).toEqual({
      start: 2,
      inception: false,
    });
    expect(periodBounds(a, { kind: 'since', day: '2026-01-06' })).toEqual({
      start: 1,
      inception: false,
    });
    expect(periodBounds(a, { kind: 'since', day: '2025-12-01' })).toEqual({
      start: 0,
      inception: true,
    });
    expect(periodBounds(a, { kind: 'since', day: '2027-01-01' })).toEqual({
      start: 3,
      inception: false,
    });
  });

  it('a line’s return starts from the period: the portfolio from 1 at its first record', () => {
    const me: ComparedSeries = {
      key: 'me',
      name: 'P',
      values: [],
      prices: [1.1, 1.21, 1.331],
      netInvested: [],
      shortfall: 0,
    };
    const gold: ComparedSeries = {
      key: 'gold',
      name: 'G',
      values: [],
      prices: [10, 11, 9],
      netInvested: [],
      shortfall: 0,
    };
    const close = (xs: number[]) => xs.map((x) => Math.round(x * 1e9) / 1e9);
    expect(close(returnPath(me, 0, true))).toEqual([0.1, 0.21, 0.331]);
    expect(close(returnPath(me, 1, false))).toEqual([0, 0.1]);
    expect(close(returnPath(gold, 0, true))).toEqual([0, 0.1, -0.1]);
  });
});
