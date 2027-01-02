import { describe, expect, it } from '@jest/globals';

import { priceText } from '@/components/form/numbers';
import { buildLedger, reconcileAutoRecords, trDay, type Transaction } from '@/domain';

import { migrate, MIGRATIONS } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { DEFAULT_ENGINE } from '../engine';
import { loadAlerts, saveAlert } from '../repo/alerts';
import { insertPortfolio, listPortfolios } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { listTransactions } from '../repo/transactions';
import { autoBackupName, writeAutoBackup, type BackupStore } from '../service/autoBackup';
import {
  exportBackup,
  importBackup,
  parseBackup,
  portfolioAfterRestore,
  type BackupFile,
} from '../service/backup';
import { addContribution, createBesPortfolio, switchFund } from '../service/bes';
import { createPortfolio, deleteOwnPortfolio } from '../service/portfolios';
import { saveTransaction } from '../service/transactions';
import { amountQuantity, cashTime, sellableQuantity, tradeTime } from '../trade';

const NOW = new Date('2026-12-18T15:00:00Z');
const main = {
  id: 'main',
  name: 'Ana Portföy',
  kind: 'user' as const,
  sortOrder: 0,
  seriesDirtyFrom: null,
  createdAt: NOW.toISOString(),
};

async function freshDb() {
  const db = openNodeDriver();
  await migrate(db);
  await insertPortfolio(db, main);
  return db;
}

const portfolioAlarm = (portfolioId: string) => ({
  id: 'al1',
  kind: 'portfolio' as const,
  assetId: null,
  portfolioId,
  direction: 'down' as const,
  value: 5,
  repeat: true,
  enabled: true,
  createdAt: NOW.getTime(),
  firedAt: null,
  firedDay: null,
});

async function cashAndIssues(db: ReturnType<typeof openNodeDriver>, portfolioId: string) {
  const txns = await listTransactions(db, portfolioId);
  const ledger = buildLedger(reconcileAutoRecords(txns, DEFAULT_ENGINE), {
    method: DEFAULT_ENGINE.method,
  });
  return { cash: ledger.cash.toNumber(), issues: ledger.issues };
}

describe('deleting a portfolio that has an alarm', () => {
  it('takes the alarm with it, so the backup stays restorable', async () => {
    const db = await freshDb();
    const other = await createPortfolio(db, 'İkinci', { now: NOW });
    const id = other.ok ? other.portfolio!.id : '';
    await saveAlert(db, portfolioAlarm(id));
    await deleteOwnPortfolio(db, id);
    expect(await loadAlerts(db)).toEqual([]);
    const parsed = parseBackup(JSON.stringify(await exportBackup(db, { now: NOW })));
    expect(parsed.ok).toBe(true);
  });

  it('still restores a file written with such a left-over alarm, without the alarm', async () => {
    const db = await freshDb();
    const file = await exportBackup(db, { now: NOW });
    file.alerts = [portfolioAlarm('p:gone')];
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok && parsed.backup.alerts).toEqual([]);
  });
});

const CONTRACT = {
  company: 'Örnek',
  startDate: '2018-06-01',
  birthDate: '1985-03-10',
  allocation: { AAA: 1 },
};

async function besDb(now = NOW, opening = '2026-12-10') {
  const db = await freshDb();
  await upsertCloses(db, [
    ['FUND:AAA', '2026-12-10', 0.5],
    ['FUND:BBB', '2026-12-10', 2],
    ['FUND:AAA', '2026-12-18', 0.5],
    ['FUND:BBB', '2026-12-18', 2],
  ]);
  const created = await createBesPortfolio(
    db,
    {
      name: 'BES',
      contract: CONTRACT,
      opening: { units: { AAA: 140_000 }, paid: 60_000 },
      day: opening,
    },
    { router: null, now },
  );
  return { db, created, id: created.ok ? created.portfolioId : '' };
}

describe('BES', () => {
  it('moving money between funds creates no new money', async () => {
    const { db, id } = await besDb();
    const before = await cashAndIssues(db, id);
    const r = await switchFund(
      db,
      id,
      { day: '2026-12-18', from: 'AAA', to: 'BBB', units: 100_000 },
      { router: null, now: NOW },
    );
    expect(r.ok).toBe(true);
    const after = await cashAndIssues(db, id);
    expect(after).toEqual(before);
    const txns = await listTransactions(db, id);
    const all = reconcileAutoRecords(txns, DEFAULT_ENGINE);
    // Only the opening purchase brought money in.
    expect(all.filter((t) => t.type === 'DEPOSIT')).toHaveLength(1);
  });

  it('records today’s entries early in the morning too', async () => {
    const morning = new Date('2026-12-18T06:00:00Z'); // 09:00 in Istanbul
    const { db, created, id } = await besDb(morning, '2026-12-18');
    expect(created.ok).toBe(true);
    const add = await addContribution(
      db,
      id,
      { day: '2026-12-18', amount: 5000 },
      { router: null, now: morning },
    );
    expect(add.ok).toBe(true);
    const sw = await switchFund(
      db,
      id,
      { day: '2026-12-18', from: 'AAA', to: 'BBB', units: 1000 },
      { router: null, now: morning },
    );
    expect(sw.ok).toBe(true);
    expect((await cashAndIssues(db, id)).issues).toEqual([]);
  });

  it('leaves no half-made portfolio when the records cannot be written', async () => {
    const { db, created } = await besDb(new Date('2026-12-09T06:00:00Z'), '2026-12-10');
    expect(created.ok).toBe(false);
    expect((await listPortfolios(db)).map((p) => p.name)).toEqual(['Ana Portföy']);
  });
});

