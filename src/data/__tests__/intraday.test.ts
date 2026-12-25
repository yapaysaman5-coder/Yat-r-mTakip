import { describe, expect, it } from '@jest/globals';

import { buildIntradaySeries, trDayEnd, trDayStart, type Transaction } from '@/domain';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { DEMO_PORTFOLIO_ID, seedDemo } from '../demo/seed';
import { MarketRouter } from '../market/router';
import { BAR_MS, MarketError, type Bar, type MarketSource } from '../market/types';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { BarCache, hourlyBaseDay, loadIntraday, pointsInDollars } from '../service/intraday';
import { loadPortfolioData } from '../service/load';
import { saveTransaction } from '../service/transactions';
import {
  chartEvents,
  drawsHourly,
  homeChart,
  intradayChart,
  modeValues,
  periodStats,
  readPoint,
  weekChart,
  weeksBack,
} from '../view/chart';
import { inDollars } from '../view/dollarView';
import { buildPortfolioView } from '../view/portfolioView';

/** Wednesday 11 Nov 2026, 16:00 in Istanbul. */
const NOW = new Date('2026-11-11T13:00:00Z');
const T0 = trDayStart('2026-11-11');
const at = (hhmm: string) => Date.parse(`2026-11-11T${hhmm}:00Z`);

/** Five-minute bars between two UTC times, moving linearly from `a` to `b`. */
function line(from: string, to: string, a: number, b: number): Bar[] {
  const out: Bar[] = [];
  const t1 = at(from);
  const n = (at(to) - t1) / BAR_MS.day;
  for (let k = 0; k <= n; k++) {
    const c = a + ((b - a) * (k + 1)) / (n + 1);
    const o = a + ((b - a) * k) / (n + 1);
    out.push({
      t: t1 + k * BAR_MS.day,
      open: o,
      high: Math.max(o, c),
      low: Math.min(o, c),
      close: c,
    });
  }
  return out;
}

function source(id: MarketSource['id'], table: Record<string, Bar[] | Error>): MarketSource {
  return {
    id,
    quotes: async () => new Map(),
    history: async () => ({ closes: [], splits: [], dividends: [] }),
    async bars(ref) {
      const v = table[ref];
      if (v instanceof Error) throw v;
      return v ?? [];
    },
  };
}

/**
 * Since 3 Nov: ₺20.000 in, 100 THYAO at ₺95. Today at 13:00: ₺50.000 more, and at 13:05
 * 0,01 BTC at $70.500 (rate 42,3). Closes: THYAO 100 → 104, BTC $70.000 → $71.000,
 * USD/TRY 42 → 42,5.
 */
async function setup() {
  const db = openNodeDriver();
  await migrate(db);
  await insertPortfolio(db, {
    id: 'p',
    name: 'Ana',
    kind: 'user',
    sortOrder: 0,
    seriesDirtyFrom: null,
    createdAt: NOW.toISOString(),
  });
  await upsertAssets(
    db,
    [
      { id: 'BIST:THYAO', symbol: 'THYAO', market: 'BIST', currency: 'TRY' },
      { id: 'CRYPTO:BTC', symbol: 'BTC', market: 'CRYPTO', currency: 'USD' },
    ],
    NOW.toISOString(),
  );
  await upsertCloses(db, [
    ['BIST:THYAO', '2026-11-03', 95],
    ['BIST:THYAO', '2026-11-04', 96],
    ['BIST:THYAO', '2026-11-10', 100],
    ['BIST:THYAO', '2026-11-11', 104],
    ['CRYPTO:BTC', '2026-11-10', 70_000],
    ['CRYPTO:BTC', '2026-11-11', 71_000],
    ['FX:USDTRY', '2026-11-03', 41.5],
    ['FX:USDTRY', '2026-11-10', 42],
    ['FX:USDTRY', '2026-11-11', 42.5],
  ]);
  const records: Omit<Transaction, 'id'>[] = [
    { type: 'DEPOSIT', ts: '2026-11-03T07:00:00Z', amount: '20000' },
    {
      type: 'BUY',
      ts: '2026-11-03T08:00:00Z',
      assetId: 'BIST:THYAO',
      quantity: '100',
      price: '95',
    },
    { type: 'DEPOSIT', ts: '2026-11-11T10:00:00Z', amount: '50000' },
    {
      type: 'BUY',
      ts: '2026-11-11T10:05:00Z',
      assetId: 'CRYPTO:BTC',
      quantity: '0.01',
      price: '70500',
      fxRate: '42.3',
    },
  ];
  for (const r of records) {
    const res = await saveTransaction(db, 'p', { id: '', ...r } as Transaction, { now: NOW });
    expect(res.ok).toBe(true);
  }
  const data = (await loadPortfolioData(db, 'p', { now: NOW }))!;
  return { db, data, view: buildPortfolioView(data) };
}

