import { describe, expect, it } from '@jest/globals';

import { trDay } from '@/domain/order';

import type { SqlDriver } from '../db/driver';
import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { DEMO_PORTFOLIO_ID, seedDemo } from '../demo/seed';
import type { Instrument } from '../market/instruments';
import { upsertAssets } from '../repo/assets';
import { upsertQuotes } from '../repo/market';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { insertTransactions } from '../repo/transactions';
import { loadWidgetSnapshot, type WidgetPrefs } from '../service/widget';

const NOW = Date.parse('2026-11-09T13:00:00Z'); // 16:00 Istanbul

const PREFS: WidgetPrefs = {
  portfolioId: DEMO_PORTFOLIO_ID,
  hidden: false,
  currency: 'TRY',
};

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await seedDemo(db, { now: new Date(NOW) });
  return db;
}

/** A live price as the app stores it: the quote and that day's close. */
async function setPrice(db: SqlDriver, price: number, prevClose: number, time: number) {
  await upsertCloses(db, [['BIST:THYAO', trDay(time), price]]);
  await upsertQuotes(db, [
    {
      assetId: 'BIST:THYAO',
      price,
      prevClose,
      time,
      source: 'test',
      delayMinutes: 15,
      endOfDay: false,
      fetchedAt: time,
    },
  ]);
}

/** A real portfolio (not the sample one): 10 THYAO bought in October. */
async function own() {
  const db = openNodeDriver();
  await migrate(db);
  const created = '2026-10-01T09:00:00Z';
  await insertPortfolio(db, {
    id: 'u',
    name: 'Benim',
    kind: 'user',
    sortOrder: 0,
    seriesDirtyFrom: null,
    createdAt: created,
  });
  await upsertAssets(
    db,
    [{ id: 'BIST:THYAO', symbol: 'THYAO', market: 'BIST', currency: 'TRY', name: 'THY' }],
    created,
  );
  await insertTransactions(
    db,
    'u',
    [
      {
        id: 't1',
        type: 'BUY',
        ts: '2026-10-01T09:00:00Z',
        assetId: 'BIST:THYAO',
        quantity: '10',
        price: '200',
      },
    ],
    created,
  );
  return db;
}

const OWN: WidgetPrefs = { ...PREFS, portfolioId: 'u' };

describe('home screen widget figures', () => {
  it('total, today’s change and the four biggest holdings, biggest first', async () => {
    const db = await setup();
    const snap = await loadWidgetSnapshot(db, PREFS, { now: NOW });
    expect(snap).not.toBeNull();
    expect(snap!.portfolio).toBe('Örnek Portföy');
    expect(snap!.empty).toBe(false);
    expect(snap!.total).toMatch(/^₺[\d.]+$/);
    expect(snap!.change).toMatch(/^[+-]?₺[\d.]+$/);
    expect(snap!.changePct).toMatch(/^[+-]?%\d+,\d{2}$/);
    expect(snap!.rows).toHaveLength(4);
    const values = snap!.rows.map((r) => Number(r.value!.replace(/[₺.]/g, '')));
    expect(values).toEqual([...values].sort((a, b) => b - a));
    for (const r of snap!.rows) expect(r.change).toMatch(/^[+-]?%\d+,\d{2}$/);
  });

  it('a holding’s percent is its price against the previous close, with the price’s time', async () => {
    const db = await own();
    await setPrice(db, 300, 250, Date.parse('2026-11-09T11:32:00Z'));
    const snap = (await loadWidgetSnapshot(db, OWN, { now: NOW }))!;
    expect(snap.portfolio).toBe('Benim');
    expect(snap.rows).toEqual([
      { symbol: 'THYAO', value: '₺3.000', change: '+%20,00', tone: 'up' },
    ]);
    expect(snap.priceTime).toBe('14:32');
  });

  it('an older price carries its date', async () => {
    const db = await own();
    await setPrice(db, 300, 250, Date.parse('2026-11-06T15:10:00Z'));
    const snap = (await loadWidgetSnapshot(db, OWN, { now: NOW }))!;
    expect(snap.priceTime).toBe('06.11 18:10');
  });

  it('hidden amounts: percentages only, no money anywhere', async () => {
    const db = await setup();
    const snap = (await loadWidgetSnapshot(db, { ...PREFS, hidden: true }, { now: NOW }))!;
    expect(snap.total).toBeNull();
    expect(snap.change).toBeNull();
    expect(snap.rows.every((r) => r.value === null)).toBe(true);
    expect(snap.changePct).toMatch(/%/);
    expect(JSON.stringify(snap)).not.toContain('₺');
  });

  it('dollar view when chosen', async () => {
    const db = await setup();
    const snap = (await loadWidgetSnapshot(db, { ...PREFS, currency: 'USD' }, { now: NOW }))!;
    expect(snap.total).toMatch(/^\$[\d.]+$/);
  });

  it('asks fresh prices for what is held, then values with them', async () => {
    const db = await own();
    await setPrice(db, 250, 250, NOW - 3_600_000);
    const asked: string[] = [];
    const snap = (await loadWidgetSnapshot(db, OWN, {
      now: NOW,
      refresh: async (instruments: Instrument[]) => {
        asked.push(...instruments.map((i) => i.id));
        await setPrice(db, 300, 250, NOW - 60_000);
      },
    }))!;
    expect(asked).toEqual(['BIST:THYAO']);
    expect(snap.total).toBe('₺3.000');
  });

  it('keeps the stored prices when the refresh fails', async () => {
    const db = await setup();
    const snap = await loadWidgetSnapshot(db, PREFS, {
      now: NOW,
      refresh: async () => {
        throw new Error('offline');
      },
    });
    expect(snap!.total).toMatch(/^₺/);
  });

  it('nothing to show without a portfolio; an unknown choice falls back like the home screen', async () => {
    const empty = openNodeDriver();
    await migrate(empty);
    expect(await loadWidgetSnapshot(empty, PREFS, { now: NOW })).toBeNull();
    const db = await setup();
    const snap = await loadWidgetSnapshot(db, { ...PREFS, portfolioId: 'gone' }, { now: NOW });
    expect(snap!.portfolio).toBe('Örnek Portföy');
  });
});

describe('the widget’s price time', () => {
  it('says when a held price is days older than the newest', async () => {
    const db = await own();
    await setPrice(db, 100, 99, Date.parse('2026-10-05T12:00:00Z'));
    const snap = await loadWidgetSnapshot(
      db,
      { portfolioId: 'u', hidden: false, currency: 'TRY' },
      { now: Date.parse('2026-10-20T12:00:00Z') },
    );
    expect(snap!.priceTime).toBe('05.10 15:00 · eski');
  });
});
