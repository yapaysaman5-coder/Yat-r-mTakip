import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';

import { createDriver, type SqlDriver, type SqlValue } from './driver';

const args = (params?: readonly SqlValue[]) => (params ?? []) as SqlValue[];

/**
 * Opens (or creates) the app database with expo-sqlite: encrypted on the phone (secureOpen.ts),
 * plain in the web preview (SQLCipher has no web build; the preview holds no real records).
 */
export async function openExpoDriver(name: string): Promise<SqlDriver> {
  const db =
    Platform.OS === 'web'
      ? await openDatabaseAsync(name)
      : await (await import('./secureOpen')).openSecureDatabase(name);
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  return createDriver({
    run: async (sql, params) => {
      const r = await db.runAsync(sql, args(params));
      return { changes: r.changes };
    },
    all: <T>(sql: string, params?: readonly SqlValue[]) => db.getAllAsync<T>(sql, args(params)),
    first: <T>(sql: string, params?: readonly SqlValue[]) => db.getFirstAsync<T>(sql, args(params)),
    exec: (sql) => db.execAsync(sql),
    close: () => db.closeAsync(),
  });
}
