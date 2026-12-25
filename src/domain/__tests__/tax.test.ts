import { describe, expect, it } from '@jest/globals';

import {
  buildTaxReport,
  defaultTaxYear,
  foreignIncomeYears,
  incomeTax,
  matchSales,
  ppiIndex,
  taxRateDays,
  type TaxInput,
  type Transaction,
} from '@/domain';

let n = 0;
const txn = (t: Partial<Transaction> & Pick<Transaction, 'type' | 'ts'>): Transaction => ({
  id: t.id ?? `t${String(++n).padStart(3, '0')}`,
  assetId: 'US:AAPL',
  ...t,
});
const buy = (day: string, quantity: string, price: string, fee = '0', assetId = 'US:AAPL') =>
  txn({ type: 'BUY', ts: `${day}T15:00:00Z`, quantity, price, fee, assetId });
const sell = (day: string, quantity: string, price: string, fee = '0', assetId = 'US:AAPL') =>
  txn({ type: 'SELL', ts: `${day}T15:00:00Z`, quantity, price, fee, assetId });
const dividend = (day: string, amount: string, tax: string) =>
  txn({ type: 'DIVIDEND', ts: `${day}T15:00:00Z`, amount, tax });

const input = (
  portfolios: Transaction[][],
  rates: Record<string, number>,
  year = 2026,
): TaxInput => ({
  year,
  portfolios,
  currencyOf: (id) => (id.startsWith('US:') ? 'USD' : null),
  rate: (day) => rates[day] ?? null,
});

describe('matchSales (FIFO)', () => {
  it('splits a sale across the oldest lots, sharing fees by units', () => {
    const matches = matchSales([
      buy('2025-01-10', '10', '100', '1'),
      buy('2026-03-02', '10', '200'),
      sell('2026-06-15', '15', '300', '3'),
    ]);
    expect(
      matches.map((m) => [
        m.buyDay,
        m.quantity.toNumber(),
        m.buyCost.toNumber(),
        m.sellGross.toNumber(),
        m.sellFee.toNumber(),
      ]),
    ).toEqual([
      ['2025-01-10', 10, 1001, 3000, 2],
      ['2026-03-02', 5, 1000, 1500, 1],
    ]);
  });

  it('keeps the purchase day and total cost through a split', () => {
    const [m, ...rest] = matchSales([
      buy('2025-01-10', '10', '100'),
      txn({ type: 'SPLIT', ts: '2025-05-01T00:00:00Z', splitRatio: '2' }),
      sell('2026-06-15', '20', '60'),
    ]);
    expect(rest).toEqual([]);
    expect([m.buyDay, m.quantity.toNumber(), m.buyCost.toNumber()]).toEqual([
      '2025-01-10',
      20,
      1000,
    ]);
  });
});

describe('ppiIndex (Yİ-ÜFE)', () => {
  it('returns the official level up to December 2025', () => {
    expect(ppiIndex('2024-12')).toEqual({ value: 3746.52, chained: false });
  });

  it('chains the 2026 monthly changes onto December 2025', () => {
    const nov = ppiIndex('2026-11');
    expect(nov?.chained).toBe(true);
    // TCMB reports 28,00 % for the year to November 2026.
    expect(nov!.value / 4747.63).toBeCloseTo(1.28, 2);
  });

  it('uses newer monthly changes when they are supplied', () => {
    const dec = ppiIndex('2026-12', { '2026-12': 1 });
    expect(dec!.value).toBeCloseTo(ppiIndex('2026-11')!.value * 1.01, 6);
  });

  it('knows nothing about months that are not published', () => {
    expect(ppiIndex('2026-12')).toBeNull();
    expect(ppiIndex('2006-12')).toBeNull();
  });
});

describe('incomeTax (non-wage tariff)', () => {
  it('matches the official bracket totals', () => {
    expect(incomeTax(2026, 190_000)).toBe(28_500);
    expect(incomeTax(2026, 400_000)).toBe(70_500);
    expect(incomeTax(2026, 1_000_000)).toBe(232_500);
    expect(incomeTax(2026, 5_300_000)).toBe(1_737_500);
    expect(incomeTax(2026, 6_000_000)).toBe(2_017_500);
    expect(incomeTax(2025, 800_000)).toBe(185_000);
  });

  it('is unknown for years without an official tariff here', () => {
    expect(incomeTax(2024, 100_000)).toBeNull();
  });
});

