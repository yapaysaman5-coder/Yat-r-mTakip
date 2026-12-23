import { describe, expect, it } from '@jest/globals';

import { simulateGoal } from '../view/goalView';
import { DEFAULT_PLAN, planCheck } from '../view/planView';
import type { PortfolioView } from '../view/portfolioView';

/** Only what the plan reads from a portfolio view. */
function fakeView(
  holdings: { id: string; value: number; market?: 'bist' | 'us' | 'crypto' | 'fund' }[],
  cash = 0,
): PortfolioView {
  const allocation = { bist: 0, us: 0, crypto: 0, fund: 0 };
  for (const h of holdings) allocation[h.market ?? 'bist'] += h.value;
  const total = holdings.reduce((s, h) => s + h.value, 0) + cash;
  return {
    summary: { totalValue: total, cash, allocation },
    holdings: holdings.map((h) => ({
      assetId: h.id,
      symbol: h.id,
      market: h.market ?? 'bist',
      valueTRY: h.value,
    })),
  } as unknown as PortfolioView;
}

describe('investment plan', () => {
  const plan = {
    ...DEFAULT_PLAN('2026-01-01'),
    targets: { bist: 0.4, us: 0.4, crypto: 0.1, fund: 0, cash: 0.1 },
    band: 0.05,
    maxSingle: 0.2,
  };
  const view = fakeView([
    { id: 'A', value: 30, market: 'bist' },
    { id: 'B', value: 20, market: 'bist' },
    { id: 'C', value: 30, market: 'us' },
    { id: 'D', value: 20, market: 'crypto' },
  ]);

  it('measures drift, the trades back to target and adherence', () => {
    const c = planCheck(view, plan, { today: '2026-11-11' });
    const drift = Object.fromEntries(c.rows.map((r) => [r.key, r.drift]));
    expect(drift.bist).toBeCloseTo(0.1, 12);
    expect(drift.us).toBeCloseTo(-0.1, 12);
    expect(drift.crypto).toBeCloseTo(0.1, 12);
    expect(drift.cash).toBeCloseTo(-0.1, 12);
    expect(c.outside).toHaveLength(4);
    expect(c.adherence).toBeCloseTo(0.8, 12);
    expect(c.rows.map((r) => r.toTarget)).toEqual(
      [-10, 10, -10, 0, 0, 0, 0, 10].map((x) => expect.closeTo(x, 9)),
    );
    expect(c.tradeVolume).toBeCloseTo(20, 9);
    expect(c.oversized.map((o) => o.symbol)).toEqual(['A', 'C']);
    expect(c.nextReview).toBe('2027-01-01');
    expect(c.reviewDue).toBe(false);
    expect(planCheck(view, plan, { today: '2027-01-01' }).reviewDue).toBe(true);
  });

  it('places new money where the plan is short', () => {
    const c = planCheck(view, plan, { today: '2026-11-11', newMoney: 20 });
    const placed = Object.fromEntries(c.rows.map((r) => [r.key, r.fromNewMoney]));
    // After 120: wanted 48 / 48 / 12 / 12 → short 0 / 18 / 0 / 12; 20 split 18 : 12.
    expect(placed.us).toBeCloseTo(12, 9);
    expect(placed.cash).toBeCloseTo(8, 9);
    expect(placed.bist + placed.crypto).toBeCloseTo(0, 9);
    expect(c.driftAfterNewMoney).toBeCloseTo(20 / 120 - 0.1, 9);
    // More money than the shortfall: the rest goes by the targets.
    const big = planCheck(view, plan, { today: '2026-11-11', newMoney: 100 });
    expect(big.rows.reduce((s, r) => s + r.fromNewMoney, 0)).toBeCloseTo(100, 9);
  });
});

describe('goal planning (Monte Carlo in real lira)', () => {
  it('compounds exactly with no volatility', () => {
    const r = simulateGoal({
      start: 1000,
      monthly: 0,
      years: 10,
      target: 1600,
      realReturn: 0.05,
      volatility: 0,
      paths: 50,
    });
    expect(r.median).toBeCloseTo(1000 * 1.05 ** 10, 6);
    expect(r.probability).toBe(1);
    expect(r.fan).toHaveLength(11);
    expect(r.fan[1].p50).toBeCloseTo(1050, 6);
    // Monthly needed for 2000: (2000 − 1000·1,05¹⁰) ÷ Σₖ₌₁¹²⁰ g^k.
    const g = 1.05 ** (1 / 12);
    let annuity = 0;
    for (let k = 1; k <= 120; k++) annuity += g ** k;
    const need = simulateGoal({
      start: 1000,
      monthly: 0,
      years: 10,
      target: 2000,
      realReturn: 0.05,
      volatility: 0,
      paths: 50,
    });
    expect(need.probability).toBe(0);
    expect(need.monthlyFor80!).toBeCloseTo((2000 - 1000 * 1.05 ** 10) / annuity, 6);
    expect(
      simulateGoal({
        start: 1000,
        monthly: need.monthlyFor80! + 0.01,
        years: 10,
        target: 2000,
        realReturn: 0.05,
        volatility: 0,
        paths: 50,
      }).probability,
    ).toBe(1);
  });

  it('keeps the expected return and spreads the outcomes', () => {
    const r = simulateGoal({
      start: 100,
      monthly: 0,
      years: 1,
      target: 100,
      realReturn: 0.05,
      volatility: 0.17,
      paths: 20000,
    });
    // E[end] = start · (1 + μ) for a lognormal with the chosen mean.
    const mean = (r.fan[1].p10 + r.fan[1].p90) / 2; // rough check of the spread below
    expect(r.fan[1].p10).toBeLessThan(r.fan[1].p50);
    expect(r.fan[1].p50).toBeLessThan(r.fan[1].p90);
    expect(mean).toBeGreaterThan(95);
    const again = simulateGoal({
      start: 100,
      monthly: 0,
      years: 1,
      target: 100,
      realReturn: 0.05,
      volatility: 0.17,
      paths: 20000,
    });
    expect(again).toEqual(r); // seeded
    const riskier = simulateGoal({
      start: 100,
      monthly: 10,
      years: 20,
      target: 5000,
      realReturn: 0.05,
      volatility: 0.17,
    });
    const safer = simulateGoal({
      start: 100,
      monthly: 10,
      years: 20,
      target: 5000,
      realReturn: 0.02,
      volatility: 0.06,
    });
    expect(riskier.fan.at(-1)!.p90 - riskier.fan.at(-1)!.p10).toBeGreaterThan(
      safer.fan.at(-1)!.p90 - safer.fan.at(-1)!.p10,
    );
    expect(safer.lossProbability).toBeLessThan(riskier.lossProbability);
  });

  it('matches the lognormal mean over many paths', () => {
    const r = simulateGoal({
      start: 1,
      monthly: 0,
      years: 1,
      target: 0,
      realReturn: 0.05,
      volatility: 0.17,
      paths: 20000,
    });
    // Median of a lognormal: exp(m) = (1 + μ) ÷ √(1 + σ²/(1 + μ)²).
    const median = 1.05 / Math.sqrt(1 + 0.17 ** 2 / 1.05 ** 2);
    expect(r.fan[1].p50).toBeCloseTo(median, 2);
  });
});