const healthy = () =>
  new MarketRouter(
    {
      yahoo: source('yahoo', {
        'THYAO.IS': line('07:00', '12:55', 100, 104),
        'USDTRY=X': line('00:00', '12:55', 42, 42.5),
      }),
      binance: source('binance', { BTCUSDT: line('00:00', '12:55', 70_000, 71_000) }),
    },
    async () => '',
    () => NOW.getTime(),
  );

describe('the portfolio inside the day', () => {
  it('values the holdings of each moment at that moment’s prices', async () => {
    const { db, data, view } = await setup();
    const s = await loadIntraday(db, data, 'day', { router: healthy(), now: NOW.getTime() });
    expect(s.missing).toEqual([]);
    expect(s.illustrative).toBe(false);
    expect(s.baseDay).toBe('2026-11-10');
    const p = s.points;
    // Starts at yesterday's close: 100 THYAO × 100 + ₺10.500 cash.
    expect(p[0]).toEqual({ t: T0, value: 20_500, cash: 10_500, netInvested: 20_000, flow: 0 });
    // Ends at today's prices: 100 × 104 + 0,01 × 71.000 × 42,5 + cash.
    expect(p.at(-1)!.t).toBe(NOW.getTime());
    expect(p.at(-1)!.value).toBeCloseTo(view.summary.totalValue, 6);
    expect(view.summary.totalValue).toBeCloseTo(10_400 + 30_175 + 30_678.5, 6);
    // The deposit has a point of its own, and the coin counts only after it was bought.
    const dep = p.find((x) => x.flow !== 0)!;
    expect(dep).toMatchObject({ t: at('10:00'), flow: 50_000, netInvested: 70_000 });
    const before = p.filter((x) => x.t < at('10:05'));
    expect(before.every((x) => x.cash >= 10_500 - 1e-9)).toBe(true);
    // Every five minutes inside BIST hours; before the open only the coin and the rate move.
    expect(p.some((x) => x.t === at('07:05'))).toBe(true);
    expect(p[1].t).toBe(at('00:05'));
    expect(p[2].t - p[1].t).toBe(BAR_MS.day);
    expect(new Set(p.map((x) => x.t)).size).toBe(p.length);
  });

  it('as a chart: today’s gain matches the summary; the deposit is not a gain', async () => {
    const { db, data, view } = await setup();
    const s = await loadIntraday(db, data, 'day', { router: healthy(), now: NOW.getTime() });
    const c = homeChart(view, '1G', NOW.getTime(), s);
    expect(c.interval).toBe('intraday');
    expect(c.changeAmount).toBeCloseTo(view.summary.dailyChange, 6);
    expect(c.reference).toBe(20_500);
    // Return: no jump at the deposit (units are issued at the unit value).
    const r = modeValues(c, 'return');
    const k = c.times.indexOf(at('10:00'));
    expect(Math.abs(r[k] - r[k - 1])).toBeLessThan(0.01);
    expect(r.at(-1)).toBeCloseTo(c.changeRatio!, 12);
    // K/Z leaves the deposit out too.
    const pnl = modeValues(c, 'pnl');
    expect(Math.abs(pnl[k] - pnl[k - 1])).toBeLessThan(200);
    expect(periodStats(c, 'value')!.close).toBeCloseTo(view.summary.totalValue, 6);
    // The time-weighted index carries on from the daily one.
    const daily = view.series.unitValues;
    expect(c.base.unit).toBe(daily[view.series.dates.indexOf('2026-11-10')]);
  });

  it('an asset whose bars cannot be read stays at its last price until its quote', async () => {
    const { db, data } = await setup();
    const router = new MarketRouter(
      {
        yahoo: source('yahoo', {
          'THYAO.IS': line('07:00', '12:55', 100, 104),
          'USDTRY=X': line('00:00', '12:55', 42, 42.5),
        }),
        binance: source('binance', { BTCUSDT: new MarketError('network', 'offline') }),
      },
      async () => '',
      () => NOW.getTime(),
    );
    const s = await loadIntraday(db, data, 'day', { router, now: NOW.getTime() });
    expect(s.missing).toEqual(['CRYPTO:BTC']);
    const ok = await loadIntraday(db, data, 'day', { router: healthy(), now: NOW.getTime() });
    // At 11:00 the coin is still at yesterday's close; with its bars it would be higher.
    const t = at('11:00');
    const closeAt = (bars: Bar[]) => bars.find((b) => b.t + BAR_MS.day === t)!.close;
    const btc = closeAt(line('00:00', '12:55', 70_000, 71_000));
    const fx = closeAt(line('00:00', '12:55', 42, 42.5));
    const value = (x: typeof s) => x.points.find((pt) => pt.t === t)!.value;
    expect(value(ok) - value(s)).toBeCloseTo(0.01 * (btc - 70_000) * fx, 6);
    // Its stored price joins at the end, so the chart still ends at today's value.
    expect(s.points.at(-1)!.value).toBeCloseTo(ok.points.at(-1)!.value, 6);
  });

  it('the week: hourly, from the close seven days ago', async () => {
    const { db, data, view } = await setup();
    const hourly = (a: number, b: number) =>
      Array.from({ length: 7 * 24 }, (_, k) => {
        const t = trDayEnd('2026-11-04') + k * BAR_MS.week;
        const c = a + ((b - a) * (k + 1)) / (7 * 24);
        return { t, open: c, high: c, low: c, close: c };
      }).filter((x) => x.t <= NOW.getTime());
    const router = new MarketRouter(
      {
        yahoo: source('yahoo', { 'THYAO.IS': hourly(96, 104), 'USDTRY=X': hourly(41.5, 42.5) }),
        binance: source('binance', { BTCUSDT: hourly(69_000, 71_000) }),
      },
      async () => '',
      () => NOW.getTime(),
    );
    const s = await loadIntraday(db, data, 'week', { router, now: NOW.getTime() });
    expect(s.baseDay).toBe('2026-11-04');
    expect(s.points[0].t).toBe(trDayEnd('2026-11-04'));
    // The first point is the daily value of the base day.
    const i = view.series.dates.indexOf('2026-11-04');
    expect(s.points[0].value).toBeCloseTo(view.series.values[i], 6);
    expect(s.points[1].t - s.points[0].t).toBe(BAR_MS.week);
    expect(s.points.at(-1)!.value).toBeCloseTo(view.summary.totalValue, 6);
    const c = homeChart(view, '1H', NOW.getTime(), s);
    expect(c.interval).toBe('intraday');
    expect(c.reference).toBeUndefined();
    // Over the same week the hourly and the daily chart agree.
    expect(c.changeAmount).toBeCloseTo(homeChart(view, '1H', NOW.getTime()).changeAmount, 6);
  });
});

