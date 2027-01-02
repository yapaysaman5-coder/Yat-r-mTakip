import { describe, expect, it } from '@jest/globals';

import { reconcileAutoRecords, type Transaction } from '@/domain';

import { migrate, MIGRATIONS } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { listTransactions } from '../repo/transactions';
import { exportBackup, importBackup, parseBackup } from '../service/backup';
import { saveTransaction } from '../service/transactions';
import { loadPortfolioData } from '../service/load';
import { buildCash } from '../view/historyView';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2027-01-02T12:00:00Z');
const main = {
  id: 'main',
  name: 'Ana Portföy',
  kind: 'user' as const,
  sortOrder: 0,
  seriesDirtyFrom: null,
  createdAt: NOW.toISOString(),
};
const thy = {
  id: 'BIST:THYAO',
  symbol: 'THYAO',
  name: 'Türk Hava Yolları',
  market: 'BIST' as const,
  currency: 'TRY' as const,
};

const buy = (extra: Partial<Transaction> = {}): Transaction => ({
  id: 'b1',
  type: 'BUY',
  ts: '2026-12-01T08:00:00.000Z',
  assetId: thy.id,
  quantity: '10',
  price: '300.333',
  fee: '1.5',
  fxRate: '1',
  ...extra,
});

const deposits = (txns: readonly Transaction[]) => txns.filter((t) => t.type === 'DEPOSIT');

describe('a purchase paid with new money', () => {
  const cash: Transaction = {
    id: 'd0',
    type: 'DEPOSIT',
    ts: '2026-11-01T08:00:00.000Z',
    amount: '100000',
  };

  it('brings in its whole cost as a linked deposit, though cash was enough', () => {
    const out = reconcileAutoRecords([cash, buy({ newMoney: true })], { autoDeposit: false });
    const linked = deposits(out).filter((t) => t.linkedTo === 'b1');
    expect(linked).toHaveLength(1);
    expect(linked[0]).toMatchObject({ isAuto: true, newMoney: true, amount: '3004.83' });
  });

  it('takes the deposit with it when the purchase goes', () => {
    expect(deposits(reconcileAutoRecords([cash], { autoDeposit: true }))).toEqual([cash]);
  });

  it('is remembered in the database and in a backup', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await insertPortfolio(db, main);
    await upsertAssets(db, [thy], NOW.toISOString());
    await saveTransaction(db, 'main', buy({ id: '', newMoney: true }), { now: NOW });
    expect((await listTransactions(db, 'main'))[0].newMoney).toBe(true);

    const file = await exportBackup(db, { now: NOW });
    const parsed = parseBackup(JSON.stringify(file));
    expect(parsed.ok).toBe(true);
    const other = openNodeDriver();
    await migrate(other);
    if (parsed.ok) await importBackup(other, parsed.backup);
    expect((await listTransactions(other, 'main'))[0].newMoney).toBe(true);
  });

  it('counts as money the person put in, not as an automatic top-up', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await insertPortfolio(db, main);
    await upsertAssets(db, [thy], NOW.toISOString());
    await saveTransaction(db, 'main', buy({ id: '', newMoney: true }), { now: NOW });
    const view = buildPortfolioView((await loadPortfolioData(db, 'main', { now: NOW }))!);
    const { total } = buildCash(view);
    expect(total.deposited).toBeCloseTo(3004.83, 2);
    expect(total.depositedAuto).toBe(0);
  });
});

describe('deposits written beside a purchase by earlier versions', () => {
  const add = (
    db: ReturnType<typeof openNodeDriver>,
    id: string,
    type: string,
    v: { ts?: string; amount?: string; note?: string; quantity?: string; price?: string },
  ) =>
    db.run(
      `INSERT INTO txn (id, portfolio_id, type, ts, asset_id, quantity, price, fee, fx_rate,
         amount, note, created_at, updated_at)
       VALUES (?, 'main', ?, ?, ?, ?, ?, ?, '1', ?, ?, ?, ?)`,
      [
        id,
        type,
        v.ts ?? '2026-12-01T08:00:00.000Z',
        type === 'BUY' ? thy.id : null,
        v.quantity ?? null,
        v.price ?? null,
        type === 'BUY' ? '0' : null,
        v.amount ?? null,
        v.note ?? null,
        NOW.toISOString(),
        NOW.toISOString(),
      ],
    );

  async function oldDb() {
    const db = openNodeDriver();
    await migrate(
      db,
      MIGRATIONS.filter((m) => m.version <= 12),
    );
    await insertPortfolio(db, main);
    await upsertAssets(db, [thy], NOW.toISOString());
    // Two equal purchases of one day, each with its own deposit.
    for (const n of ['1', '2']) {
      await add(db, `d${n}`, 'DEPOSIT', { amount: '3000', note: 'THYAO alışı için' });
      await add(db, `b${n}`, 'BUY', { quantity: '10', price: '300' });
    }
    // One whose purchase was changed afterwards: the sums no longer match.
    const later = '2026-12-02T08:00:00.000Z';
    await add(db, 'd3', 'DEPOSIT', { ts: later, amount: '3000', note: 'THYAO alışı için' });
    await add(db, 'b3', 'BUY', { ts: later, quantity: '20', price: '300' });
    // Written by the deposit / bond form, which names the holding.
    const third = '2026-12-03T08:00:00.000Z';
    await add(db, 'd4', 'DEPOSIT', { ts: third, amount: '3000', note: 'Türk Hava Yolları için' });
    await add(db, 'b4', 'BUY', { ts: third, quantity: '10', price: '300' });
    return db;
  }

  const summary = async (db: ReturnType<typeof openNodeDriver>) =>
    (await listTransactions(db, 'main')).map((t) => `${t.id}${t.newMoney ? '*' : ''}`).sort();

  it('become part of their purchase, one for one', async () => {
    const db = await oldDb();
    await migrate(db);
    expect(await summary(db)).toEqual(['b1*', 'b2*', 'b3', 'b4*', 'd3']);
  });

  it('do so too when restored from an older backup', async () => {
    const old = await oldDb();
    await migrate(old);
    const file = await exportBackup(old, { now: NOW });
    // As an earlier version wrote it: two records, no mark.
    const transactions = file.transactions.flatMap((t) => {
      if (!t.newMoney) return [t];
      const { newMoney: _, ...plain } = t;
      return [
        plain,
        {
          id: `d-${t.id}`,
          portfolioId: t.portfolioId,
          type: 'DEPOSIT',
          ts: t.ts,
          amount: '3000',
          note: 'THYAO alışı için',
        },
      ];
    });
    const parsed = parseBackup(JSON.stringify({ ...file, schemaVersion: 12, transactions }));
    expect(parsed.ok).toBe(true);
    const db = openNodeDriver();
    await migrate(db);
    if (parsed.ok) await importBackup(db, parsed.backup);
    expect(await summary(db)).toEqual(['b1*', 'b2*', 'b3', 'b4*', 'd3']);
  });
});
