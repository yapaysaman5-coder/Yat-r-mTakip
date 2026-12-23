import { dec, type Dec, type DecInput } from './decimal';
import { addDays } from './series';

/**
 * Holdings priced by their terms or by the person rather than by a market source
 * (docs/01-PROJE-DOKUMANI.md §6.24): a time deposit, a discount bill held to maturity, and a
 * bond or eurobond whose price the person copies from the bank.
 *
 * Units: a deposit counts lira (quantity = principal, price 1 on the first day); a bill and a
 * bond count nominal (quantity = nominal, price per 1 nominal; forms show it per 100).
 * Prices are derived from these terms, so a backup carries them and they are rebuilt anywhere.
 */
export type CustomTerms =
  | {
      kind: 'deposit';
      /** Value day: interest runs from here… */
      start: string;
      /** …to maturity (vade sonu). */
      end: string;
      /** Gross yearly rate in percent, as the bank quotes it (e.g. "42.5"). */
      rate: string;
      /** Withholding on the interest in percent (from the bank's statement). */
      taxPct: string;
    }
  | {
      kind: 'bill';
      start: string;
      end: string;
      /** Purchase price per 100 nominal; the bill redeems at 100. */
      buyPrice: string;
      taxPct: string;
    }
  | {
      kind: 'bond';
      /** Maturity, for information (optional). */
      end?: string;
      /** Prices per 1 nominal the person entered: [day, price], oldest first. */
      marks: [string, string][];
    };

export type CustomKind = CustomTerms['kind'];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);
const isNum = (v: unknown, min = 0, max = Infinity): v is string =>
  typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) && +v >= min && +v <= max;

/** Calendar days from one day to another. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** Terms as stored (asset meta, a backup): anything else is refused. */
export function validCustomTerms(v: unknown): v is CustomTerms {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const t = v as Record<string, unknown>;
  switch (t.kind) {
    case 'deposit':
      return (
        isDay(t.start) &&
        isDay(t.end) &&
        t.end > t.start &&
        isNum(t.rate, 0, 1000) &&
        isNum(t.taxPct, 0, 100)
      );
    case 'bill':
      return (
        isDay(t.start) &&
        isDay(t.end) &&
        t.end > t.start &&
        isNum(t.buyPrice, 0.01, 100) &&
        isNum(t.taxPct, 0, 100)
      );
    case 'bond':
      return (
        (t.end === undefined || isDay(t.end)) &&
        Array.isArray(t.marks) &&
        t.marks.every(
          (m) => Array.isArray(m) && m.length === 2 && isDay(m[0]) && isNum(m[1], 0.000001),
        )
      );
    default:
      return false;
  }
}

/** The day interest or accrual stops (none for a bond priced by hand). */
export function maturityOf(t: CustomTerms): string | null {
  return t.kind === 'bond' ? (t.end ?? null) : t.end;
}

export function isMatured(t: CustomTerms, today: string): boolean {
  const end = maturityOf(t);
  return end !== null && today >= end;
}

/**
 * Deposit interest the way Turkish banks compute it: principal × rate × days / 36500, the
 * withholding taken from the interest, both rounded to kuruş.
 */
export function depositInterest(
  principal: DecInput,
  t: { start: string; end: string; rate: string; taxPct: string },
  day: string = t.end,
): { days: number; gross: Dec; tax: Dec; net: Dec } {
  const days = Math.max(0, Math.min(dayCount(t.start, day), dayCount(t.start, t.end)));
  const gross = dec(principal).times(t.rate).times(days).div(36500).toDecimalPlaces(2);
  const tax = gross.times(t.taxPct).div(100).toDecimalPlaces(2);
  return { days, gross, tax, net: gross.minus(tax) };
}

/**
 * A discount bill's value per 1 nominal on a day, at the constant yield its purchase price
 * implies: it grows from buyPrice/100 to 1 at maturity (P × (100/P)^(elapsed/term)), and the
 * withholding is taken from the gain so far.
 */
function billPrice(t: Extract<CustomTerms, { kind: 'bill' }>, day: string): number {
  const p0 = Number(t.buyPrice) / 100;
  const term = dayCount(t.start, t.end);
  const elapsed = Math.max(0, Math.min(dayCount(t.start, day), term));
  const gross = p0 * (1 / p0) ** (elapsed / term);
  return p0 + (gross - p0) * (1 - Number(t.taxPct) / 100);
}

/** Yearly yield a bill's purchase price implies: compound, and simple (as banks often quote). */
export function billYield(t: { start: string; end: string; buyPrice: string }): {
  compound: number;
  simple: number;
} {
  const term = dayCount(t.start, t.end);
  const ratio = 100 / Number(t.buyPrice);
  return { compound: ratio ** (365 / term) - 1, simple: ((ratio - 1) * 365) / term };
}

/** Price per unit on a day (null before a bond's first price). */
export function customPrice(t: CustomTerms, day: string): number | null {
  switch (t.kind) {
    case 'deposit': {
      // Per lira, unrounded: the bank's kuruş rounding is applied to the whole sum.
      const days = Math.max(0, Math.min(dayCount(t.start, day), dayCount(t.start, t.end)));
      return 1 + ((Number(t.rate) * days) / 36500) * (1 - Number(t.taxPct) / 100);
    }
    case 'bill':
      return billPrice(t, day);
    case 'bond': {
      let last: number | null = null;
      for (const [d, p] of t.marks) if (d <= day) last = Number(p);
      return last;
    }
  }
}

/**
 * Daily closes the terms give from `from` to `to` (both included): every calendar day of a
 * deposit or bill up to maturity (flat after it, which the series carries forward), and the
 * days a bond's price was entered.
 */
export function customCloses(
  t: CustomTerms,
  from: string,
  to: string,
): (readonly [date: string, close: number])[] {
  if (t.kind === 'bond') {
    return t.marks.filter(([d]) => d >= from && d <= to).map(([d, p]) => [d, Number(p)] as const);
  }
  const first = t.start > from ? t.start : from;
  const last = t.end < to ? t.end : to;
  const out: (readonly [string, number])[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) out.push([d, customPrice(t, d)!]);
  return out;
}

/** A bond with one more price (replacing that day's), kept in day order. */
export function withMark(t: Extract<CustomTerms, { kind: 'bond' }>, day: string, price: string) {
  const marks = t.marks.filter(([d]) => d !== day);
  marks.push([day, price]);
  marks.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return { ...t, marks };
}