describe('buildTaxReport: share sales', () => {
  const rates = { '2025-01-15': 35, '2025-04-10': 38, '2025-06-10': 39, '2026-06-10': 45 };

  it('indexes the lira cost when producer prices rose 10 % or more', () => {
    const r = buildTaxReport(
      input([[buy('2025-01-15', '10', '100', '1'), sell('2026-06-10', '10', '200', '2')]], rates),
    );
    // Months before the purchase (December 2024) and before the sale (May 2026).
    const factor = ppiIndex('2026-05')!.value / 3746.52;
    const [row] = r.sales;
    expect(row.costTRY).toBeCloseTo(1001 * 35, 6);
    expect(row.proceedsTRY).toBeCloseTo(2000 * 45, 6);
    expect(row.feeTRY).toBeCloseTo(2 * 45, 6);
    expect(row.indexed).toBe(true);
    expect(row.indexedCostTRY).toBeCloseTo(1001 * 35 * factor, 4);
    expect(row.gainTRY).toBeCloseTo(90_000 - 90 - 35_035 * factor, 4);
    expect(r.salesGainTRY).toBeCloseTo(row.gainTRY!, 2);
    expect(r.complete).toBe(true);
  });

  it('leaves the cost alone when the rise stays under 10 %', () => {
    const r = buildTaxReport(
      input([[buy('2025-04-10', '1', '100'), sell('2025-06-10', '1', '100')]], rates, 2025),
    );
    const [row] = r.sales;
    expect(row.indexed).toBe(false);
    expect(row.increase).toBeCloseTo(4230.69 / 4017.3 - 1, 8);
    expect(row.indexedCostTRY).toBeCloseTo(3800, 6);
    // Same dollar price, higher rate: the currency gain is part of the gain.
    expect(row.gainTRY).toBeCloseTo(100, 6);
  });

  it('counts only sales of the year, after earlier sales used up older lots', () => {
    const r = buildTaxReport(
      input(
        [
          [
            buy('2025-01-15', '1', '100'),
            buy('2025-04-10', '1', '500'),
            sell('2025-06-10', '1', '120'),
            sell('2026-06-10', '1', '600'),
          ],
        ],
        rates,
      ),
    );
    expect(r.sales.map((s) => s.buyDay)).toEqual(['2025-04-10']);
  });

  it('matches each portfolio on its own', () => {
    const r = buildTaxReport(
      input(
        [
          [buy('2025-01-15', '1', '100')],
          [buy('2025-04-10', '1', '500'), sell('2026-06-10', '1', '600')],
        ],
        rates,
      ),
    );
    expect(r.sales.map((s) => s.buyDay)).toEqual(['2025-04-10']);
  });

  it('nets losses against gains and declares nothing for a net loss', () => {
    const r = buildTaxReport(
      input([[buy('2025-04-10', '2', '500'), sell('2026-06-10', '2', '100')]], rates),
    );
    expect(r.salesGainTRY).toBeLessThan(0);
    expect(r.declaredSalesTRY).toBe(0);
    expect(r.declaredTRY).toBe(0);
    expect(r.estimate?.due).toBe(0);
  });

  it('flags indexation that turns a lira gain into a loss', () => {
    const r = buildTaxReport(
      input([[buy('2025-01-15', '1', '100'), sell('2026-06-10', '1', '90')]], rates),
    );
    expect(r.sales[0].lossFromIndexing).toBe(true);
  });

  it('ignores assets that are not foreign shares', () => {
    const r = buildTaxReport(
      input(
        [
          [
            buy('2025-01-15', '1', '10', '0', 'BIST:THYAO'),
            sell('2026-06-10', '1', '20', '0', 'BIST:THYAO'),
          ],
        ],
        rates,
      ),
    );
    expect(r.sales).toEqual([]);
  });

  it('is incomplete, not wrong, when an official rate is missing', () => {
    const r = buildTaxReport(
      input([[buy('2025-01-15', '1', '100'), sell('2026-06-11', '1', '200')]], rates),
    );
    expect(r.complete).toBe(false);
    expect(r.sales[0].gainTRY).toBeNull();
    expect(r.estimate).toBeNull();
  });
});

