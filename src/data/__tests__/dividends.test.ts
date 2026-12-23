import { describe, expect, it } from '@jest/globals';

import {
  impliedWithholding,
  suggestMissingDividends,
  type DividendEvent,
  type Transaction,
} from '@/domain';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { seedDemo } from '../demo/seed';
import { fakeHttp, fixture } from '../market/__tests__/fakeHttp';
import { parseBistDividends } from '../market/providers/isyatirimDividends';
import { parseChartHistory } from '../market/providers/yahoo';
import { upsertAssets } from '../repo/assets';
import { loadDividends } from '../repo/market';
import { insertPortfolio } from '../repo/portfolios';
import {
  calendarYears,
  readCalendar,
  syncDividends,
  CALENDAR_REFRESH_MS,
} from '../service/dividends';
import { saveTransaction } from '../service/transactions';

const at = (day: string, h = '08') => `${day}T${h}:00:00Z`;
const buy = (day: string, q: string, assetId = 'BIST:TUPRS'): Transaction => ({
  id: `b-${day}-${assetId}`,
  type: 'BUY',
  ts: at(day),
  assetId,
  quantity: q,
  price: '100',
});
const sell = (day: string, q: string): Transaction => ({
  id: `s-${day}`,
  type: 'SELL',
  ts: at(day),
  assetId: 'BIST:TUPRS',
  quantity: q,
  price: '100',
});
const ev = (date: string, gross: string, net: string | null = null): DividendEvent => ({
  assetId: 'BIST:TUPRS',
  date,
  gross,
  net,
});

describe('İş Yatırım cash dividends', () => {
  it('reads the gross and net per share and the ex-date from a real answer', () => {
    const rows = parseBistDividends(fixture('isyatirim-sermaye-TUPRS.json'));
    // Only cash dividends: the 1997 rights and bonus issue is left out.
    expect(rows.every((r) => r.code === 'TUPRS')).toBe(true);
    const mar25 = rows.find((r) => r.date === '2025-03-28');
    // 778.49461 % of the 1 TL nominal; 15 % withheld.
    expect(mar25).toMatchObject({ gross: '7.784946', net: '6.617204', name: 'Tüpraş' });
    expect(rows.map((r) => r.date)).toEqual([
      '2024-04-03',
      '2024-09-27',
      '2025-03-28',
      '2025-09-30',
      '2026-03-16',
      '2026-09-30',
    ]);
  });

  it('keeps a GYO net equal to its gross and the days already set', () => {
    const rows = parseBistDividends(fixture('isyatirim-sermaye-2026.json'));
    expect(rows.some((r) => r.code === 'KAYSE')).toBe(false); // a bonus issue
    const srvgy = rows.filter((r) => r.code === 'SRVGY');
    expect(srvgy.length).toBeGreaterThan(0);
    for (const r of srvgy) expect(r.net).toBe(r.gross);
    expect(rows.some((r) => r.date > '2026-12-23')).toBe(true);
    expect(
      impliedWithholding({ assetId: 'x', date: 'd', gross: '7.784946', net: '6.617204' }),
    ).toBe(0.15);
  });

  it('rejects a broken answer', () => {
    expect(() => parseBistDividends('{"d":null}')).toThrow();
    expect(() => parseBistDividends('<html>')).toThrow();
  });
});

describe('Yahoo dividends', () => {
  it('turns split-adjusted amounts back into what was paid a share then', () => {
    const body = JSON.stringify({
      chart: {
        result: [
          {
            meta: { currency: 'USD' },
            timestamp: [1709650800, 1718112600],
            indicators: { quote: [{ close: [85.2, 120.9] }] },
            events: {
              dividends: {
                a: { date: 1709650800, amount: 0.004 },
                b: { date: 1718112600, amount: 0.01 },
              },
              splits: { s: { date: 1718026200, numerator: 10, denominator: 1 } },
            },
          },
        ],
        error: null,
      },
    });
    const h = parseChartHistory(body);
    expect(h.dividends.map((d) => [d.date, Number(d.amount.toFixed(6))])).toEqual([
      ['2024-03-05', 0.04],
      ['2024-06-11', 0.01],
    ]);
  });
});

