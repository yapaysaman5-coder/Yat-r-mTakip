import { describe, expect, it } from '@jest/globals';

import { covariance, mean, quantile, seededRandom, variance } from '../stats';

describe('moments', () => {
  it('mean, sample variance and covariance', () => {
    expect(mean([1, 2, 3, 4])).toBe(2.5);
    expect(variance([2, 4, 4, 4, 5, 5, 7, 9])).toBeCloseTo(32 / 7, 12);
    expect(covariance([1, 2, 3], [2, 4, 6])).toBeCloseTo(2, 12);
  });
});

describe('random numbers and quantiles', () => {
  it('are reproducible with a seed and roughly standard normal', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    expect([a.next(), a.next()]).toEqual([b.next(), b.next()]);
    const g = seededRandom(7);
    const xs = Array.from({ length: 20000 }, () => g.normal());
    expect(mean(xs)).toBeCloseTo(0, 1);
    expect(Math.sqrt(variance(xs))).toBeCloseTo(1, 1);
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4], 0.25)).toBe(1.75);
  });
});
