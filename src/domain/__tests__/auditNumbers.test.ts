import { describe, expect, it } from '@jest/globals';

import { positionOutcome, type Drawing } from '@/chart/core/drawings';
import { supportFor } from '@/science/ucuzluk';

import { adjustDays, mergeSplits } from '../splits';
import { buildTaxReport } from '../tax';
import type { Transaction } from '../types';
import { dailyChange } from '../valuation';
import { simulateWhatIf } from '../whatIf';

const T = (t: Partial<Transaction> & Pick<Transaction, 'id' | 'type' | 'ts'>): Transaction => t;

const DAY = '2026-11-08T21:00:00.000Z'; // 9 November, Türkiye
const buy = T({
  id: 'b',
  type: 'BUY',
  ts: '2026-11-02T08:00:00Z',
  assetId: 'X',
  quantity: '10',
  price: '100',
});
const funded = T({ id: 'd', type: 'DEPOSIT', ts: '2026-11-02T08:00:00Z', amount: '1000' });

describe('today’s change', () => {
  const split = T({ id: 's', type: 'SPLIT', ts: DAY, assetId: 'X', splitRatio: '10' });

  it('is not inflated by a split whose previous close is already adjusted', () => {
    const q = { X: { price: '10', prevClose: '10' } };
    expect(dailyChange([funded, buy, split], q, DAY).total.toNumber()).toBe(0);
  });

  it('is not changed by a split whose previous close is still in old units', () => {
    const q = { X: { price: '10', prevClose: '100' } };
    expect(dailyChange([funded, buy, split], q, DAY).total.toNumber()).toBe(0);
  });

  it('measures the percentage against today’s new money too', () => {
    const more = [
      T({ id: 'd2', type: 'DEPOSIT', ts: '2026-11-09T08:00:00Z', amount: '9000' }),
      T({
        id: 'b2',
        type: 'BUY',
        ts: '2026-11-09T08:00:00Z',
        assetId: 'X',
        quantity: '90',
        price: '100',
      }),
    ];
    const day = dailyChange([funded, buy, ...more], { X: { price: '101', prevClose: '100' } }, DAY);
    expect(day.total.toNumber()).toBe(100);
    expect(day.ratio?.toNumber()).toBeCloseTo(0.01, 10);
  });

  it('shows no loss for a new foreign asset that has no price yet', () => {
    const usd = T({
      id: 'u',
      type: 'BUY',
      ts: '2026-11-09T08:00:00Z',
      assetId: 'U',
      quantity: '2',
      price: '50',
      fxRate: '40',
    });
    const cash = T({ id: 'd3', type: 'DEPOSIT', ts: '2026-11-09T08:00:00Z', amount: '4000' });
    expect(dailyChange([funded, buy, cash, usd], {}, DAY).total.toNumber()).toBe(0);
  });
});

describe('splits on a price chart', () => {
  it('counts a record near a reported split once', () => {
    expect(
      mergeSplits([{ date: '2026-03-03', ratio: 4 }], [{ date: '2026-03-02', ratio: 4 }]),
    ).toEqual([{ date: '2026-03-02', ratio: 4 }]);
    expect(
      mergeSplits([{ date: '2025-01-10', ratio: 2 }], [{ date: '2026-03-02', ratio: 4 }]),
    ).toEqual([
      { date: '2025-01-10', ratio: 2 },
      { date: '2026-03-02', ratio: 4 },
    ]);
  });

  it('puts the days before a split in today’s units', () => {
    const days = [
      { date: '2026-03-01', close: 400, open: 396, high: 404, low: 392 },
      { date: '2026-03-02', close: 101 },
    ];
    expect(adjustDays(days, [{ date: '2026-03-02', ratio: 4 }])).toEqual([
      { date: '2026-03-01', close: 100, open: 99, high: 101, low: 98 },
      { date: '2026-03-02', close: 101 },
    ]);
  });
});

describe('a comparison that cannot pay a withdrawal', () => {
  it('counts only the money it really paid out', () => {
    const r = simulateWhatIf(
      [10, 10, 10],
      [
        { index: 0, amount: 100 },
        { index: 1, amount: -250 },
      ],
    );
    expect(r.invested).toEqual([100, 0, 0]);
    expect(r.values[2] - r.invested[2]).toBe(0);
    expect(r.shortfall).toBe(150);
  });
});

describe('foreign tax on dividends', () => {
  it('is credited up to the treaty’s 20%, not what was withheld above it', () => {
    const report = buildTaxReport({
      year: 2026,
      portfolios: [
        [
          T({
            id: 'b',
            type: 'BUY',
            ts: '2025-01-10T15:00:00Z',
            assetId: 'US:AAPL',
            quantity: '10',
            price: '100',
          }),
          T({
            id: 'dv',
            type: 'DIVIDEND',
            ts: '2026-05-10T15:00:00Z',
            assetId: 'US:AAPL',
            amount: '100000',
            tax: '30000',
          }),
        ],
      ],
      currencyOf: () => 'USD',
      rate: () => 40,
    });
    expect(report.withheldTRY).toBe(1_200_000);
    expect(report.estimate!.credit).toBe(800_000);
  });
});

describe('Ucuzluk', () => {
  it('is not claimed for gold, bond or bitcoin funds listed in the US', () => {
    for (const id of ['US:GLD', 'US:SLV', 'US:TLT', 'US:BND', 'US:IBIT']) {
      expect(supportFor('US', id).ok).toBe(false);
    }
    expect(supportFor('US', 'US:AAPL').ok).toBe(true);
    expect(supportFor('US', 'US:SPY').ok).toBe(true);
  });
});

describe('a position on longer candles', () => {
  it('does not count the days of the entry’s own candle before the entry', () => {
    const d = 86_400_000;
    // Weekly candles (time: last day, start: first day); the entry is on day 9.
    const times = [4 * d, 11 * d, 18 * d];
    const starts = [0, 7 * d, 14 * d];
    const long: Drawing = {
      id: 'l',
      kind: 'long',
      points: [
        { t: 9 * d, p: 100 },
        { t: 18 * d, p: 100 },
      ],
      target: 120,
      stop: 90,
      color: 0,
      createdAt: 0,
    };
    const prices = { close: [100, 100, 100], high: [101, 130, 101], low: [99, 99, 99], starts };
    expect(positionOutcome(long, times, prices).state).toBe('open');
  });
});