describe('records written by earlier versions', () => {
  const rows = async (db: ReturnType<typeof openNodeDriver>) =>
    (await listTransactions(db, 'main')).map((t) => [t.type, t.ts]);

  async function oldDb() {
    const db = openNodeDriver();
    await migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 10),
    );
    await insertPortfolio(db, main);
    const add = (id: string, type: string, ts: string, note: string | null) =>
      db.run(
        `INSERT INTO txn (id, portfolio_id, type, ts, note, created_at, updated_at)
         VALUES (?, 'main', ?, ?, ?, ?, ?)`,
        [id, type, ts, note, ts, ts],
      );
    // A fund switch with both sides at one moment.
    await add('s', 'SELL', '2026-12-10T09:00:00.000Z', 'Fon değişimi');
    await add('b', 'BUY', '2026-12-10T09:00:00.000Z', 'Fon değişimi');
    // A backdated withdrawal, stored at the start of the next day.
    await add('w', 'WITHDRAW', '2026-12-11T21:00:00.000Z', null);
    return db;
  }

  it('are put right once', async () => {
    const db = await oldDb();
    await migrate(db);
    expect(await rows(db)).toEqual([
      ['SELL', '2026-12-10T09:00:00.000Z'],
      ['BUY', '2026-12-10T09:00:01.000Z'],
      ['WITHDRAW', '2026-12-11T20:59:59.000Z'],
    ]);
  });
});

describe('the time given to a record', () => {
  const now = new Date('2026-12-18T15:00:27.500Z');

  it('stays when a record is edited without changing its day or time', () => {
    const original = '2026-12-10T08:15:42.123Z';
    expect(tradeTime('BIST', '2026-12-10', now, '11:15', original)).toBe(original);
    expect(tradeTime('BIST', '2026-12-10', now, '', original)).toBe(original);
    expect(tradeTime('BIST', '2026-12-10', now, '12:00', original)).toBe(
      '2026-12-10T09:00:00.000Z',
    );
    expect(tradeTime('BIST', '2026-12-09', now, '11:15', original)).toBe(
      '2026-12-09T08:15:00.000Z',
    );
  });

  it('puts a backdated withdrawal or fee at the end of that day, not the next one', () => {
    const ts = cashTime('WITHDRAW', '2026-12-10', now);
    expect(trDay(ts)).toBe('2026-12-10');
    expect(trDay(cashTime('FEE', '2026-12-10', now))).toBe('2026-12-10');
    expect(trDay(cashTime('DEPOSIT', '2026-12-10', now))).toBe('2026-12-10');
    expect(cashTime('DEPOSIT', '2026-12-18', now)).toBe(now.toISOString());
    const original = '2026-12-10T08:15:42.123Z';
    expect(cashTime('WITHDRAW', '2026-12-10', now, original)).toBe(original);
  });
});

describe('how much can be sold', () => {
  const t = (id: string, type: 'BUY' | 'SELL' | 'SPLIT', day: string, q: string): Transaction =>
    type === 'SPLIT'
      ? { id, type, ts: `2026-${day}T08:00:00Z`, assetId: 'BIST:X', splitRatio: q }
      : { id, type, ts: `2026-${day}T08:00:00Z`, assetId: 'BIST:X', quantity: q, price: '10' };

  it('is what was held then, less what later sales need', () => {
    const txns = [t('1', 'BUY', '01-05', '500'), t('2', 'BUY', '06-01', '500')];
    expect(sellableQuantity(txns, 'BIST:X', '2026-03-01T08:00:00Z').toString()).toBe('500');
    const sold = [...txns, t('3', 'SELL', '07-01', '800')];
    expect(sellableQuantity(sold, 'BIST:X', '2026-03-01T08:00:00Z').toString()).toBe('200');
  });

  it('counts a later bonus issue', () => {
    const txns = [
      t('1', 'BUY', '01-05', '100'),
      t('2', 'SPLIT', '04-01', '2'),
      t('3', 'SELL', '05-01', '150'),
    ];
    // 25 sold in March would be 50 of the 200 after the split, leaving the 150.
    expect(sellableQuantity(txns, 'BIST:X', '2026-03-01T08:00:00Z').toString()).toBe('25');
  });

  it('keeps fractions', () => {
    const txns = [t('1', 'BUY', '01-05', '10.5')];
    expect(sellableQuantity(txns, 'BIST:X', '2026-03-01T08:00:00Z').toString()).toBe('10.5');
  });
});