describe('hourly history: panning back and short records', () => {
  /** Hourly bars from 2 Nov on, moving from `a` to `b` until now. */
  const hourly = (a: number, b: number) => {
    const from = trDayEnd('2026-11-01');
    const n = Math.floor((NOW.getTime() - from) / BAR_MS.week);
    return Array.from({ length: n }, (_, k) => {
      const c = a + ((b - a) * (k + 1)) / n;
      return { t: from + k * BAR_MS.week, open: c, high: c, low: c, close: c };
    });
  };
  async function loaded() {
    const x = await setup();
    const router = new MarketRouter(
      {
        yahoo: source('yahoo', { 'THYAO.IS': hourly(95, 104), 'USDTRY=X': hourly(41.5, 42.5) }),
        binance: source('binance', { BTCUSDT: hourly(69_000, 71_000) }),
      },
      async () => '',
      () => NOW.getTime(),
    );
    const since = hourlyBaseDay(x.view.today, x.view.series.dates[0], 45);
    const s = await loadIntraday(x.db, x.data, 'week', { router, now: NOW.getTime(), since });
    return { ...x, s, since };
  }

  it('starts the day before the first record, but never further back than asked', () => {
    expect(hourlyBaseDay('2026-11-11', '2026-11-03', 45)).toBe('2026-11-02');
    expect(hourlyBaseDay('2026-11-11', '2025-01-01', 45)).toBe('2026-09-27');
    expect(hourlyBaseDay('2026-11-11', undefined, 45)).toBe('2026-11-04');
  });

  it('draws short records hourly: from the first record, with its markers', async () => {
    const { view, s, since } = await loaded();
    expect(since).toBe('2026-11-02');
    expect(drawsHourly(view, '1A')).toBe(true);
    expect(drawsHourly(view, 'Tümü')).toBe(true);
    expect(drawsHourly(view, '1G')).toBe(false);
    const c = homeChart(view, '1A', NOW.getTime(), s);
    expect(c.interval).toBe('intraday');
    expect(c.values.length).toBeGreaterThan(100);
    // Nothing is drawn before the first record.
    expect(c.values[0]).toBeGreaterThan(0);
    expect(c.times[0]).toBeGreaterThanOrEqual(Date.parse('2026-11-03T07:00:00Z'));
    expect(c.inception).toBe(true);
    expect(c.base).toEqual({ value: 0, netInvested: 0, unit: 1 });
    expect(c.changeAmount).toBeCloseTo(
      view.summary.totalValue - c.netInvested[c.netInvested.length - 1],
      6,
    );
    const events = chartEvents(c, view.history);
    const kinds = events.map((e) => `${e.kind}@${e.index === 0 ? 'start' : 'later'}`);
    expect(kinds).toContain('deposit@start');
    expect(events.filter((e) => e.kind === 'buy').length).toBe(2);
    // Every record is on exactly one point, and reading that point lists it.
    const marked = events.flatMap((e) => e.items.map((h) => h.id));
    expect(new Set(marked).size).toBe(view.history.filter((h) => !h.isAuto).length);
    const last = events[events.length - 1];
    expect(readPoint(c, last.index, 'value', view.history)!.records.map((h) => h.id)).toContain(
      last.items[0].id,
    );
  });

  it('goes back a week at a time on the small chart', async () => {
    const { view, s } = await loaded();
    expect(weeksBack(view, 45)).toBe(1);
    const now = weekChart(view, s, 0);
    expect(now.times[0]).toBe(trDayEnd('2026-11-04'));
    expect(now.times.at(-1)).toBe(NOW.getTime());
    const before = weekChart(view, s, 1);
    expect(before.times.at(-1)).toBe(trDayEnd('2026-11-04'));
    expect(before.times[0]).toBeGreaterThanOrEqual(Date.parse('2026-11-03T07:00:00Z'));
    expect(before.values.at(-1)).toBeCloseTo(
      s.points.find((p) => p.t === trDayEnd('2026-11-04'))!.value,
      6,
    );
    // The two weeks meet: nothing is counted twice or left out.
    expect(before.changeAmount + now.changeAmount).toBeCloseTo(
      homeChart(view, 'Tümü', NOW.getTime(), s).changeAmount,
      6,
    );
  });
});

