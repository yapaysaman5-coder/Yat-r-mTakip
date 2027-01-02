import { describe, expect, it } from '@jest/globals';

import { firedAlarms, type AlarmRule } from '@/domain/alerts';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { seedDemo } from '../demo/seed';
import { fakeHttp } from '../market/__tests__/fakeHttp';
import { instrumentFor } from '../market/instruments';
import { yahoo } from '../market/providers/yahoo';
import { MarketRouter } from '../market/router';
import { dueInstruments, feedStatus, tradingDay } from '../market/session';
import { MarketError, type MarketSource, type SourceQuote } from '../market/types';
import { loadAlerts, saveAlert, type Alert } from '../repo/alerts';
import { loadQuotes, loadSyncStates, upsertQuotes, upsertSplits } from '../repo/market';
import { latestCloses } from '../repo/prices';
import { checkNotifications, type Note, type NotifyPrefs } from '../service/alerts';
import { refreshQuotes, syncHistory, type MarketNeeds } from '../service/market';
import { scanFailed, scanNews } from '../service/news';

/** Friday 9 January 2026, 16:00 in New York (EST): already Saturday in Türkiye. */
const US_CLOSE = Date.parse('2026-01-09T21:00:00Z');
const MONDAY = Date.parse('2026-11-09T13:00:00Z'); // 16:00 Istanbul

const AAPL = instrumentFor('US:AAPL')!;
const THYAO = instrumentFor('BIST:THYAO')!;
const BTC = instrumentFor('CRYPTO:BTC')!;

const PREFS: NotifyPrefs = {
  kap: false,
  kapRoutine: false,
  summary: false,
  summaryAt: 1110,
  portfolioId: null,
  privacy: false,
};

async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await seedDemo(db, { now: new Date(MONDAY) });
  return db;
}

const quote = (price: number, time: number): SourceQuote => ({
  price,
  prevClose: price - 1,
  time,
  delayMinutes: 0,
});

function source(id: MarketSource['id'], answer: () => SourceQuote | MarketError) {
  let asked = 0;
  const s: MarketSource = {
    id,
    async quotes(refs) {
      asked++;
      const a = answer();
      if (a instanceof MarketError) throw a;
      return new Map(refs.map((r) => [r, a]));
    },
    async history() {
      throw new MarketError('not_found', 'yok');
    },
  };
  return { source: s, asked: () => asked };
}

const router = (sources: MarketSource[]) =>
  new MarketRouter(Object.fromEntries(sources.map((s) => [s.id, s])), fakeHttp([]), () => MONDAY);

describe('the day a price belongs to', () => {
  it('is New York’s date on the US exchanges, Türkiye’s elsewhere', () => {
    expect(tradingDay('NYSE', US_CLOSE)).toBe('2026-01-09');
    expect(tradingDay('BIST', US_CLOSE)).toBe('2026-01-10');
  });

  it('stores a US winter close on Friday, not on Saturday', async () => {
    const db = await setup();
    const yh = source('yahoo', () => quote(200, US_CLOSE));
    await refreshQuotes(db, router([yh.source]), [AAPL], { now: new Date(US_CLOSE + 60_000) });
    const closes = (await latestCloses(db, [AAPL.id], 8))[AAPL.id];
    expect(closes.map((c) => c.date)).toEqual(['2026-01-09']);
  });

  it('keeps a newer price when a fallback answers with an older one', async () => {
    const db = await setup();
    const now = new Date(MONDAY);
    const first = source('isyatirim', () => quote(310, MONDAY - 60_000));
    const id = THYAO.sources[0].source;
    const primary = source(id, () => quote(310, MONDAY - 60_000));
    await refreshQuotes(db, router([primary.source, first.source]), [THYAO], { now });
    const older = source(id, () => quote(295, MONDAY - 86_400_000));
    await refreshQuotes(db, router([older.source]), [THYAO], { now });
    expect((await loadQuotes(db, [THYAO.id])).get(THYAO.id)?.price).toBe(310);
  });
});

