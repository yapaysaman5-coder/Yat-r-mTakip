import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { loadPortfolioData } from '../service/load';
import { saveTransaction } from '../service/transactions';
import { dollarRates, inDollars } from '../view/dollarView';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2026-11-09T13:00:00Z');

/**
 * 100.000 TL in at 40 (2.500 dollars). 500 THYAO at 100 and 10 AAPL at $100 (rate 40).
 * 200 THYAO sold at 110 when the dollar is 45: a lira profit, a dollar loss.
 * Today the dollar is 50, THYAO 120, AAPL $110.
 */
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
  await upsertAssets(
    db,
    [
      { id: 'FX:USDTRY', symbol: 'USD/TRY', name: 'Dolar', market: 'FX', currency: 'TRY' },
      {
        id: 'BIST:THYAO',
        symbol: 'THYAO',
        name: 'Türk Hava Yolları',
        market: 'BIST',
        currency: 'TRY',
      },
      { id: 'US:AAPL', symbol: 'AAPL', name: 'Apple', market: 'US', currency: 'USD' },
    ],
    NOW.toISOString(),
  );
  await upsertCloses(db, [
    ['FX:USDTRY', '2026-11-02', 40],
    ['FX:USDTRY', '2026-11-05', 45],
    ['FX:USDTRY', '2026-11-09', 50],
    ['BIST:THYAO', '2026-11-02', 100],
    ['BIST:THYAO', '2026-11-05', 110],
    ['BIST:THYAO', '2026-11-09', 120],
    ['US:AAPL', '2026-11-02', 100],
    ['US:AAPL', '2026-11-09', 110],
  ]);
  const save = async (t: Parameters<typeof saveTransaction>[2]) =>
    expect((await saveTransaction(db, 'main', t, { now: NOW })).ok).toBe(true);
  await save({ id: '', type: 'DEPOSIT', ts: '2026-11-02T07:00:00Z', amount: '100000' });
  await save({
    id: '',
    type: 'BUY',
    ts: '2026-11-02T09:00:00Z',
    assetId: 'BIST:THYAO',
    quantity: '500',
    price: '100',
  });
  await save({
    id: '',
    type: 'BUY',
    ts: '2026-11-02T15:00:00Z',
    assetId: 'US:AAPL',
    quantity: '10',
    price: '100',
    fxRate: '40',
  });
  await save({
    id: '',
    type: 'SELL',
    ts: '2026-11-05T09:00:00Z',
    assetId: 'BIST:THYAO',
    quantity: '200',
    price: '110',
  });
  return buildPortfolioView((await loadPortfolioData(db, 'main', { now: NOW }))!);
}

