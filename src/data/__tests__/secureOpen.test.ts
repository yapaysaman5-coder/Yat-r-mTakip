import { beforeEach, describe, expect, it, jest } from '@jest/globals';

/**
 * The encrypted database's decisions (src/data/db/secureOpen.ts), on a fake SQLite that behaves
 * like SQLCipher where it matters: a plain file does not open with a key, an encrypted one opens
 * only with its own key, `sqlcipher_export` copies every table and the schema version is set by
 * hand. The SQL itself was run against the SQLCipher that expo-sqlite builds (4.17).
 */

type Disk = Map<string, { key: string | null; tables: Record<string, number>; version: number }>;
const mockDisk: Disk = new Map();
const mockSecure = new Map<string, string>();
let mockSecureFails = false;
let mockExportDropsRows = false;
const mockDir = '/data/files/SQLite';
const mockNameOf = (uri: string) => uri.replace(`file://${mockDir}/`, '');

jest.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: '/data/files/SQLite',
  openDatabaseAsync: async (name: string) => {
    let key: string | null = null;
    let attached: { path: string; key: string } | null = null;
    let closed = false;
    const file = () => {
      if (!mockDisk.has(name)) mockDisk.set(name, { key, tables: {}, version: 0 });
      return mockDisk.get(name)!;
    };
    const check = () => {
      if (closed) throw new Error('closed');
      const f = file();
      if (f.key !== key) throw new Error('file is not a database (code 26)');
      return f;
    };
    return {
      execAsync: async (sql: string) => {
        const k = /^PRAGMA key = "x'([0-9A-F]+)'"/.exec(sql);
        if (k) {
          key = k[1];
          return;
        }
        const a = /^ATTACH DATABASE '([^']+)' AS enc KEY "x'([0-9A-F]+)'"/.exec(sql);
        if (a) {
          attached = { path: a[1], key: a[2] };
          return;
        }
        const v = /^PRAGMA enc\.user_version = (\d+)/.exec(sql);
        if (v) {
          mockDisk.get(attached!.path.replace(`${mockDir}/`, ''))!.version = Number(v[1]);
          return;
        }
        if (sql.startsWith('DETACH')) attached = null;
        else check();
      },
      getFirstAsync: async (sql: string) => {
        const f = check();
        if (sql.includes("sqlcipher_export('enc')")) {
          mockDisk.set(attached!.path.replace(`${mockDir}/`, ''), {
            key: attached!.key,
            tables: mockExportDropsRows ? { ...f.tables, txn: 0 } : { ...f.tables },
            version: 0,
          });
          return {};
        }
        if (sql.startsWith('PRAGMA user_version')) return { user_version: f.version };
        const t = /FROM main\."([^"]+)"/.exec(sql);
        if (t) return { n: f.tables[t[1]] };
        return { n: Object.keys(f.tables).length };
      },
      getAllAsync: async () => Object.keys(check().tables).map((n) => ({ name: n })),
      closeAsync: async () => {
        closed = true;
      },
    };
  },
}));

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(mockUri: string) {
      this.uri = mockUri;
    }
    get exists() {
      return mockDisk.has(mockNameOf(this.uri));
    }
    delete() {
      mockDisk.delete(mockNameOf(this.uri));
    }
    async move(to: { uri: string }) {
      mockDisk.set(mockNameOf(to.uri), mockDisk.get(mockNameOf(this.uri))!);
      mockDisk.delete(mockNameOf(this.uri));
    }
  },
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => {
    if (mockSecureFails) throw new Error('Keystore unavailable');
    return mockSecure.get(k) ?? null;
  },
  setItemAsync: async (k: string, v: string) => {
    mockSecure.set(k, v);
  },
}));

jest.mock('expo-crypto', () => ({
  getRandomBytesAsync: async (n: number) => new Uint8Array(n).fill(0xab),
}));

// eslint-disable-next-line import/first
import { lastOpenReport, openSecureDatabase } from '../db/secureOpen';

const KEY = 'AB'.repeat(32);
const NAME = 'yatirim.db';

beforeEach(() => {
  mockDisk.clear();
  mockSecure.clear();
  mockSecureFails = false;
  mockExportDropsRows = false;
});

describe('encrypted database', () => {
  it('a new phone: makes a key and an encrypted database', async () => {
    const db = await openSecureDatabase(NAME);
    expect(mockSecure.get('yatirim-takip.db-key.v1')).toBe(KEY);
    await db.getFirstAsync('SELECT 1');
    expect(mockDisk.get(NAME)?.key).toBe(KEY);
    expect(lastOpenReport()).toEqual({ state: 'new' });
  });

  it('opens an encrypted database with its key', async () => {
    mockSecure.set('yatirim-takip.db-key.v1', KEY);
    mockDisk.set(NAME, { key: KEY, tables: { txn: 12 }, version: 9 });
    const db = await openSecureDatabase(NAME);
    expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: 9 });
    expect(lastOpenReport()).toEqual({ state: 'encrypted' });
  });

  it('encrypts a database from before, keeping every row and the schema version', async () => {
    mockDisk.set(NAME, { key: null, tables: { txn: 120, portfolio: 2, alert: 0 }, version: 9 });
    const db = await openSecureDatabase(NAME);
    expect(mockDisk.get(NAME)).toEqual({
      key: KEY,
      tables: { txn: 120, portfolio: 2, alert: 0 },
      version: 9,
    });
    expect([...mockDisk.keys()]).toEqual([NAME]); // the plain file and the copy are gone
    expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: 9 });
    expect(lastOpenReport()).toEqual({ state: 'migrated', tables: 3 });
  });

  it('an encrypted copy that misses rows: the plain database stays and is used', async () => {
    mockDisk.set(NAME, { key: null, tables: { txn: 120 }, version: 9 });
    mockExportDropsRows = true;
    const db = await openSecureDatabase(NAME);
    expect(mockDisk.get(NAME)).toEqual({ key: null, tables: { txn: 120 }, version: 9 });
    expect([...mockDisk.keys()]).toEqual([NAME]);
    expect(await db.getFirstAsync('PRAGMA user_version')).toEqual({ user_version: 9 });
    expect(lastOpenReport()).toMatchObject({
      state: 'plain',
      reason: expect.stringContaining('eksik'),
    });
  });

  it('never makes a new key when the mockSecure store cannot be read', async () => {
    mockSecure.set('yatirim-takip.db-key.v1', KEY);
    mockDisk.set(NAME, { key: KEY, tables: { txn: 5 }, version: 9 });
    mockSecureFails = true;
    await expect(openSecureDatabase(NAME)).rejects.toThrow('Keystore');
    expect(mockSecure.get('yatirim-takip.db-key.v1')).toBe(KEY);
    expect(mockDisk.get(NAME)?.key).toBe(KEY);
  });

  it('a database whose key is gone is kept aside, and an empty one starts', async () => {
    mockDisk.set(NAME, { key: 'FF'.repeat(32), tables: { txn: 5 }, version: 9 });
    const db = await openSecureDatabase(NAME);
    await db.getFirstAsync('SELECT 1');
    const report = lastOpenReport();
    expect(report?.state).toBe('unreadable');
    const keptAs = (report as { keptAs: string }).keptAs;
    expect(keptAs).toMatch(/^yatirim\.db\.okunamadi-\d{4}-\d{2}-\d{2}$/);
    expect(mockDisk.get(keptAs)).toEqual({ key: 'FF'.repeat(32), tables: { txn: 5 }, version: 9 });
    expect(mockDisk.get(NAME)).toEqual({ key: KEY, tables: {}, version: 0 });
  });
});
