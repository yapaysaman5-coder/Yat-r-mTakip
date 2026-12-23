import type { SqlExecutor } from '../db/driver';

/**
 * Alarms (schema 9, docs/01 §6.20):
 * - `price`: an asset's price reaches a level (`direction` up: at or above, down: at or below),
 * - `move`: an asset moves `value` (a fraction, 0.05 = %5) or more in a day,
 * - `portfolio`: a portfolio's value moves that much in a day.
 */
export type AlertKind = 'price' | 'move' | 'portfolio';
export type AlertDirection = 'up' | 'down' | 'both';

export interface Alert {
  id: string;
  kind: AlertKind;
  assetId: string | null;
  portfolioId: string | null;
  direction: AlertDirection;
  value: number;
  /** false: once (switched off after it fires); true: at most once a day. */
  repeat: boolean;
  enabled: boolean;
  createdAt: number;
  firedAt: number | null;
  /** The (TR) day it last fired. */
  firedDay: string | null;
}

interface AlertRow {
  id: string;
  kind: string;
  asset_id: string | null;
  portfolio_id: string | null;
  direction: string;
  value: number;
  repeat: number;
  enabled: number;
  created_at: number;
  fired_at: number | null;
  fired_day: string | null;
}

const KINDS: readonly AlertKind[] = ['price', 'move', 'portfolio'];
const DIRECTIONS: readonly AlertDirection[] = ['up', 'down', 'both'];

function fromRow(r: AlertRow): Alert | null {
  if (!KINDS.includes(r.kind as AlertKind) || !DIRECTIONS.includes(r.direction as AlertDirection))
    return null;
  return {
    id: r.id,
    kind: r.kind as AlertKind,
    assetId: r.asset_id,
    portfolioId: r.portfolio_id,
    direction: r.direction as AlertDirection,
    value: r.value,
    repeat: r.repeat === 1,
    enabled: r.enabled === 1,
    createdAt: r.created_at,
    firedAt: r.fired_at,
    firedDay: r.fired_day,
  };
}

export async function loadAlerts(db: SqlExecutor): Promise<Alert[]> {
  const rows = await db.all<AlertRow>('SELECT * FROM alert ORDER BY created_at');
  return rows.map(fromRow).filter((a): a is Alert => a !== null);
}

export async function saveAlert(db: SqlExecutor, a: Alert): Promise<void> {
  await db.run(
    `INSERT OR REPLACE INTO alert
       (id, kind, asset_id, portfolio_id, direction, value, repeat, enabled, created_at, fired_at, fired_day)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      a.id,
      a.kind,
      a.assetId,
      a.portfolioId,
      a.direction,
      a.value,
      a.repeat ? 1 : 0,
      a.enabled ? 1 : 0,
      a.createdAt,
      a.firedAt,
      a.firedDay,
    ],
  );
}

export async function deleteAlert(db: SqlExecutor, id: string): Promise<void> {
  await db.run('DELETE FROM alert WHERE id = ?', [id]);
}

/** Marks alarms fired (a one-time alarm is switched off). */
export async function markFired(
  db: SqlExecutor,
  fired: readonly { id: string; at: number; day: string; off: boolean }[],
): Promise<void> {
  for (const f of fired) {
    await db.run(
      `UPDATE alert SET fired_at = ?, fired_day = ?, enabled = CASE WHEN ? THEN 0 ELSE enabled END
       WHERE id = ?`,
      [f.at, f.day, f.off ? 1 : 0, f.id],
    );
  }
}

// ── Notifier state (what was already told: the day's summary, KAP filings) ──────────────────

export async function getNotifyState(db: SqlExecutor, key: string): Promise<string | null> {
  const r = await db.first<{ value: string }>('SELECT value FROM notify_state WHERE key = ?', [
    key,
  ]);
  return r?.value ?? null;
}

export async function setNotifyState(db: SqlExecutor, key: string, value: string): Promise<void> {
  await db.run('INSERT OR REPLACE INTO notify_state (key, value) VALUES (?, ?)', [key, value]);
}