describe('suggested dividends', () => {
  const today = '2026-12-23';

  it('offers a dividend for shares held at the start of the ex-date', () => {
    const txns = [buy('2025-01-10', '100'), buy('2025-03-28', '50')];
    const s = suggestMissingDividends(txns, [ev('2025-03-28', '7.784946', '6.6172')], { today });
    expect(s).toHaveLength(1);
    // Bought on the ex-date itself: not entitled.
    expect(s[0].quantity.toString()).toBe('100');
    expect(s[0].gross.toString()).toBe('778.4946');
    expect(s[0].net?.toString()).toBe('661.72');
  });

  it('skips one already recorded, one not held, a future one and a dismissed one', () => {
    const txns: Transaction[] = [
      buy('2025-01-10', '100'),
      {
        id: 'd',
        type: 'DIVIDEND',
        ts: at('2025-04-02'),
        assetId: 'BIST:TUPRS',
        amount: '778',
        tax: '117',
        fxRate: '1',
      },
      sell('2025-06-01', '100'),
      buy('2026-01-05', '10'),
    ];
    const events = [
      ev('2025-03-28', '7.78'), // recorded 5 days later
      ev('2025-09-30', '7.42'), // sold before
      ev('2026-03-16', '10.38'), // held 10
      ev('2026-09-30', '6.75'), // dismissed
      ev('2026-12-28', '1'), // not yet
    ];
    const s = suggestMissingDividends(txns, events, {
      today,
      dismissed: new Set(['BIST:TUPRS|2026-09-30']),
    });
    expect(s.map((x) => [x.event.date, x.quantity.toString()])).toEqual([['2026-03-16', '10']]);
  });

  it('counts the shares before a later split, at the rate paid then', () => {
    const txns: Transaction[] = [
      buy('2024-01-02', '10', 'US:NVDA'),
      { id: 'sp', type: 'SPLIT', ts: at('2024-06-10', '04'), assetId: 'US:NVDA', splitRatio: '10' },
    ];
    const s = suggestMissingDividends(
      txns,
      [
        { assetId: 'US:NVDA', date: '2024-03-05', gross: '0.04', net: null },
        { assetId: 'US:NVDA', date: '2024-06-11', gross: '0.01', net: null },
      ],
      { today },
    );
    expect(s.map((x) => [x.event.date, x.quantity.toString(), x.gross.toString()])).toEqual([
      ['2024-06-11', '100', '1'],
      ['2024-03-05', '10', '0.4'],
    ]);
    expect(s[0].net).toBeNull();
  });
});

describe('dividend sync', () => {
  const NOW = new Date('2026-12-23T09:00:00Z');

  async function setup() {
    const db = openNodeDriver();
    await migrate(db);
    await seedDemo(db, { now: NOW });
    await insertPortfolio(db, {
      id: 'main',
      name: 'Ana',
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: NOW.toISOString(),
    });
    await upsertAssets(
      db,
      [
        { id: 'BIST:TUPRS', symbol: 'TUPRS', market: 'BIST', currency: 'TRY' },
        { id: 'BIST:AYGAZ', symbol: 'AYGAZ', market: 'BIST', currency: 'TRY' },
      ],
      NOW.toISOString(),
    );
    for (const t of [buy('2025-01-10', '100'), buy('2026-06-01', '5', 'BIST:AYGAZ')]) {
      await saveTransaction(db, 'main', t, { now: NOW });
    }
    return db;
  }

  it('reads the calendar years and every held share once, a second apart', async () => {
    const db = await setup();
    const http = fakeHttp([
      [/"hisseKodu":"TUPRS"/, fixture('isyatirim-sermaye-TUPRS.json')],
      [/"hisseKodu":"AYGAZ"/, '{"d":"[]"}'],
      [/"yil":2026/, fixture('isyatirim-sermaye-2026.json')],
      [/"yil":2027/, '{"d":"[]"}'],
    ]);
    const waits: number[] = [];
    const wait = async (ms: number) => {
      waits.push(ms);
    };
    expect(calendarYears(NOW)).toEqual([2026, 2027]);
    const r = await syncDividends(db, http, { now: NOW, wait });
    expect(r).toEqual({ calendar: true, stocks: ['AYGAZ', 'TUPRS'], failed: [] });
    expect(http.calls).toHaveLength(4);
    expect(waits).toEqual([1000, 1000, 1000]);

    const cal = await readCalendar(db);
    expect(cal?.years).toEqual([2026, 2027]);
    expect(cal?.rows.some((x) => x.code === 'BIMAS')).toBe(true);
    // Only held shares are kept as corporate actions; the demo portfolio's are not asked.
    const stored = await loadDividends(db, ['BIST:TUPRS', 'BIST:AYGAZ', 'BIST:BIMAS']);
    expect(new Set(stored.map((x) => x.assetId))).toEqual(new Set(['BIST:TUPRS', 'BIST:AYGAZ']));
    expect(stored.find((x) => x.assetId === 'BIST:TUPRS' && x.date === '2025-03-28')).toEqual({
      assetId: 'BIST:TUPRS',
      date: '2025-03-28',
      gross: '7.784946',
      net: '6.617204',
    });

    // Fresh: nothing is asked again.
    const again = await syncDividends(db, http, { now: new Date(NOW.getTime() + 3_600_000), wait });
    expect(again).toEqual({ calendar: false, stocks: [], failed: [] });
    expect(http.calls).toHaveLength(4);
    // The calendar again after 12 hours; the shares not before a month.
    await syncDividends(db, http, {
      now: new Date(NOW.getTime() + CALENDAR_REFRESH_MS + 1),
      wait,
    });
    expect(http.calls).toHaveLength(6);
  });

  it('keeps the old calendar when the source fails', async () => {
    const db = await setup();
    const ok = fakeHttp([
      [/"yil"/, fixture('isyatirim-sermaye-2026.json')],
      [/"hisseKodu"/, '{"d":"[]"}'],
    ]);
    await syncDividends(db, ok, { now: NOW, wait: async () => {} });
    const down = fakeHttp([]);
    const r = await syncDividends(db, down, {
      now: new Date(NOW.getTime() + CALENDAR_REFRESH_MS + 1),
      wait: async () => {},
    });
    expect(r.failed).toContain('takvim');
    expect((await readCalendar(db))?.at).toBe(NOW.getTime());
  });
});