describe('inside the day, in dollars', () => {
  it('each moment at that moment’s rate; money in at the rate it came in', () => {
    const lira = [
      { t: 0, value: 100_000, cash: 100_000, netInvested: 100_000, flow: 0 },
      { t: 10, value: 110_000, cash: 60_000, netInvested: 110_000, flow: 10_000 },
    ];
    const usd = { start: 40, path: [[5, 50]] as const };
    expect(pointsInDollars(lira, usd, 2_400)).toEqual([
      { t: 0, value: 2_500, cash: 2_500, netInvested: 2_400, flow: 0 },
      { t: 10, value: 2_200, cash: 1_200, netInvested: 2_600, flow: 200 },
    ]);
  });

  it('starts at yesterday’s close at yesterday’s rate and ends at the dollar view', async () => {
    const { db, view } = await setup();
    const usd = inDollars(view)!;
    const base = usd.series.dates.indexOf('2026-11-10');
    // Net invested at the base day: 20.000 TL in on 3 November at 41,5.
    expect(usd.series.netInvested[base]).toBeCloseTo(20_000 / 41.5, 9);
    const s = await loadIntraday(db, usd.data, 'day', {
      router: healthy(),
      now: NOW.getTime(),
      dollars: { startNetInvested: usd.series.netInvested[base] },
    });
    const p = s.points;
    expect(p[0].value).toBeCloseTo(20_500 / 42, 9);
    expect(p.at(-1)!.value).toBeCloseTo(usd.summary.totalValue, 9);
    // The 50.000 TL came in at 10:00, at that moment's rate (between 42 and 42,5).
    const dep = p.find((x) => x.flow !== 0)!;
    const rate = 50_000 / dep.flow;
    expect(rate).toBeGreaterThan(42);
    expect(rate).toBeLessThan(42.5);
    expect(dep.netInvested).toBeCloseTo(20_000 / 41.5 + dep.flow, 9);
    // Today's dollar gain: the daily figure counts today's money at today's rate instead.
    const c = homeChart(usd, '1G', NOW.getTime(), s);
    expect(c.changeAmount).toBeCloseTo(usd.summary.dailyChange + 50_000 / 42.5 - dep.flow, 6);
    expect(c.base.unit).toBe(usd.series.unitValues[base]);
  });
});

