/**
 * Yearly income tax figures for foreign shares held by a person resident in Türkiye
 * (docs/02-HESAPLAMA-MOTORU.md §22). Sources: the Revenue Administration's 2026 guides and
 * the ruling of 19.12.2025 (E-34566971-120-41183). Everything is in TRY unless a name says
 * otherwise; the result is an aid for the return, not the return itself.
 */
import { dec, ZERO, type Dec } from './decimal';
import { sortTransactions, trDay } from './order';
import { ppiIndex, previousMonth } from './ppi';
import type { Currency, Transaction } from './types';

/** Units of one purchase sold by one sale (first in, first out). */
export interface SaleMatch {
  assetId: string;
  sellId: string;
  buyDay: string;
  sellDay: string;
  quantity: Dec;
  /** Cost of these units incl. the share of the buy commission, asset currency. */
  buyCost: Dec;
  sellGross: Dec;
  /** Share of the sale commission, asset currency. */
  sellFee: Dec;
}

interface OpenLot {
  day: string;
  quantity: Dec;
  cost: Dec;
}

/** Matches every sale against the oldest purchases of one portfolio. */
export function matchSales(txns: readonly Transaction[]): SaleMatch[] {
  const open = new Map<string, OpenLot[]>();
  const out: SaleMatch[] = [];
  for (const t of sortTransactions(txns)) {
    if (!t.assetId) continue;
    const lots = open.get(t.assetId) ?? [];
    open.set(t.assetId, lots);
    if (t.type === 'BUY') {
      const quantity = dec(t.quantity);
      if (quantity.gt(0)) {
        lots.push({
          day: trDay(t.ts),
          quantity,
          cost: quantity.times(dec(t.price)).plus(dec(t.fee)),
        });
      }
    } else if (t.type === 'SPLIT') {
      const ratio = dec(t.splitRatio);
      if (!ratio.gt(0)) continue;
      for (const lot of lots) lot.quantity = lot.quantity.times(ratio);
    } else if (t.type === 'SELL') {
      const held = lots.reduce((sum, lot) => sum.plus(lot.quantity), ZERO);
      const sold = dec(t.quantity).gt(held) ? held : dec(t.quantity);
      let remaining = sold;
      while (remaining.gt(0) && lots.length > 0) {
        const lot = lots[0];
        const whole = lot.quantity.lte(remaining);
        const take = whole ? lot.quantity : remaining;
        const cost = whole ? lot.cost : lot.cost.times(take).div(lot.quantity);
        out.push({
          assetId: t.assetId,
          sellId: t.id,
          buyDay: lot.day,
          sellDay: trDay(t.ts),
          quantity: take,
          buyCost: cost,
          sellGross: take.times(dec(t.price)),
          sellFee: dec(t.fee).times(take).div(sold),
        });
        if (whole) lots.shift();
        else {
          lot.quantity = lot.quantity.minus(take);
          lot.cost = lot.cost.minus(cost);
        }
        remaining = remaining.minus(take);
      }
    }
  }
  return out;
}

/** Figures that change every year; only years checked against an official source are here. */
export interface TaxYear {
  /** Untaxed-at-source capital income (foreign dividends) is declared once above this. */
  dividendThreshold: number;
  /** Capital income already taxed at source (e.g. BIST dividends) is declared above this. */
  withheldThreshold: number;
  /** [upper bound, rate] of the tariff for income other than wages. */
  brackets: readonly (readonly [number, number])[];
}

export const TAX_YEARS: Readonly<Record<number, TaxYear>> = {
  2025: {
    dividendThreshold: 18_000,
    withheldThreshold: 330_000,
    brackets: [
      [158_000, 0.15],
      [330_000, 0.2],
      [800_000, 0.27],
      [4_300_000, 0.35],
      [Infinity, 0.4],
    ],
  },
  2026: {
    dividendThreshold: 22_000,
    withheldThreshold: 400_000,
    brackets: [
      [190_000, 0.15],
      [400_000, 0.2],
      [1_000_000, 0.27],
      [5_300_000, 0.35],
      [Infinity, 0.4],
    ],
  },
};

/** Cost is indexed only when producer prices rose at least this much. */
export const INDEXATION_MIN_RISE = 0.1;

const cents = (n: number) => Math.round(n * 100) / 100;

export function incomeTax(year: number, base: number): number | null {
  const figures = TAX_YEARS[year];
  if (!figures) return null;
  let tax = 0;
  let from = 0;
  for (const [to, rate] of figures.brackets) {
    if (base <= from) break;
    tax += (Math.min(base, to) - from) * rate;
    from = to;
  }
  return cents(tax);
}