describe('buildTaxReport: foreign dividends', () => {
  const rates = { '2026-03-05': 40 };

  it('declares nothing while the total stays within 22.000 TL', () => {
    const r = buildTaxReport(input([[dividend('2026-03-05', '550', '110')]], rates));
    expect(r.dividends[0]).toMatchObject({ grossTRY: 22_000, withheldTRY: 4_400 });
    expect(r.threshold).toBe(22_000);
    expect(r.declaredDividendsTRY).toBe(0);
    expect(r.estimate).toEqual({ tax: 0, credit: 0, due: 0 });
  });

  it('declares all of it once over, and credits no more than the tax on it', () => {
    const r = buildTaxReport(input([[dividend('2026-03-05', '1000', '200')]], rates));
    expect(r.declaredDividendsTRY).toBe(40_000);
    expect(r.estimate).toEqual({ tax: 6_000, credit: 6_000, due: 0 });
  });

  it('limits the credit to the dividends’ share of the tax', () => {
    const r = buildTaxReport(
      input(
        [
          [
            dividend('2026-03-05', '1000', '400'),
            buy('2026-03-05', '1', '1000'),
            sell('2026-06-10', '1', '4000'),
          ],
        ],
        { '2026-03-05': 40, '2026-06-10': 40 },
      ),
    );
    // Gain 120.000 (bought in March, sold in June: under 10 %), dividends 40.000.
    expect(r.declaredTRY).toBeCloseTo(160_000, 6);
    expect(r.estimate).toEqual({ tax: 24_000, credit: 6_000, due: 18_000 });
  });

  it('gives no threshold or estimate for a year without official figures', () => {
    const r = buildTaxReport(
      input([[dividend('2024-03-05', '10', '2')]], { '2024-03-05': 30 }, 2024),
    );
    expect(r.threshold).toBeNull();
    expect(r.declaredDividendsTRY).toBeNull();
    expect(r.estimate).toBeNull();
  });
});

describe('taxRateDays', () => {
  it('lists each day once: both ends of the year’s sales and its dividends', () => {
    const days = taxRateDays(
      input(
        [
          [
            buy('2025-01-15', '2', '100'),
            buy('2025-04-10', '1', '100'),
            sell('2025-06-10', '1', '100'),
            sell('2026-06-10', '2', '100'),
            dividend('2026-06-10', '5', '1'),
            dividend('2025-03-05', '5', '1'),
          ],
        ],
        {},
      ),
    );
    expect(days).toEqual([
      { day: '2025-01-15', currency: 'USD' },
      { day: '2025-04-10', currency: 'USD' },
      { day: '2026-06-10', currency: 'USD' },
    ]);
  });
});

describe('which year to show', () => {
  it('lists the years with a foreign sale or dividend, newest first', () => {
    const years = foreignIncomeYears(
      [
        [
          buy('2024-01-15', '2', '100'),
          sell('2025-06-10', '1', '100'),
          dividend('2026-03-05', '5', '1'),
          sell('2023-06-10', '1', '20', '0', 'BIST:THYAO'),
        ],
      ],
      (id) => (id.startsWith('US:') ? 'USD' : null),
    );
    expect(years).toEqual([2026, 2025]);
  });

  it('opens last year while its return is still being filed', () => {
    expect(defaultTaxYear([2027, 2026], '2027-03-31')).toBe(2026);
    expect(defaultTaxYear([2027, 2026], '2027-04-01')).toBe(2027);
    expect(defaultTaxYear([2025], '2026-12-25')).toBe(2025);
    expect(defaultTaxYear([], '2026-12-25')).toBe(2026);
  });
});