describe('bar cache', () => {
  it('asks the sources again only when the bars are old', async () => {
    const { db, data } = await setup();
    let asked = 0;
    const counting = (id: MarketSource['id'], table: Record<string, Bar[]>): MarketSource => ({
      ...source(id, table),
      async bars(ref) {
        asked++;
        return table[ref] ?? [];
      },
    });
    const router = new MarketRouter(
      {
        yahoo: counting('yahoo', { 'THYAO.IS': line('07:00', '12:55', 100, 104) }),
        binance: counting('binance', { BTCUSDT: line('00:00', '12:55', 70_000, 71_000) }),
      },
      async () => '',
      () => NOW.getTime(),
    );
    const cache = new BarCache();
    const first = await loadIntraday(db, data, 'day', { router, now: NOW.getTime(), cache });
    const n = asked;
    expect(n).toBeGreaterThanOrEqual(3);
    const second = await loadIntraday(db, data, 'day', {
      router,
      now: NOW.getTime() + 30_000,
      cache,
    });
    expect(asked).toBe(n);
    // Same bars: the same path up to the earlier moment (later, a point for the new now).
    const k = first.points.length - 1;
    expect(second.points.slice(0, k)).toEqual(first.points.slice(0, k));
    await loadIntraday(db, data, 'day', { router, now: NOW.getTime() + 61_000, cache });
    expect(asked).toBe(2 * n);
    cache.clear();
    await loadIntraday(db, data, 'week', { router, now: NOW.getTime(), cache });
    expect(asked).toBeGreaterThan(2 * n);
  });
});

describe('the example portfolio', () => {
  it('uses illustrative bars that start at yesterday’s close and end at today’s value', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await seedDemo(db, { now: NOW });
    const data = (await loadPortfolioData(db, DEMO_PORTFOLIO_ID, { now: NOW }))!;
    const view = buildPortfolioView(data);
    const router = new MarketRouter(
      {},
      async () => '',
      () => NOW.getTime(),
    );
    const s = await loadIntraday(db, data, 'day', { router, now: NOW.getTime() });
    expect(s.illustrative).toBe(true);
    expect(s.points.length).toBeGreaterThan(100);
    expect(s.points[0].value).toBeCloseTo(view.summary.totalValue - view.summary.dailyChange, 4);
    expect(s.points.at(-1)!.value).toBeCloseTo(view.summary.totalValue, 4);
    const again = await loadIntraday(db, data, 'day', { router, now: NOW.getTime() });
    expect(again.points).toEqual(s.points);
    const c = intradayChart(view, s);
    expect(c.changeAmount).toBeCloseTo(view.summary.dailyChange, 4);
  });
});

describe('holdings at a moment', () => {
  it('prices fall back to the start, then to the last trade', () => {
    const assets = new Map([
      ['A', { id: 'A', symbol: 'A', market: 'BIST' as const, currency: 'TRY' as const }],
      ['B', { id: 'B', symbol: 'B', market: 'US' as const, currency: 'USD' as const }],
    ]);
    const txns: Transaction[] = [
      { id: '1', type: 'DEPOSIT', ts: '2026-11-11T00:00:00Z', amount: '1000' },
      {
        id: '2',
        type: 'BUY',
        ts: '2026-11-11T00:00:01Z',
        assetId: 'A',
        quantity: '1',
        price: '10',
      },
      {
        id: '3',
        type: 'BUY',
        ts: '2026-11-11T00:00:02Z',
        assetId: 'B',
        quantity: '1',
        price: '5',
        fxRate: '40',
      },
    ];
    const t = Date.parse('2026-11-11T01:00:00Z');
    const pts = buildIntradaySeries(txns, assets, { A: { start: 11, path: [[t + 10, 12]] } }, {}, [
      t,
      t + 20,
    ]);
    // A: start price, then its path; B: no path and no rate → its trade price and rate.
    expect(pts.map((p) => p.value)).toEqual([790 + 11 + 200, 790 + 12 + 200]);
    expect(pts[0].flow).toBe(0);
  });
});
