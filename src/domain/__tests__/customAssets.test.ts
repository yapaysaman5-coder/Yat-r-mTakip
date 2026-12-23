import { describe, expect, it } from '@jest/globals';

import {
  billYield,
  customCloses,
  customPrice,
  dayCount,
  depositInterest,
  isMatured,
  validCustomTerms,
  withMark,
  type CustomTerms,
} from '../customAssets';

const deposit: CustomTerms = {
  kind: 'deposit',
  start: '2026-12-01',
  end: '2027-01-02',
  rate: '45',
  taxPct: '17.5',
};

describe('time deposit', () => {
  it('pays principal × rate × days / 36500, withholding taken from the interest', () => {
    // 100.000 TL, %45, 32 days: 3.945,21 gross, 690,41 withheld, 3.254,80 net.
    const r = depositInterest('100000', deposit as Extract<CustomTerms, { kind: 'deposit' }>);
    expect(r.days).toBe(32);
    expect(r.gross.toString()).toBe('3945.21');
    expect(r.tax.toString()).toBe('690.41');
    expect(r.net.toString()).toBe('3254.8');
  });

  it('accrues day by day to maturity and stays there', () => {
    expect(customPrice(deposit, '2026-11-30')).toBe(1);
    expect(customPrice(deposit, '2026-12-01')).toBe(1);
    // Halfway (16 days) the net interest is half of the term's.
    expect(customPrice(deposit, '2026-12-17')! * 100000).toBeCloseTo(101627.4, 1);
    expect(customPrice(deposit, '2027-01-02')! * 100000).toBeCloseTo(103254.79, 1);
    expect(customPrice(deposit, '2027-03-01')).toBe(customPrice(deposit, '2027-01-02'));
    expect(isMatured(deposit, '2027-01-01')).toBe(false);
    expect(isMatured(deposit, '2027-01-02')).toBe(true);
  });

  it('writes a close for every calendar day of the term only', () => {
    const c = customCloses(deposit, '2026-11-20', '2027-02-01');
    expect(c[0][0]).toBe('2026-12-01');
    expect(c[c.length - 1][0]).toBe('2027-01-02');
    expect(c).toHaveLength(33);
    expect(customCloses(deposit, '2026-12-10', '2026-12-12').map((x) => x[0])).toEqual([
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
    ]);
  });
});

describe('discount bill', () => {
  const bill: CustomTerms = {
    kind: 'bill',
    start: '2026-01-01',
    end: '2026-07-02', // 182 days
    buyPrice: '90',
    taxPct: '0',
  };

  it('grows at the constant yield its price implies, to 100 at maturity', () => {
    expect(dayCount('2026-01-01', '2026-07-02')).toBe(182);
    expect(customPrice(bill, '2026-01-01')).toBeCloseTo(0.9, 12);
    // Halfway: 0,9 × (1/0,9)^(1/2) = 0,948683
    expect(customPrice(bill, '2026-04-02')).toBeCloseTo(0.948683, 6);
    expect(customPrice(bill, '2026-07-02')).toBeCloseTo(1, 12);
    const y = billYield(bill);
    expect(y.compound).toBeCloseTo(0.2353, 4);
    expect(y.simple).toBeCloseTo(0.22283, 5);
  });

  it('takes the withholding from the gain so far', () => {
    const taxed = { ...bill, taxPct: '10' };
    expect(customPrice(taxed, '2026-04-02')).toBeCloseTo(0.9 + 0.048683 * 0.9, 6);
    expect(customPrice(taxed, '2026-07-02')).toBeCloseTo(0.99, 12);
  });
});

describe('bond priced by hand', () => {
  const bond: CustomTerms = {
    kind: 'bond',
    end: '2030-02-01',
    marks: [
      ['2026-03-01', '0.985'],
      ['2026-06-01', '1.012'],
    ],
  };

  it('holds the last entered price and writes only the entered days', () => {
    expect(customPrice(bond, '2026-02-01')).toBeNull();
    expect(customPrice(bond, '2026-05-31')).toBe(0.985);
    expect(customPrice(bond, '2026-12-01')).toBe(1.012);
    expect(customCloses(bond, '2026-01-01', '2026-12-31')).toEqual([
      ['2026-03-01', 0.985],
      ['2026-06-01', 1.012],
    ]);
    expect(isMatured(bond, '2026-12-01')).toBe(false);
  });

  it('adds a price in day order, replacing that day', () => {
    const b = withMark(bond as Extract<CustomTerms, { kind: 'bond' }>, '2026-04-01', '0.99');
    expect(b.marks.map((m) => m[0])).toEqual(['2026-03-01', '2026-04-01', '2026-06-01']);
    expect(withMark(b, '2026-04-01', '0.995').marks[1]).toEqual(['2026-04-01', '0.995']);
  });
});

describe('stored terms', () => {
  it('accepts the three kinds and refuses anything else', () => {
    expect(validCustomTerms(deposit)).toBe(true);
    expect(
      validCustomTerms({
        kind: 'bill',
        start: '2026-01-01',
        end: '2026-02-01',
        buyPrice: '97',
        taxPct: '0',
      }),
    ).toBe(true);
    expect(validCustomTerms({ kind: 'bond', marks: [] })).toBe(true);
    expect(validCustomTerms({ ...deposit, end: '2026-11-01' })).toBe(false); // ends before start
    expect(validCustomTerms({ ...deposit, rate: 'x' })).toBe(false);
    expect(
      validCustomTerms({
        kind: 'bill',
        start: '2026-01-01',
        end: '2026-02-01',
        buyPrice: '120',
        taxPct: '0',
      }),
    ).toBe(false);
    expect(validCustomTerms({ kind: 'bond', marks: [['2026-01-01', '-1']] })).toBe(false);
    expect(validCustomTerms({ kind: 'stock' })).toBe(false);
    expect(validCustomTerms(null)).toBe(false);
  });
});