describe('asking the sources again', () => {
  it('asks at once on a manual refresh after being offline, not after a refusal', async () => {
    let failure: MarketError | null = new MarketError('network', 'Bağlantı yok');
    const yh = source('yahoo', () => failure ?? quote(200, MONDAY));
    const r = router([yh.source]);
    await r.quotes([AAPL]);
    failure = null;
    expect((await r.quotes([AAPL])).quotes.size).toBe(0); // resting
    r.wake();
    expect((await r.quotes([AAPL])).quotes.size).toBe(1);

    failure = new MarketError('http', 'query1.finance.yahoo.com 429', 429);
    await r.quotes([AAPL]);
    r.wake();
    await r.quotes([AAPL]);
    expect(yh.asked()).toBe(3);
  });

  it('rests a source that answered some symbols and refused the rest', async () => {
    const chart = JSON.stringify({
      chart: { result: [{ meta: { regularMarketPrice: 10, regularMarketTime: 1 } }] },
    });
    const http = async (url: string) => {
      if (url.includes('MSFT')) throw new MarketError('http', 'yahoo 429', 429);
      return chart;
    };
    const r = new MarketRouter({ yahoo }, http, () => MONDAY);
    const result = await r.quotes([AAPL, instrumentFor('US:MSFT')!]);
    expect(result.quotes.has(AAPL.id)).toBe(true);
    expect(r.status().map((s) => s.source)).toEqual(['yahoo']);
  });

  it('tries a failed closed-market quote again in five minutes, not next week', () => {
    const saturday = Date.parse('2026-11-14T09:00:00Z');
    const fetched = new Map([[THYAO.id, saturday]]);
    const failed = new Map([[THYAO.id, saturday]]);
    expect(dueInstruments([THYAO], fetched, saturday + 6 * 60_000)).toEqual([]);
    expect(dueInstruments([THYAO], fetched, saturday + 6 * 60_000, failed)).toEqual([THYAO]);
    expect(dueInstruments([THYAO], fetched, saturday + 60_000, failed)).toEqual([]);
  });

  it('still reads recent days when there is nothing older to add', async () => {
    const db = await setup();
    const now = new Date(MONDAY);
    const s: MarketSource = {
      id: 'yahoo',
      async quotes() {
        return new Map();
      },
      async history(_ref, from) {
        if (from < '2026-06-01') throw new MarketError('not_found', 'henüz işlem görmüyordu');
        return { closes: [{ date: '2026-11-06', close: 1 }], splits: [], dividends: [] };
      },
    };
    const needs = (from: string): MarketNeeds => ({
      live: [],
      historyFrom: new Map([[AAPL.id, from]]),
      instruments: new Map([[AAPL.id, AAPL]]),
    });
    await syncHistory(db, router([s]), needs('2026-10-01'), { now });
    // An earlier record appears: the older range has nothing, the recent one still arrives.
    const later = new Date(MONDAY + 86_400_000);
    const report = await syncHistory(db, router([s]), needs('2025-01-01'), { now: later });
    expect([...report.failed]).toEqual([]);
    expect((await loadSyncStates(db)).get(AAPL.id)).toMatchObject({
      firstDate: '2025-01-01',
      lastDate: '2026-11-10',
      error: null,
    });
  });
});

describe('the status dot', () => {
  it('says live only when a market of the holdings is open', () => {
    const saturday = Date.parse('2026-11-14T09:00:00Z');
    expect(feedStatus([THYAO], MONDAY)).toBe('delayed');
    expect(feedStatus([THYAO], saturday)).toBe('closed');
    expect(feedStatus([THYAO, BTC], saturday)).toBe('live');
    expect(feedStatus([instrumentFor('FUND:AFT')!], MONDAY)).toBe('delayed');
  });
});

