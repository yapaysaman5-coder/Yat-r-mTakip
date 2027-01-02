import { cleanDrawings, type Drawing } from '@/chart/core/drawings';
import { getDatabase } from '@/data/database';
import { usesMockPrices } from '@/data/market';
import {
  autoBackupDue,
  backupReminderDue,
  listStoredBackups,
  ownRecords,
  writeAutoBackup,
  writeSafetyCopy,
  type StoredBackup,
} from '@/data/service/autoBackup';
import {
  backupFileName,
  exportBackup,
  importBackup,
  parseBackup,
  portfolioAfterRestore,
  type BackupFile,
  type ParsedBackup,
} from '@/data/service/backup';
import { phoneBackupStore, shareBackupFile } from '@/lib/backupFile';

import { useAlerts } from './alerts';
import { useMarketStore } from './market';
import { usePortfolioStore } from './portfolio';
import { settingsForBackup, useSettings } from './settings';

/**
 * Backups from the screens (docs/01-PROJE-DOKUMANI.md §6.21): sharing one out of the phone,
 * the weekly file on the phone, restoring, and the monthly reminder. The web preview has no
 * files of its own: there the weekly backup and the stored list do nothing.
 */

/** Writes the backup and opens the share menu; remembered as a copy outside the phone. */
export async function shareBackup(): Promise<void> {
  const file = await exportBackup(await getDatabase(), { settings: settingsForBackup() });
  await shareBackupFile(backupFileName(), JSON.stringify(file, null, 1));
  const s = useSettings.getState();
  s.setExternalBackupAt(new Date().toISOString());
  s.setBackupRemindAfter(null);
}

/** Replaces everything with the backup's records and settings, then reads them all again. */
export async function restoreBackup(backup: BackupFile): Promise<void> {
  const market = useMarketStore.getState();
  await market.pause();
  try {
    // A wrong file picked must not cost the records: what is here now is kept first.
    if (!usesMockPrices()) {
      await writeSafetyCopy(await getDatabase(), phoneBackupStore, {
        settings: settingsForBackup(),
      });
    }
    await importBackup(await getDatabase(), backup);
    const s = backup.settings;
    if (s) {
      // Drawings come back checked, one asset at a time (a file is outside data).
      const raw = s.chartDrawings;
      const chartDrawings: Record<string, Drawing[]> = {};
      if (raw && typeof raw === 'object') {
        for (const [id, list] of Object.entries(raw)) {
          const clean = cleanDrawings(list);
          if (clean.length) chartDrawings[id] = clean;
        }
      }
      const dismissed = Array.isArray(s.dividendDismissed)
        ? { dividendDismissed: s.dividendDismissed.filter((k) => typeof k === 'string') }
        : {};
      const noSplits = Array.isArray(s.splitDismissed)
        ? { splitDismissed: s.splitDismissed.filter((k) => typeof k === 'string') }
        : {};
      useSettings.setState({
        ...s,
        chartDrawings,
        ...dismissed,
        ...noSplits,
      });
    }
    useSettings.setState({ activePortfolioId: portfolioAfterRestore(backup) });
    await usePortfolioStore.getState().reload();
    await useAlerts.getState().reload();
  } finally {
    market.resume();
  }
}

let running: Promise<{ name: string } | null> | null = null;

/** This week's file, if due (or `force`); at most one at a time. */
export function autoBackupNow({ force = false } = {}): Promise<{ name: string } | null> {
  if (usesMockPrices()) return Promise.resolve(null);
  running ??= (async () => {
    const s = useSettings.getState();
    const now = new Date();
    if (!force && (!s.autoBackup || !autoBackupDue(s.autoBackupAt, now))) return null;
    const written = await writeAutoBackup(await getDatabase(), phoneBackupStore, {
      now,
      settings: settingsForBackup(),
    });
    if (written) useSettings.getState().setAutoBackupAt(now.toISOString());
    return written;
  })().finally(() => {
    running = null;
  });
  return running;
}

/** The backup files kept on the phone, newest first. */
export async function storedBackups(): Promise<StoredBackup[]> {
  if (usesMockPrices()) return [];
  return listStoredBackups(phoneBackupStore);
}

export async function readStoredBackup(name: string): Promise<ParsedBackup> {
  return parseBackup(await phoneBackupStore.read(name));
}

/** Whether to show the reminder to keep a backup outside the phone. */
export async function backupReminder(): Promise<boolean> {
  const s = useSettings.getState();
  const own = await ownRecords(await getDatabase());
  return backupReminderDue({
    records: own.count,
    firstRecordAt: own.first,
    externalAt: s.externalBackupAt,
    snoozedUntil: s.backupRemindAfter,
    now: new Date(),
  });
}

/** "Sonra": the reminder comes back in a month. */
export function snoozeBackupReminder(): void {
  useSettings.getState().setBackupRemindAfter(new Date(Date.now() + 30 * 86_400_000).toISOString());
}
