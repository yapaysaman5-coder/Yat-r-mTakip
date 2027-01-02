import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { seedDemo } from '../demo/seed';
import { insertPortfolio } from '../repo/portfolios';
import {
  autoBackupDue,
  autoBackupName,
  backupReminderDue,
  listStoredBackups,
  SAFETY_PREFIX,
  writeAutoBackup,
  writeSafetyCopy,
  type BackupStore,
} from '../service/autoBackup';
import { saveTransaction } from '../service/transactions';

const NOW = new Date('2026-12-23T09:00:00Z');
const day = (d: number) => new Date(NOW.getTime() + d * 86_400_000);

function memoryStore(files: Record<string, string> = {}) {
  const store: BackupStore & { files: Record<string, string> } = {
    files,
    list: async () => Object.keys(files),
    read: async (n) => {
      if (!(n in files)) throw new Error('yok');
      return files[n];
    },
    write: async (n, t) => {
      files[n] = t;
    },
    remove: async (n) => {
      delete files[n];
    },
  };
  return store;
}

async function db({ own = true } = {}) {
  const d = openNodeDriver();
  await migrate(d);
  await seedDemo(d, { now: NOW });
  await insertPortfolio(d, {
    id: 'main',
    name: 'Ana Portföy',
    kind: 'user',
    sortOrder: 0,
    seriesDirtyFrom: null,
    createdAt: NOW.toISOString(),
  });
  if (own) {
    await saveTransaction(
      d,
      'main',
      { id: '', type: 'DEPOSIT', ts: '2026-12-01T07:00:00Z', amount: '5000' },
      { now: NOW },
    );
  }
  return d;
}

describe('automatic backups', () => {
  it('is due a week after the last one', () => {
    expect(autoBackupDue(null, NOW)).toBe(true);
    expect(autoBackupDue(day(-6).toISOString(), NOW)).toBe(false);
    expect(autoBackupDue(day(-7).toISOString(), NOW)).toBe(true);
    expect(autoBackupName(new Date('2026-12-23T22:30:00Z'))).toBe('otomatik-2026-12-24.json');
  });

  it('writes a restorable file and keeps the newest four', async () => {
    const d = await db();
    const store = memoryStore({
      'otomatik-2026-11-18.json': '{}',
      'otomatik-2026-11-25.json': '{}',
      'otomatik-2026-12-02.json': '{}',
      'otomatik-2026-12-09.json': '{}',
      'yatirim-takip-yedek-2026-10-01.json': '{}', // one the person saved: never removed
    });
    expect(await writeAutoBackup(d, store, { now: NOW })).toEqual({
      name: 'otomatik-2026-12-23.json',
      transactions: expect.any(Number),
    });
    expect(Object.keys(store.files).sort()).toEqual([
      'otomatik-2026-11-25.json',
      'otomatik-2026-12-02.json',
      'otomatik-2026-12-09.json',
      'otomatik-2026-12-23.json',
      'yatirim-takip-yedek-2026-10-01.json',
    ]);
    const list = await listStoredBackups(store);
    expect(list[0]).toEqual({
      name: 'yatirim-takip-yedek-2026-10-01.json',
      summary: null,
      problem: 'NOT_A_BACKUP',
    });
    expect(list.find((b) => b.name === 'otomatik-2026-12-23.json')?.summary).toMatchObject({
      portfolios: 2,
      exportedAt: NOW.toISOString(),
    });
  });

  it('writes nothing while only the example portfolio has records', async () => {
    const d = await db({ own: false });
    const store = memoryStore({ 'otomatik-2026-12-09.json': '{}' });
    expect(await writeAutoBackup(d, store, { now: NOW })).toBeNull();
    expect(Object.keys(store.files)).toEqual(['otomatik-2026-12-09.json']);
  });

  it('reminds to keep a copy outside the phone after a month', () => {
    const base = {
      records: 10,
      firstRecordAt: day(-40).toISOString(),
      externalAt: null,
      snoozedUntil: null,
      now: NOW,
    };
    expect(backupReminderDue(base)).toBe(true);
    expect(backupReminderDue({ ...base, records: 0 })).toBe(false);
    expect(backupReminderDue({ ...base, firstRecordAt: day(-10).toISOString() })).toBe(false);
    expect(backupReminderDue({ ...base, externalAt: day(-29).toISOString() })).toBe(false);
    expect(backupReminderDue({ ...base, externalAt: day(-31).toISOString() })).toBe(true);
    expect(backupReminderDue({ ...base, snoozedUntil: day(3).toISOString() })).toBe(false);
  });
});

describe('the copy written before a restore', () => {
  it('keeps what is about to be replaced, and the three newest of them', async () => {
    const d = await db();
    const store = memoryStore();
    const first = await writeSafetyCopy(d, store, { now: day(0) });
    expect(first?.name.startsWith(SAFETY_PREFIX)).toBe(true);
    const [listed] = await listStoredBackups(store);
    expect(listed.summary?.transactions).toBeGreaterThan(0);

    for (const n of [1, 2, 3]) await writeSafetyCopy(d, store, { now: day(n) });
    expect((await store.list()).length).toBe(3);
    expect(await store.list()).not.toContain(first!.name);
  });

  it('is not written when there is nothing of the person’s own to lose', async () => {
    const store = memoryStore();
    expect(await writeSafetyCopy(await db({ own: false }), store, { now: NOW })).toBeNull();
    expect(await store.list()).toEqual([]);
  });
});