export interface TaxInput {
  year: number;
  /** One list of records per portfolio: each is matched like a separate broker account. */
  portfolios: readonly (readonly Transaction[])[];
  /** Currency of a foreign share; null for everything else (left out of the report). */
  currencyOf: (assetId: string) => Currency | null;
  /** The Central Bank's buying rate on a day; null when not (yet) known. */
  rate: (day: string, currency: Currency) => number | null;
  /** Producer price changes newer than the built-in ones, percent by yyyy-mm. */
  newerPpi?: Record<string, number>;
}

export interface TaxSale {
  assetId: string;
  currency: Currency;
  buyDay: string;
  sellDay: string;
  quantity: number;
  buyRate: number | null;
  sellRate: number | null;
  costTRY: number | null;
  proceedsTRY: number | null;
  feeTRY: number | null;
  /** Producer price rise between the months before purchase and sale (0.12 = 12 %). */
  increase: number | null;
  indexed: boolean;
  /** The rise is so close to 10 % that rounding of the chained index could decide it. */
  borderline: boolean;
  indexedCostTRY: number | null;
  gainTRY: number | null;
  /** A gain in lira became a loss through indexation: worth asking an accountant about. */
  lossFromIndexing: boolean;
}

export interface TaxDividend {
  assetId: string;
  currency: Currency;
  day: string;
  gross: number;
  withheld: number;
  rate: number | null;
  grossTRY: number | null;
  withheldTRY: number | null;
}

export interface TaxEstimate {
  tax: number;
  /**
   * Foreign tax that may be deducted: never more than the tax on the dividends here, nor
   * more than the treaty lets the US keep (what it withheld above that is claimed there).
   */
  credit: number;
  due: number;
}

export interface TaxReport {
  year: number;
  sales: TaxSale[];
  dividends: TaxDividend[];
  /** False while a rate or an index is missing; the totals are then null. */

  complete: boolean;
  salesGainTRY: number | null;
  /** Months (yyyy-mm) whose producer price index a sale needs and is not known. */
  missingPpi: string[];
  dividendsTRY: number | null;
  withheldTRY: number | null;
  /** Null for a year without official figures. */
  threshold: number | null;
  declaredSalesTRY: number | null;
  declaredDividendsTRY: number | null;
  declaredTRY: number | null;
  /** Tax if these were the only income declared. */
  estimate: TaxEstimate | null;
}

const inYear = (day: string, year: number) => day.startsWith(`${year}-`);

interface YearRecords {
  matches: SaleMatch[];
  dividends: Transaction[];
}

function yearRecords({ year, portfolios, currencyOf }: TaxInput): YearRecords {
  const matches: SaleMatch[] = [];
  const dividends: Transaction[] = [];
  for (const txns of portfolios) {
    const foreign = txns.filter((t) => t.assetId && currencyOf(t.assetId));
    matches.push(...matchSales(foreign).filter((m) => inYear(m.sellDay, year)));
    dividends.push(...foreign.filter((t) => t.type === 'DIVIDEND' && inYear(trDay(t.ts), year)));
  }
  matches.sort((a, b) => a.sellDay.localeCompare(b.sellDay) || a.buyDay.localeCompare(b.buyDay));
  return { matches, dividends: sortTransactions(dividends) };
}

/** Years with a sale or dividend of a foreign share, newest first. */
export function foreignIncomeYears(
  portfolios: TaxInput['portfolios'],
  currencyOf: TaxInput['currencyOf'],
): number[] {
  const years = new Set<number>();
  for (const t of portfolios.flat()) {
    const income = t.type === 'SELL' || t.type === 'DIVIDEND';
    if (income && t.assetId && currencyOf(t.assetId)) years.add(Number(trDay(t.ts).slice(0, 4)));
  }
  return [...years].sort((a, b) => b - a);
}

/** Until the end of March last year's return is the one being prepared. */
export function defaultTaxYear(years: readonly number[], today: string): number {
  const current = Number(today.slice(0, 4));
  const filing = Number(today.slice(5, 7)) <= 3;
  if (filing && years.includes(current - 1)) return current - 1;
  return years[0] ?? current;
}

/** The days (and currencies) whose official rate the report needs. */
export function taxRateDays(input: TaxInput): { day: string; currency: Currency }[] {
  const { matches, dividends } = yearRecords(input);
  const wanted = new Map<string, { day: string; currency: Currency }>();
  const add = (day: string, assetId: string) => {
    const currency = input.currencyOf(assetId)!;
    wanted.set(`${day}|${currency}`, { day, currency });
  };
  for (const m of matches) {
    add(m.buyDay, m.assetId);
    add(m.sellDay, m.assetId);
  }
  for (const t of dividends) add(trDay(t.ts), t.assetId!);
  return [...wanted.keys()].sort().map((k) => wanted.get(k)!);
}

