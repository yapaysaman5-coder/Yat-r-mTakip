import type { Currency } from '@/domain';

import type { SqlExecutor } from '../db/driver';

/** What a wealth item is; a debt counts against net worth. */
export type WealthKind = 'property' | 'vehicle' | 'receivable' | 'debt' | 'other';
export const WEALTH_KINDS: readonly WealthKind[] = [
  'property',
  'vehicle',
  'receivable',
  'debt',
  'other',
];

/**
 * Something the person owns or owes outside the portfolios (docs/01 §6.25): a home, a car, money
 * lent, a loan. Its value is the person's own estimate; it is not part of any return figure.
 */
export interface WealthItem {
  id: string;
  kind: WealthKind;
  name: string;
  /** Positive decimal as text; a debt is entered as what is owed. */
  value: string;
  currency: Currency;
  note?: string;
  sortOrder: number;
  /** When the value was last set (ISO). */
  updatedAt: string;
  createdAt: string;
}

interface Row {
  id: string;
  kind: WealthKind;
  name: string;
  value: string;
  currency: Currency;
  note: string | null;
  sort_order: number;
  updated_at: string;
  created_at: string;
}

const fromRow = (r: Row): WealthItem => ({
  id: r.id,
  kind: r.kind,
  name: r.name,
  value: r.value,
  currency: r.currency,
  ...(r.note ? { note: r.note } : {}),
  sortOrder: r.sort_order,
  updatedAt: r.updated_at,
  createdAt: r.created_at,
});

export async function loadWealth(db: SqlExecutor): Promise<WealthItem[]> {
  const rows = await db.all<Row>('SELECT * FROM wealth_item ORDER BY sort_order, created_at');
  return rows.map(fromRow);
}

export async function saveWealth(db: SqlExecutor, w: WealthItem): Promise<void> {
  await db.run(
    `INSERT INTO wealth_item (id, kind, name, value, currency, note, sort_order, updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET
       kind = excluded.kind, name = excluded.name, value = excluded.value,
       currency = excluded.currency, note = excluded.note, sort_order = excluded.sort_order,
       updated_at = excluded.updated_at`,
    [
      w.id,
      w.kind,
      w.name,
      w.value,
      w.currency,
      w.note ?? null,
      w.sortOrder,
      w.updatedAt,
      w.createdAt,
    ],
  );
}

export async function deleteWealth(db: SqlExecutor, id: string): Promise<void> {
  await db.run('DELETE FROM wealth_item WHERE id = ?', [id]);
}

/** Restoring a backup: the file's items replace the stored ones. */
export async function replaceWealth(db: SqlExecutor, items: readonly WealthItem[]): Promise<void> {
  await db.run('DELETE FROM wealth_item');
  for (const w of items) await saveWealth(db, w);
}

/** A stored or restored item that holds up. */
export function validWealthItem(v: unknown): v is WealthItem {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const w = v as Record<string, unknown>;
  const str = (x: unknown) => typeof x === 'string' && x.trim() !== '';
  return (
    str(w.id) &&
    WEALTH_KINDS.includes(w.kind as WealthKind) &&
    str(w.name) &&
    typeof w.value === 'string' &&
    Number.isFinite(Number(w.value)) &&
    Number(w.value) >= 0 &&
    ['TRY', 'USD', 'EUR'].includes(w.currency as string) &&
    (w.note === undefined || typeof w.note === 'string') &&
    typeof w.sortOrder === 'number' &&
    str(w.updatedAt) &&
    str(w.createdAt)
  );
}