const rule = (r: Partial<AlarmRule>): AlarmRule => ({
  id: 'a',
  kind: 'price',
  target: 'x',
  direction: 'up',
  value: 100,
  repeat: true,
  enabled: true,
  firedDay: null,
  ...r,
});

describe('alarms and closed markets', () => {
  it('does not repeat a price alarm on the same closing price', () => {
    const friday = Date.parse('2026-11-13T15:00:00Z');
    const saturday = friday + 86_400_000;
    const prices = new Map([['x', { price: 120, prevClose: 110, time: friday }]]);
    const first = firedAlarms([rule({})], prices, new Map(), friday);
    expect(first).toMatchObject([{ id: 'a', day: '2026-11-13' }]);
    expect(firedAlarms([rule({ firedDay: first[0].day })], prices, new Map(), saturday)).toEqual(
      [],
    );
  });

  it('fires a US move once, also when Türkiye is already on the next day', () => {
    const prices = new Map([
      ['x', { price: 120, prevClose: 100, time: US_CLOSE, day: '2026-01-09', today: '2026-01-09' }],
    ]);
    const move = rule({ kind: 'move', value: 0.05 });
    const first = firedAlarms([move], prices, new Map(), US_CLOSE + 60_000);
    expect(first).toMatchObject([{ day: '2026-01-09' }]);
    expect(
      firedAlarms([{ ...move, firedDay: '2026-01-09' }], prices, new Map(), US_CLOSE + 60_000),
    ).toEqual([]);
  });
});

const alert = (a: Partial<Alert>): Alert => ({
  id: 'p1',
  kind: 'price',
  assetId: THYAO.id,
  portfolioId: null,
  direction: 'up',
  value: 320,
  repeat: false,
  enabled: true,
  createdAt: MONDAY - 10 * 86_400_000,
  firedAt: null,
  firedDay: null,
  ...a,
});

async function priced(db: Awaited<ReturnType<typeof setup>>, price: number) {
  await upsertQuotes(db, [
    {
      assetId: THYAO.id,
      price,
      prevClose: price,
      time: MONDAY - 60_000,
      source: 'test',
      delayMinutes: 15,
      endOfDay: false,
      fetchedAt: MONDAY,
    },
  ]);
}

describe('checking alarms', () => {
  it('keeps an alarm for later when notifications are not allowed', async () => {
    const db = await setup();
    await priced(db, 330);
    await saveAlert(db, alert({}));
    const sent: Note[] = [];
    const send = async (n: Note) => {
      sent.push(n);
    };
    await checkNotifications(db, PREFS, { now: MONDAY, send, canNotify: false });
    expect(sent).toEqual([]);
    expect(await loadAlerts(db)).toMatchObject([{ enabled: true, firedAt: null }]);
  });

  it('moves a price level with a split, once', async () => {
    const db = await setup();
    await priced(db, 160); // 4 for 1: 640 before the split
    await saveAlert(db, alert({ direction: 'down', value: 600 }));
    await upsertSplits(db, THYAO.id, [{ date: '2026-11-05', ratio: '4' }], 'test');
    const sent: Note[] = [];
    const send = async (n: Note) => {
      sent.push(n);
    };
    await checkNotifications(db, PREFS, { now: MONDAY, send });
    await checkNotifications(db, PREFS, { now: MONDAY + 60_000, send });
    expect(await loadAlerts(db)).toMatchObject([{ value: 150, enabled: true }]);
    expect(sent.map((n) => n.title)).toEqual(['THYAO bölündü: alarm seviyesi güncellendi']);
  });
});

describe('news while offline', () => {
  it('does not count a scan in which every source failed', async () => {
    const db = await setup();
    const report = await scanNews(
      db,
      async () => {
        throw new MarketError('network', 'Bağlantı yok');
      },
      { now: MONDAY },
    );
    expect(report.sources).toBeGreaterThan(0);
    expect(scanFailed(report)).toBe(true);
    expect(scanFailed({ added: [], failed: [], held: 0, sources: 0 })).toBe(false);
  });
});