function saleRow(m: SaleMatch, input: TaxInput): TaxSale {
  const currency = input.currencyOf(m.assetId)!;
  const buyRate = input.rate(m.buyDay, currency);
  const sellRate = input.rate(m.sellDay, currency);
  // Indexation compares the month before the purchase with the month before the sale.
  const from = ppiIndex(previousMonth(m.buyDay.slice(0, 7)), input.newerPpi);
  const to = ppiIndex(previousMonth(m.sellDay.slice(0, 7)), input.newerPpi);
  const factor = from && to ? dec(to.value).div(dec(from.value)) : null;
  const increase = factor ? factor.minus(1) : null;
  const indexed = !!increase && increase.gte(INDEXATION_MIN_RISE);

  const cost = buyRate === null ? null : m.buyCost.times(dec(buyRate));
  const proceeds = sellRate === null ? null : m.sellGross.times(dec(sellRate));
  const fee = sellRate === null ? null : m.sellFee.times(dec(sellRate));
  const indexedCost = cost && factor ? (indexed ? cost.times(factor) : cost) : null;
  const gain = proceeds && fee && indexedCost ? proceeds.minus(fee).minus(indexedCost) : null;
  return {
    assetId: m.assetId,
    currency,
    buyDay: m.buyDay,
    sellDay: m.sellDay,
    quantity: m.quantity.toNumber(),
    buyRate,
    sellRate,
    costTRY: cost?.toNumber() ?? null,
    proceedsTRY: proceeds?.toNumber() ?? null,
    feeTRY: fee?.toNumber() ?? null,
    increase: increase?.toNumber() ?? null,
    indexed,
    borderline:
      !!increase &&
      !!(from?.chained || to?.chained) &&
      Math.abs(increase.toNumber() - INDEXATION_MIN_RISE) < 0.001,
    indexedCostTRY: indexedCost?.toNumber() ?? null,
    gainTRY: gain?.toNumber() ?? null,
    lossFromIndexing: !!gain && gain.lt(0) && proceeds!.minus(fee!).gt(cost!),
  };
}

function dividendRow(t: Transaction, input: TaxInput): TaxDividend {
  const currency = input.currencyOf(t.assetId!)!;
  const day = trDay(t.ts);
  const rate = input.rate(day, currency);
  const gross = dec(t.amount);
  const withheld = dec(t.tax);
  return {
    assetId: t.assetId!,
    currency,
    day,
    gross: gross.toNumber(),
    withheld: withheld.toNumber(),
    rate,
    grossTRY: rate === null ? null : gross.times(dec(rate)).toNumber(),
    withheldTRY: rate === null ? null : withheld.times(dec(rate)).toNumber(),
  };
}

/** Turkey–US tax treaty, article 10: at most 20% of a portfolio dividend. */
const US_TREATY_RATE = 0.2;

const total = (values: (number | null)[]) => values.reduce<number>((sum, v) => sum + (v ?? 0), 0);

export function buildTaxReport(input: TaxInput): TaxReport {
  const records = yearRecords(input);
  const sales = records.matches.map((m) => saleRow(m, input));
  const dividends = records.dividends.map((t) => dividendRow(t, input));
  const complete =
    sales.every((s) => s.gainTRY !== null) && dividends.every((d) => d.grossTRY !== null);
  const threshold = TAX_YEARS[input.year]?.dividendThreshold ?? null;

  const salesGain = complete ? cents(total(sales.map((s) => s.gainTRY))) : null;
  const dividendSum = complete ? cents(total(dividends.map((d) => d.grossTRY))) : null;
  const withheld = complete ? cents(total(dividends.map((d) => d.withheldTRY))) : null;

  // Share gains have no threshold; losses of the year are netted against them.
  const declaredSales = salesGain === null ? null : Math.max(0, salesGain);
  const declaredDividends =
    dividendSum === null || threshold === null ? null : dividendSum > threshold ? dividendSum : 0;
  const declared =
    declaredSales === null || declaredDividends === null
      ? null
      : cents(declaredSales + declaredDividends);

  let estimate: TaxEstimate | null = null;
  if (declared !== null) {
    const tax = incomeTax(input.year, declared)!;
    const share = declared > 0 ? declaredDividends! / declared : 0;
    const withinTreaty = Math.min(withheld!, declaredDividends! * US_TREATY_RATE);
    const credit = cents(Math.min(declaredDividends! > 0 ? withinTreaty : 0, tax * share));
    estimate = { tax, credit, due: cents(tax - credit) };
  }

  return {
    year: input.year,
    sales,
    dividends,
    complete,
    salesGainTRY: salesGain,
    missingPpi: [
      ...new Set(
        records.matches
          .flatMap((m) => [m.buyDay, m.sellDay].map((d) => previousMonth(d.slice(0, 7))))
          .filter((month) => !ppiIndex(month, input.newerPpi)),
      ),
    ].sort(),
    dividendsTRY: dividendSum,
    withheldTRY: withheld,
    threshold,
    declaredSalesTRY: declaredSales,
    declaredDividendsTRY: declaredDividends,
    declaredTRY: declared,
    estimate,
  };
}
