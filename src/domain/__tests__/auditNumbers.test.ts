import { describe, expect, it } from '@jest/globals';

import { adjustDays, mergeSplits } from '../splits';
import type { Transaction } from '../types';
import { dailyChange } from '../valuation';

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