describe('the portfolio in dollars', () => {
  it('takes each day its own rate', async () => {
    const view = await setup();
    const r = dollarRates(view)!;
    expect(view.series.dates[0]).toBe('2026-11-02');
    expect(r.daily.slice(0, 3)).toEqual([40, 40, 40]);
    expect(r.daily[3]).toBe(45);
    expect(r.now).toBe(50);
    expect(r.prev).toBe(45);
  });

  it('keeps the books in dollars: money at its day’s rate, trades re-booked on their day', async () => {
    const lira = await setup();
    const usd = inDollars(lira)!;
    expect(lira.currency).toBe('TRY');
    expect(usd.currency).toBe('USD');
    const s = usd.summary;

    // Lira: 32.000 cash + 36.000 THYAO + 55.000 AAPL.
    expect(lira.summary.totalValue).toBeCloseTo(123_000, 6);
    expect(s.totalValue).toBeCloseTo(123_000 / 50, 9);
    expect(s.cash).toBeCloseTo(640, 9);
    expect(s.deposited).toBeCloseTo(2_500, 9);
    expect(s.netInvested).toBeCloseTo(2_500, 9);
    expect(s.netPnl).toBeCloseTo(-40, 9);
    expect(s.netPnlRatio).toBeCloseTo(-40 / 2_500, 12);

    const thyao = usd.holdings.find((h) => h.assetId === 'BIST:THYAO')!;
    const aapl = usd.holdings.find((h) => h.assetId === 'US:AAPL')!;
    // THYAO: 300 left, each bought at 100 TL = 2,5 dollars; now 120 TL = 2,4 dollars.
    expect(thyao.costTRY).toBeCloseTo(750, 9);
    expect(thyao.valueTRY).toBeCloseTo(720, 9);
    expect(thyao.unrealizedTRY).toBeCloseTo(-30, 9);
    // Sold 200 at 110 TL when the dollar was 45: 2.000 TL profit, but 11,11 dollars lost.
    expect(lira.holdings.find((h) => h.assetId === 'BIST:THYAO')!.realizedTRY).toBeCloseTo(
      2_000,
      6,
    );
    expect(thyao.realizedTRY).toBeCloseTo((200 * 110) / 45 - 500, 9);
    // AAPL: the dollar asset costs its dollar price; the lira's fall is not its gain.
    expect(aapl.costTRY).toBeCloseTo(1_000, 9);
    expect(aapl.unrealizedTRY).toBeCloseTo(100, 9);
    expect(aapl.fxSplit).toBeNull();
    expect(lira.holdings.find((h) => h.assetId === 'US:AAPL')!.unrealizedTRY).toBeCloseTo(
      15_000,
      6,
    );

    // Lira cash: 738,89 dollars when it came in, 640 now.
    const cashIn = 250 + (200 * 110) / 45;
    expect(s.cashFxEffect).toBeCloseTo(640 - cashIn, 9);
    // Net result = unrealized + realized + dividends − fees + the cash's currency effect.
    expect(s.unrealized + s.realized + s.dividends - s.accountFees + s.cashFxEffect!).toBeCloseTo(
      s.netPnl,
      9,
    );
    expect(lira.summary.cashFxEffect).toBeUndefined();
  });

  it('measures today from the previous close at the previous rate', async () => {
    const usd = inDollars(await setup())!;
    // Start: 300 THYAO at 110, 10 AAPL at $100, 32.000 TL cash — 110.000 TL at 45.
    const start = 110_000 / 45;
    expect(usd.summary.dailyChange).toBeCloseTo(123_000 / 50 - start, 9);
    expect(usd.summary.dailyChangeRatio).toBeCloseTo((123_000 / 50 - start) / start, 12);
    const by = Object.fromEntries(usd.holdings.map((h) => [h.assetId, h.dailyChangeTRY]));
    expect(by['US:AAPL']).toBeCloseTo(100, 9);
    expect(by['BIST:THYAO']).toBeCloseTo(720 - (300 * 110) / 45, 9);
  });

  it('turns the daily series into dollars, ending at today’s figures', async () => {
    const lira = await setup();
    const usd = inDollars(lira)!;
    const n = usd.series.dates.length;
    expect(usd.series.values[0]).toBeCloseTo(100_000 / 40, 9);
    expect(usd.series.values[n - 1]).toBeCloseTo(usd.summary.totalValue, 9);
    expect(usd.series.netInvested[n - 1]).toBeCloseTo(usd.summary.netInvested, 9);
    expect(usd.series.cash[n - 1]).toBeCloseTo(640, 9);
    // Time-weighted: 2.500 → 2.460 dollars with no money in between.
    const u = usd.series.unitValues;
    expect(u[n - 1] / u[0]).toBeCloseTo(2_460 / 2_500, 9);
    expect(usd.periodReturns['Tümü']).toBeCloseTo(2_460 / 2_500 - 1, 9);
    // Comparisons in dollars too: the dollar itself is flat.
    const dollar = usd.data.benchmarks.find((b) => b.key === 'usd')!;
    expect(dollar.prices.every((p) => Math.abs(p - 1) < 1e-12)).toBe(true);
    // The record list stays in lira.
    expect(usd.history).toBe(lira.history);
    expect(inDollars(usd)).toBe(usd);
  });

  it('is not offered without a rate for every day', async () => {
    const lira = await setup();
    const noRate = { ...lira, data: { ...lira.data, benchmarks: [] } };
    expect(inDollars(noRate)).toBeNull();
  });
});
