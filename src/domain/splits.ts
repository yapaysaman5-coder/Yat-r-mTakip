import type { Dec } from './decimal';
import { buildLedger } from './ledger';
import { trDay, trDayStart } from './order';
import type { SplitEvent } from './series';
import type { Transaction } from './types';

/** Days around the source's split date within which a user's SPLIT record counts as the same event. */
const MATCH_WINDOW_DAYS = 3;

function dayDiff(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
}

export interface SplitSuggestion extends SplitEvent {
  /** Units held when the split happened (before it). */
  held: Dec;
}

/** How a dismissed suggestion is remembered. */
export const splitKey = (s: Pick<SplitEvent, 'assetId' | 'date'>) => `${s.assetId}|${s.date}`;

/**
 * Splits / bonus issues reported by the data source that happened while the user held the
 * asset but have no matching SPLIT transaction (doc §13.1). Two reports of one asset a few
 * days apart (two sources) are one split. `dismissed` holds `splitKey`s the person said no to.
 */
export function suggestMissingSplits(
  txns: readonly Transaction[],
  providerSplits: readonly SplitEvent[],
  { dismissed }: { dismissed?: ReadonlySet<string> } = {},
): SplitSuggestion[] {
  const out: SplitSuggestion[] = [];
  const no = [...(dismissed ?? [])].map((k) => k.split('|'));
  const near = (a: string, b: string) => dayDiff(a, b) <= MATCH_WINDOW_DAYS;
  for (const s of providerSplits) {
    const recorded = txns.some(
      (t) => t.type === 'SPLIT' && t.assetId === s.assetId && near(trDay(t.ts), s.date),
    );
    if (recorded) continue;
    if (no.some(([id, date]) => id === s.assetId && near(date, s.date))) continue;
    if (out.some((o) => o.assetId === s.assetId && near(o.date, s.date))) continue;
    // Held at the start of the ex-date (Istanbul midnight)?
    const held = buildLedger(txns, { before: trDayStart(s.date) }).positions.get(
      s.assetId,
    )?.quantity;
    if (held && held.gt(0)) out.push({ ...s, held });
  }
  return out;
}

/** The SPLIT transaction to add when the user accepts a suggestion. */
export function splitTransactionFor(s: SplitEvent, id: string): Transaction {
  return {
    id,
    type: 'SPLIT',
    // Istanbul midnight of the ex-date, so the split applies before that day's trades.
    ts: new Date(trDayStart(s.date)).toISOString(),
    assetId: s.assetId,
    splitRatio: s.ratio,
  };
}
