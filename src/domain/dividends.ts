import { dec, type Dec } from './decimal';
import { buildLedger } from './ledger';
import { trDay, trDayStart } from './order';
import type { Transaction } from './types';

/**
 * A cash dividend a data source reports (docs/01 §6.22): per share, in the asset's currency,
 * for the shares held at the start of the ex-date.
 */
export interface DividendEvent {
  assetId: string;
  /** Ex-date (hak kullanım), yyyy-mm-dd, Istanbul. */
  date: string;
  /** Gross per share. */
  gross: string;
  /**
   * Net per share after the withholding the source applied (BIST: the company's stopaj, 0 for
   * a GYO); null when the source does not say (US: the person's own treaty rate applies).
   */
  net: string | null;
}

export interface DividendSuggestion {
  event: DividendEvent;
  key: string;
  /** Shares held at the start of the ex-date. */
  quantity: Dec;
  /** Gross total for those shares. */
  gross: Dec;
  /** Net total, when the source gives a net amount. */
  net: Dec | null;
}

/** A DIVIDEND record from this many days before to this many after the ex-date is the same one. */
export const DIVIDEND_MATCH_BEFORE_DAYS = 5;
/** Long enough for a US payment date (2–5 weeks after the ex-date), short of the next quarter. */
export const DIVIDEND_MATCH_AFTER_DAYS = 45;

export function dividendKey(e: Pick<DividendEvent, 'assetId' | 'date'>): string {
  return `${e.assetId}|${e.date}`;
}

const dayNumber = (d: string) => Date.parse(`${d}T00:00:00Z`) / 86_400_000;

/**
 * Dividends the source reports for days the person held the asset, with no DIVIDEND record
 * near them and not dismissed: each is offered as "kaydedilsin mi?". Only ex-dates up to
 * today; newest first.
 */
export function suggestMissingDividends(
  txns: readonly Transaction[],
  events: readonly DividendEvent[],
  options: { today: string; dismissed?: ReadonlySet<string> },
): DividendSuggestion[] {
  const recorded = new Map<string, number[]>();
  for (const t of txns) {
    if (t.type !== 'DIVIDEND' || !t.assetId) continue;
    const list = recorded.get(t.assetId) ?? [];
    list.push(dayNumber(trDay(t.ts)));
    recorded.set(t.assetId, list);
  }
  const out: DividendSuggestion[] = [];
  for (const e of events) {
    if (e.date > options.today) continue;
    const key = dividendKey(e);
    if (options.dismissed?.has(key)) continue;
    const ex = dayNumber(e.date);
    const near = (recorded.get(e.assetId) ?? []).some(
      (d) => d >= ex - DIVIDEND_MATCH_BEFORE_DAYS && d <= ex + DIVIDEND_MATCH_AFTER_DAYS,
    );
    if (near) continue;
    const gross = dec(e.gross);
    if (!gross.gt(0)) continue;
    // Held at the start of the ex-date (Istanbul midnight): bought before it, not sold.
    const quantity = buildLedger(txns, { before: trDayStart(e.date) }).positions.get(
      e.assetId,
    )?.quantity;
    if (!quantity || !quantity.gt(0)) continue;
    out.push({
      event: e,
      key,
      quantity,
      gross: quantity.times(gross),
      net: e.net === null ? null : quantity.times(dec(e.net)),
    });
  }
  return out.sort((a, b) => (a.event.date < b.event.date ? 1 : -1));
}

/** The withholding rate the source's net implies (BIST), as a fraction; null when unknown. */
export function impliedWithholding(e: DividendEvent): number | null {
  if (e.net === null) return null;
  const g = Number(e.gross);
  const n = Number(e.net);
  if (!(g > 0) || !(n >= 0) || n > g) return null;
  return Math.round((1 - n / g) * 10_000) / 10_000;
}