describe('entering an amount of money', () => {
  it('buys the whole units it pays for, without float slips', () => {
    expect(amountQuantity(0.29, 0.01, 1, 0)).toBe(29);
    expect(amountQuantity(100, 3, 1, 0)).toBe(33);
    expect(amountQuantity(1000, 10, 40, 4)).toBe(2.5);
  });
});

describe('the price filled in for a deposit', () => {
  it('keeps enough decimals to give the bank’s amount', () => {
    const custom = { market: 'CUSTOM' as const, id: 'CUSTOM:1' };
    expect(priceText(custom, 1.03073973)).toBe('1,03073973');
    expect(priceText(custom, 1)).toBe('1,00');
    expect(priceText(custom, 1.5)).toBe('1,50');
    expect(priceText({ market: 'BIST', id: 'BIST:THYAO' }, 312.4)).toBe('312,40');
    expect(priceText({ market: 'FUND', id: 'FUND:AAA' }, 0.512345)).toBe('0,512345');
  });
});

const record = (id: string): Transaction => ({
  id,
  type: 'DEPOSIT',
  ts: '2026-12-01T07:00:00Z',
  amount: '5000',
});

describe('after restoring a backup', () => {
  const file = (portfolios: BackupFile['portfolios'], owners: string[]): BackupFile =>
    ({
      portfolios,
      transactions: owners.map((portfolioId, i) => ({ ...record(`r${i}`), portfolioId })),
    }) as unknown as BackupFile;
  const p = (id: string, kind: 'user' | 'demo', sortOrder: number) => ({
    id,
    name: id,
    kind,
    sortOrder,
    createdAt: '',
  });

  it('opens the person’s own portfolio, not the example one', () => {
    const portfolios = [p('demo', 'demo', -1), p('main', 'user', 0), p('two', 'user', 1)];
    expect(portfolioAfterRestore(file(portfolios, ['demo', 'two']))).toBe('two');
    expect(portfolioAfterRestore(file(portfolios, ['main', 'two']))).toBe('main');
    expect(portfolioAfterRestore(file(portfolios, ['demo']))).toBe('main');
    expect(portfolioAfterRestore(file([p('demo', 'demo', 0)], []))).toBeNull();
  });

  it('opens the one that was open, if it is an own portfolio in the file', () => {
    const portfolios = [p('demo', 'demo', -1), p('main', 'user', 0), p('two', 'user', 1)];
    const f = file(portfolios, ['main']);
    f.settings = { activePortfolioId: 'two' };
    expect(portfolioAfterRestore(f)).toBe('two');
    f.settings = { activePortfolioId: 'demo' };
    expect(portfolioAfterRestore(f)).toBe('main');
  });
});

describe('weekly backups after starting over', () => {
  function memoryStore() {
    const files: Record<string, string> = {};
    const store: BackupStore = {
      list: async () => Object.keys(files),
      read: async (n) => files[n],
      write: async (n, text) => {
        files[n] = text;
      },
      remove: async (n) => {
        delete files[n];
      },
    };
    return { files, store };
  }
  const day = (d: number) => new Date(NOW.getTime() + d * 86_400_000);
  const count = (text: string) => (JSON.parse(text) as BackupFile).transactions.length;

  async function dbWith(records: number) {
    const db = await freshDb();
    for (let i = 0; i < records; i++) {
      await saveTransaction(db, 'main', { ...record(''), id: '' }, { now: NOW });
    }
    return db;
  }

  it('never pushes out the fullest file', async () => {
    const { files, store } = memoryStore();
    await writeAutoBackup(await dbWith(20), store, { now: day(0) });
    const small = await dbWith(1);
    for (let week = 1; week <= 6; week++) {
      await writeAutoBackup(small, store, { now: day(7 * week) });
    }
    expect(count(files[autoBackupName(day(0))])).toBe(20);
    expect(Object.keys(files)).toHaveLength(5);
  });

  it('does not overwrite a fuller file of the same day', async () => {
    const { files, store } = memoryStore();
    await writeAutoBackup(await dbWith(20), store, { now: day(0) });
    await writeAutoBackup(await dbWith(1), store, { now: day(0) });
    expect(
      Object.values(files)
        .map(count)
        .sort((a, b) => a - b),
    ).toEqual([1, 20]);
  });
});

it('keeps importBackup usable', async () => {
  const db = await freshDb();
  await importBackup(db, await exportBackup(db, { now: NOW }), { now: NOW });
  expect((await listPortfolios(db)).map((p) => p.name)).toEqual(['Ana Portföy']);
});
