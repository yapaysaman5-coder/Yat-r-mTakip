import { getRandomBytesAsync } from 'expo-crypto';
import { File } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { defaultDatabaseDirectory, openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import { setOpenReport } from './openReport';

export { lastOpenReport } from './openReport';

/**
 * The encrypted database (docs/03-TEKNIK-MIMARI.md §9.1), Android and iOS only.
 *
 * - SQLCipher (AES-256) encrypts the whole file. Its key is 32 random bytes kept in the phone's
 *   secure store (Android Keystore), so it never leaves the phone and is not in Google's backup.
 * - A database from before encryption is copied into an encrypted one once (`sqlcipher_export`),
 *   checked table by table, and only then replaced.
 * - A file that opens neither with the key nor without one (the key is gone) is kept aside under
 *   another name, and an empty database starts; the app then offers its backup files.
 */

const KEY_NAME = 'yatirim-takip.db-key.v1';
const MIGRATION_SUFFIX = '.sifreleniyor';

const fileOf = (name: string) => new File(`file://${defaultDatabaseDirectory}/${name}`);
const pragmaKey = (hex: string) => `PRAGMA key = "x'${hex}'";`;
const NOT_A_DATABASE = /not a database|SQLITE_NOTADB|code 26\b/i;

function toHex(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out.toUpperCase();
}

async function newKey(): Promise<string> {
  const hex = toHex(await getRandomBytesAsync(32));
  await SecureStore.setItemAsync(KEY_NAME, hex);
  // Read back: a key that was not kept must never encrypt anything.
  if ((await SecureStore.getItemAsync(KEY_NAME)) !== hex) {
    throw new Error('Şifreleme anahtarı güvenli depoya yazılamadı.');
  }
  return hex;
}

/**
 * Whether this connection can read the file: false only when SQLite says it is not a database
 * (wrong key, or plain file opened with a key); any other error is thrown, never taken for it.
 */
async function readable(db: SQLiteDatabase): Promise<boolean> {
  try {
    await db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
    return true;
  } catch (error) {
    if (NOT_A_DATABASE.test(String((error as Error)?.message ?? error))) return false;
    throw error;
  }
}

async function openWithKey(name: string, hex: string, probe = false): Promise<SQLiteDatabase> {
  const db = await openDatabaseAsync(name, probe ? { useNewConnection: true } : undefined);
  await db.execAsync(pragmaKey(hex));
  return db;
}

async function tableCounts(db: SQLiteDatabase, schema = 'main'): Promise<Map<string, number>> {
  const tables = await db.getAllAsync<{ name: string }>(
    `SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
  );
  const out = new Map<string, number>();
  for (const t of tables) {
    const row = await db.getFirstAsync<{ n: number }>(
      `SELECT count(*) AS n FROM ${schema}."${t.name.replace(/"/g, '""')}"`,
    );
    out.set(t.name, row?.n ?? 0);
  }
  return out;
}

/** Copies a plain database into an encrypted one, checks it, then puts it in its place. */
async function encryptInPlace(plain: SQLiteDatabase, name: string, hex: string): Promise<number> {
  const tmpName = name + MIGRATION_SUFFIX;
  const tmp = fileOf(tmpName);
  if (tmp.exists) tmp.delete();

  await plain.execAsync('PRAGMA wal_checkpoint(TRUNCATE);');
  const version =
    (await plain.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0;
  const before = await tableCounts(plain);
  const path = `${defaultDatabaseDirectory}/${tmpName}`.replace(/'/g, "''");
  await plain.execAsync(`ATTACH DATABASE '${path}' AS enc KEY "x'${hex}'";`);
  try {
    await plain.getFirstAsync("SELECT sqlcipher_export('enc')");
    await plain.execAsync(`PRAGMA enc.user_version = ${Math.trunc(version)};`);
  } finally {
    await plain.execAsync('DETACH DATABASE enc;');
  }
  await plain.closeAsync();

  // The copy must open with the key alone and hold every row.
  const copy = await openWithKey(tmpName, hex, true);
  try {
    if (!(await readable(copy))) throw new Error('Şifreli kopya açılamadı.');
    const after = await tableCounts(copy);
    const v = (await copy.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))
      ?.user_version;
    const same =
      v === version &&
      after.size === before.size &&
      [...before].every(([table, n]) => after.get(table) === n);
    if (!same) throw new Error('Şifreli kopya eksik çıktı; düz veritabanı yerinde bırakıldı.');
  } finally {
    await copy.closeAsync();
  }

  // Swap: the plain file (and its journal) goes, the encrypted copy takes its name.
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const f = fileOf(name + suffix);
    if (f.exists) f.delete();
  }
  await tmp.move(fileOf(name));
  return before.size;
}

/** Opens the app database encrypted, encrypting an older plain one first. */
export async function openSecureDatabase(name: string): Promise<SQLiteDatabase> {
  // A failure to read the secure store is thrown: a key is never made up over a lost one.
  let hex = await SecureStore.getItemAsync(KEY_NAME);

  if (!fileOf(name).exists) {
    hex ??= await newKey();
    setOpenReport({ state: 'new' });
    return openWithKey(name, hex);
  }

  if (hex) {
    const probe = await openWithKey(name, hex, true);
    const ok = await readable(probe);
    await probe.closeAsync();
    if (ok) {
      setOpenReport({ state: 'encrypted' });
      return openWithKey(name, hex);
    }
  }

  // Not readable with the key: a database from before encryption?
  const plain = await openDatabaseAsync(name, { useNewConnection: true });
  if (await readable(plain)) {
    hex ??= await newKey();
    try {
      const tables = await encryptInPlace(plain, name, hex);
      setOpenReport({ state: 'migrated', tables });
      return openWithKey(name, hex);
    } catch (error) {
      // The plain file is untouched until the checked copy replaces it: keep using it.
      await plain.closeAsync().catch(() => undefined);
      const leftover = fileOf(name + MIGRATION_SUFFIX);
      if (leftover.exists) leftover.delete();
      setOpenReport({ state: 'plain', reason: String((error as Error)?.message ?? error) });
      return openDatabaseAsync(name);
    }
  }
  await plain.closeAsync();

  // Neither: its key is gone. Keep the file (nothing is deleted) and start an empty database.
  const keptAs = `${name}.okunamadi-${new Date().toISOString().slice(0, 10)}`;
  for (const suffix of ['-wal', '-shm', '-journal']) {
    const f = fileOf(name + suffix);
    if (f.exists) await f.move(fileOf(keptAs + suffix));
  }
  await fileOf(name).move(fileOf(keptAs));
  hex ??= await newKey();
  setOpenReport({ state: 'unreadable', keptAs });
  return openWithKey(name, hex);
}
