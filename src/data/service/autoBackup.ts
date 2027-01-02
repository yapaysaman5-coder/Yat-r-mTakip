import { trDay } from '@/domain/order';

import type { SqlDriver, SqlExecutor } from '../db/driver';

import { exportBackup, parseBackup, type BackupSummary } from './backup';

/**
 * Automatic backups (docs/01-PROJE-DOKUMANI.md §6.21): once a week the same JSON file as
 * Ayarlar › Veri › Yedeği dışa aktar is written to the app's own folder (files/yedek/), the
 * last four are kept. Android's backup to the Google account carries only this folder.
 *
 * Nothing is written while there is no record of the person's own: a fresh or emptied
 * database must never push real backups out.
 */

export const AUTO_PREFIX = 'otomatik-';
export const AUTO_KEEP = 4;
/** Copies of what a restore replaced, so a wrong file picked can be taken back. */
export const SAFETY_PREFIX = 'onceki-';
export const SAFETY_KEEP = 3;
export const AUTO_EVERY_DAYS = 7;
/** Days without a backup outside the phone before the reminder shows. */
export const REMIND_AFTER_DAYS = 30;
const DAY = 86_400_000;

/** Where the files are: the app's folder on the phone, a map in tests. */
export interface BackupStore {
  list(): Promise<string[]>;
  read(name: string): Promise<string>;
  write(name: string, text: string): Promise<void>;
  remove(name: string): Promise<void>;
}

export const autoBackupName = (now: Date) => `${AUTO_PREFIX}${trDay(now)}.json`;

export function autoBackupDue(lastAt: string | null, now: Date): boolean {
  if (!lastAt) return true;
  const last = Date.parse(lastAt);
  return !Number.isFinite(last) || now.getTime() - last >= AUTO_EVERY_DAYS * DAY;
}

/** The person's own records: transactions in their portfolios (not the example one). */
export async function ownRecords(
  db: SqlExecutor,
): Promise<{ count: number; first: string | null }> {
  const row = await db.first<{ n: number; first: string | null }>(
    `SELECT COUNT(*) AS n, MIN(t.created_at) AS first
     FROM txn t JOIN portfolio p ON p.id = t.portfolio_id WHERE p.kind = 'user'`,
  );
  return { count: row?.n ?? 0, first: row?.first ?? null };
}

/** Writes this week's file and keeps the newest four; null when there is nothing to keep. */
export async function writeAutoBackup(
  db: SqlDriver,
  store: BackupStore,
  { now = new Date(), settings }: { now?: Date; settings?: Record<string, unknown> } = {},
): Promise<{ name: string; transactions: number } | null> {
  if ((await ownRecords(db)).count === 0) return null;
  const file = await exportBackup(db, { now, settings });
  const autoNames = async () =>
    (await store.list())
      .filter((n) => n.startsWith(AUTO_PREFIX) && n.endsWith('.json'))
      .sort()
      .reverse();
  let name = autoBackupName(now);
  // Never over a fuller file of the same day (e.g. written before the data was reset).
  if ((await autoNames()).includes(name)) {
    if ((await recordCount(store, name)) > file.transactions.length) {
      name = name.replace('.json', 'b.json');
    }
  }
  await store.write(name, JSON.stringify(file));

  // The newest four are kept, and the fullest one however old: after starting over, a few
  // weeks of small files must not push the only full copy out.
  const autos = await autoNames();
  let fullest = autos[0];
  let most = -1;
  for (const n of autos) {
    const count = await recordCount(store, n);
    if (count > most) [fullest, most] = [n, count];
  }
  for (const old of autos.slice(AUTO_KEEP)) {
    if (old !== fullest) await store.remove(old);
  }
  return { name, transactions: file.transactions.length };
}

/** The records as they are now, kept just before a restore replaces them. */
export async function writeSafetyCopy(
  db: SqlDriver,
  store: BackupStore,
  { now = new Date(), settings }: { now?: Date; settings?: Record<string, unknown> } = {},
): Promise<{ name: string } | null> {
  if ((await ownRecords(db)).count === 0) return null;
  const name = `${SAFETY_PREFIX}${now.toISOString().replace(/[:.]/g, '-')}.json`;
  await store.write(name, JSON.stringify(await exportBackup(db, { now, settings })));
  const copies = (await store.list()).filter((n) => n.startsWith(SAFETY_PREFIX)).sort();
  for (const old of copies.slice(0, -SAFETY_KEEP)) await store.remove(old);
  return { name };
}

/** How many records a stored file holds (-1 when it cannot be read). */
async function recordCount(store: BackupStore, name: string): Promise<number> {
  try {
    const list = (JSON.parse(await store.read(name)) as { transactions?: unknown }).transactions;
    return Array.isArray(list) ? list.length : -1;
  } catch {
    return -1;
  }
}

export interface StoredBackup {
  name: string;
  summary: BackupSummary | null;
  /** Why it cannot be restored (an unreadable or damaged file). */
  problem?: string;
}

/** The backup files on the phone, newest first, each checked as a restore would. */
export async function listStoredBackups(store: BackupStore): Promise<StoredBackup[]> {
  const names = (await store.list())
    .filter((n) => n.endsWith('.json'))
    .sort()
    .reverse();
  const out: StoredBackup[] = [];
  for (const name of names) {
    try {
      const parsed = parseBackup(await store.read(name));
      out.push(
        parsed.ok
          ? { name, summary: parsed.summary }
          : { name, summary: null, problem: parsed.error },
      );
    } catch (error) {
      out.push({ name, summary: null, problem: String((error as Error)?.message ?? error) });
    }
  }
  return out;
}

/**
 * Whether to remind the person to keep a backup outside the phone: they have records, the last
 * one they shared (or, if never, their first record) is a month old, and it was not put off.
 */
export function backupReminderDue({
  records,
  firstRecordAt,
  externalAt,
  snoozedUntil,
  now,
}: {
  records: number;
  firstRecordAt: string | null;
  externalAt: string | null;
  snoozedUntil: string | null;
  now: Date;
}): boolean {
  if (records === 0) return false;
  if (snoozedUntil && Date.parse(snoozedUntil) > now.getTime()) return false;
  const since = externalAt ?? firstRecordAt;
  if (!since) return false;
  return now.getTime() - Date.parse(since) >= REMIND_AFTER_DAYS * DAY;
}
