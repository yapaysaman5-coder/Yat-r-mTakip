import { describe, expect, it } from '@jest/globals';

import { amountInDollars, barsInDollars, daysInDollars } from '../view/priceInDollars';

describe('a lira price chart in dollars', () => {
  const rates = [
    { date: '2026-12-01', close: 40 },
    { date: '2026-12-03', close: 50 },
  ];

  it('divides each day by that day’s rate, or the last one before it; days before any rate are left out', () => {
    const days = [
      { date: '2026-11-30', close: 100 },
      { date: '2026-12-01', close: 400, open: 380, high: 420, low: 360 },
      { date: '2026-12-02', close: 440 },
      { date: '2026-12-03', close: 500 },
    ];
    expect(daysInDollars(days, rates)).toEqual([
      { date: '2026-12-01', close: 10, open: 9.5, high: 10.5, low: 9 },
      { date: '2026-12-02', close: 11 },
      { date: '2026-12-03', close: 10 },
    ]);
  });

  it('hourly bars at their day’s rate, today’s at the live rate', () => {
    // 2026-12-03 10:00 and 2026-12-04 10:00 in Istanbul (UTC+3).
    const a = Date.parse('2026-12-03T07:00:00Z');
    const b = Date.parse('2026-12-04T07:00:00Z');
    const bar = (t: number, v: number) => ({ t, open: v, high: v, low: v, close: v });
    const out = barsInDollars([bar(a, 500), bar(b, 520)], rates, { date: '2026-12-04', rate: 52 });
    expect(out.map((x) => x.close)).toEqual([10, 10]);
  });

  it('a trade’s price on its day', () => {
    expect(amountInDollars(80, '2026-12-02', rates)).toBe(2);
    expect(amountInDollars(80, '2026-11-01', rates)).toBeNull();
  });
});
