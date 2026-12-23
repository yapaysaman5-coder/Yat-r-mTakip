import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { instrumentFor } from '../market/instruments';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { loadPortfolioData } from '../service/load';
import { saveTransaction } from '../service/transactions';
import { exposureOf, fxBaseOf, holdingMarketOf, unitDecimals, unitWord } from '../view/assetKind';
import { transactionsCsv } from '../view/csv';
import { distribution, sectorOf } from '../view/insightsView';
import { DEFAULT_PLAN, planCheck } from '../view/planView';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2026-11-09T13:00:00Z');

describe('what kind of asset', () => {
  it('words and groups döviz like the currency it holds', () => {
    const usd = instrumentFor('FX:USDTRY')!;
    const eur = instrumentFor('FX:EURTRY')!;
    expect(holdingMarketOf('FX')).toBe('fx');
    // Gold, silver and the coins are a class of their own: Altın.
    expect(holdingMarketOf('COMMODITY')).toBe('gold');
    expect(unitWord(instrumentFor('COMMODITY:GAU')!)).toBe('gram');
    expect(unitWord(instrumentFor('COMMODITY:CEYREK')!)).toBe('adet');
    expect(sectorOf('ÇEYREK', 'gold')).toBe('Altın ve gümüş');
    expect(fxBaseOf(usd)).toBe('USD');
    expect(fxBaseOf(eur)).toBe('EUR');
    expect(fxBaseOf({ market: 'FX', symbol: 'USD/TL' })).toBe('USD'); // the example's dollar
    expect(fxBaseOf({ market: 'BIST', symbol: 'USDTR' })).toBeNull();
    expect(exposureOf(usd)).toBe('USD');
    expect(exposureOf({ market: 'BIST', symbol: 'THYAO', currency: 'TRY' })).toBe('TRY');
    expect(exposureOf({ market: 'US', symbol: 'AAPL', currency: 'USD' })).toBe('USD');
    expect(unitWord(usd)).toBe('USD');
    expect(unitWord({ market: 'CRYPTO', symbol: 'BTC' })).toBe('BTC');
    expect(unitWord({ market: 'FUND', symbol: 'AE2' })).toBe('pay');
    expect(unitWord({ market: 'BIST', symbol: 'THYAO' })).toBe('adet');
    expect([unitDecimals('BIST'), unitDecimals('FX'), unitDecimals('CRYPTO')]).toEqual([0, 2, 8]);
    expect(sectorOf('USD/TRY', 'fx')).toBe('Döviz');
  });
});

describe('holding dollars and euros', () => {
  async function setup() {
    const db = openNodeDriver();
    await migrate(db);
    await insertPortfolio(db, {
      id: 'main',
      name: 'Ana Portföy',
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: NOW.toISOString(),
    });
    const stamp = NOW.toISOString();
    await upsertAssets(
      db,
      ['FX:USDTRY', 'FX:EURTRY'].map((id) => {
        const i = instrumentFor(id)!;
        return { id, symbol: i.symbol, name: i.name, market: i.market, currency: i.currency };
      }),
      stamp,
    );
    await upsertCloses(db, [
      ['FX:USDTRY', '2026-11-02', 40],
      ['FX:USDTRY', '2026-11-05', 43],
      ['FX:USDTRY', '2026-11-09', 42],
      ['FX:EURTRY', '2026-11-02', 46],
      ['FX:EURTRY', '2026-11-09', 48],
    ]);
    const opts = { now: NOW };
    const save = (t: Parameters<typeof saveTransaction>[2]) => saveTransaction(db, 'main', t, opts);
    expect(
      (await save({ id: '', type: 'DEPOSIT', ts: '2026-11-02T07:00:00Z', amount: '100000' })).ok,
    ).toBe(true);
    // 1.000 dollars at 40, 500 euros at 46, then 400 dollars sold at 43.
    for (const t of [
      { assetId: 'FX:USDTRY', type: 'BUY', quantity: '1000', price: '40' },
      { assetId: 'FX:EURTRY', type: 'BUY', quantity: '500', price: '46' },
    ] as const) {
      expect((await save({ id: '', ts: '2026-11-02T09:00:00Z', ...t })).ok).toBe(true);
    }
    expect(
      (
        await save({
          id: '',
          type: 'SELL',
          ts: '2026-11-05T09:00:00Z',
          assetId: 'FX:USDTRY',
          quantity: '400',
          price: '43',
        })
      ).ok,
    ).toBe(true);
    return buildPortfolioView((await loadPortfolioData(db, 'main', { now: NOW }))!);
  }

  it('values them at the rate, with cost, profit and a class of their own', async () => {
    const view = await setup();
    const usd = view.holdings.find((h) => h.assetId === 'FX:USDTRY')!;
    expect(usd).toMatchObject({ market: 'fx', currency: 'TRY', exposure: 'USD', quantity: 600 });
    expect(usd.price).toBe(42);
    expect(usd.valueTRY).toBeCloseTo(600 * 42, 9);
    expect(usd.avgCost).toBeCloseTo(40, 9); // the average rate paid
    expect(usd.unrealizedTRY).toBeCloseTo(600 * 2, 9);
    expect(usd.realizedTRY).toBeCloseTo(400 * 3, 9);
    const eur = view.holdings.find((h) => h.assetId === 'FX:EURTRY')!;
    expect(eur.exposure).toBe('EUR');
    expect(eur.valueTRY).toBeCloseTo(500 * 48, 9);

    expect(view.summary.allocation.fx).toBeCloseTo(600 * 42 + 500 * 48, 9);
    // Cash: 100.000 − 40.000 − 23.000 + 17.200.
    expect(view.summary.cash).toBeCloseTo(54_200, 9);
    expect(view.summary.totalValue).toBeCloseTo(54_200 + 25_200 + 24_000, 9);
  });

  it('counts them in the currency held, in the plan and in the export', async () => {
    const view = await setup();
    const d = distribution(view);
    expect(d.byMarket.map((s) => s.key)).toEqual(['cash', 'fx']);
    const ccy = Object.fromEntries(d.byCurrency.map((s) => [s.key, s.value]));
    expect(ccy.USD).toBeCloseTo(25_200, 9);
    expect(ccy.EUR).toBeCloseTo(24_000, 9);
    expect(ccy.TRY).toBeCloseTo(54_200, 9);
    expect(d.bySector.find((s) => s.key === 'Döviz')?.value).toBeCloseTo(49_200, 9);

    // A plan written before döviz existed has no target for it: all of it is drift.
    const { fx: _, ...older } = DEFAULT_PLAN('2026-11-01').targets;
    const c = planCheck(
      view,
      { ...DEFAULT_PLAN('2026-11-01'), targets: older },
      {
        today: '2026-11-09',
      },
    );
    const row = c.rows.find((r) => r.key === 'fx')!;
    expect(row.value).toBeCloseTo(49_200, 9);
    expect(row.target).toBe(0);
    expect(row.weight).toBeCloseTo(49_200 / view.summary.totalValue, 9);

    expect(
      transactionsCsv(view)
        .split('\n')
        .some((l: string) => l.includes('USD/TRY') && l.includes('Döviz')),
    ).toBe(true);
  });
});
