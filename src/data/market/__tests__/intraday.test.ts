import { describe, expect, it } from '@jest/globals';

import { trDay, trDayStart } from '@/domain';

import { instrumentFor } from '../instruments';
import { binance, parseKlineBars } from '../providers/binance';
import { mock } from '../providers/mock';
import { parseChartBars, yahoo } from '../providers/yahoo';
import { MarketRouter, multiplyBars } from '../router';
import { syntheticBars } from '../synthetic';
import { BAR_MS, MarketError, type Bar, type MarketSource } from '../types';
import { fakeHttp, fixture } from './fakeHttp';

const DAY = trDayStart('2026-11-09');
const DAY_MS = 86_400_000;

describe('intraday bars from the sources', () => {
  /**
   * Binance: recorded on 20 Dec 2026. Yahoo answered this machine with HTTP 429, so its
   * fixture is built in the chart endpoint's format (the same one as the daily fixture, with
   * the gaps Yahoo leaves as nulls).
   */
  it('Yahoo: skips empty bars and the previous session', () => {
    const text = fixture('yahoo-chart-THYAO-5m.json');
    const all = parseChartBars(text, 0);
    const today = parseChartBars(text, DAY);
    expect(all.length).toBeGreaterThan(today.length);
    expect(today.every((b) => b.t >= DAY && trDay(b.t) === '2026-11-09')).toBe(true);
    expect(today).toHaveLength(88); // 90 bars from 10:00 to 17:25, two without a trade
    expect(today[0].t).toBe(Date.parse('2026-11-09T07:00:00Z'));
    expect(today.at(-1)!.close).toBe(308.75);
    for (const b of today) {
      expect(b.high).toBeGreaterThanOrEqual(Math.max(b.open, b.close));
      expect(b.low).toBeLessThanOrEqual(Math.min(b.open, b.close));
    }
  });

  it('Binance: candles as bars (recorded)', () => {
    const five = parseKlineBars(fixture('binance-klines-5m-BTCUSDT.json'));
    expect(five).toHaveLength(12);
    expect(five[1].t - five[0].t).toBe(BAR_MS.day);
    const hour = parseKlineBars(fixture('binance-klines-1h-BTCUSDT.json'));
    expect(hour[1].t - hour[0].t).toBe(BAR_MS.week);
    expect(hour.every((b) => b.close > 1000 && b.high >= b.low)).toBe(true);
    expect(() => parseKlineBars('{"code":-1121}')).toThrow(MarketError);
  });

  it('asks each source for the right interval', async () => {
    const http = fakeHttp([
      [/query1.*THYAO\.IS\?range=2d&interval=5m/, fixture('yahoo-chart-THYAO-5m.json')],
      [/query1.*THYAO\.IS\?range=(7d|1mo|3mo)&interval=60m/, fixture('yahoo-chart-THYAO-5m.json')],
      [/klines\?symbol=BTCUSDT&interval=5m/, fixture('binance-klines-5m-BTCUSDT.json')],
      [/klines\?symbol=BTCUSDT&interval=1h/, fixture('binance-klines-1h-BTCUSDT.json')],
    ]);
    expect(await yahoo.bars!('THYAO.IS', 'day', DAY, http)).toHaveLength(88);
    const week = Date.now() - 6 * DAY_MS;
    await yahoo.bars!('THYAO.IS', 'week', week, http);
    expect(http.calls.at(-1)).toMatch(/range=7d&interval=60m/);
    // An asset's hourly candles reach back a month (or three).
    await yahoo.bars!('THYAO.IS', 'week', Date.now() - 30 * DAY_MS, http);
    expect(http.calls.at(-1)).toMatch(/range=1mo&interval=60m/);
    await yahoo.bars!('THYAO.IS', 'week', Date.now() - 60 * DAY_MS, http);
    expect(http.calls.at(-1)).toMatch(/range=3mo&interval=60m/);
    expect((await yahoo.bars!('THYAO.IS', 'week', 0, http)).length).toBeGreaterThan(88);
    const from = Date.now() - 3_600_000;
    await binance.bars!('BTCUSDT', 'day', from, http);
    await binance.bars!('BTCUSDT', 'week', from, http);
    expect(http.calls.at(-2)).toContain(`startTime=${from}`);
    expect(http.calls.at(-2)).toMatch(/limit=1[45]$/); // 12 steps + 2, one more once a ms passes
    expect(http.calls.at(-1)).toMatch(/interval=1h/);
  });
});

describe('long intraday history', () => {
  const kline = (t: number) => [t, '1', '1', '1', '1', '1', t + 3_599_999];

  it('Binance: pages beyond 1 000 candles, and 4 sa is its own interval', async () => {
    const now = Date.now();
    const start = now - 2500 * 3_600_000;
    const http = fakeHttp([
      [
        /klines/,
        (url) => {
          const u = new URL(url);
          const from = Number(u.searchParams.get('startTime'));
          const step = u.searchParams.get('interval') === '4h' ? 4 * 3_600_000 : 3_600_000;
          const limit = Number(u.searchParams.get('limit'));
          const rows = [];
          for (let t = from; t <= now && rows.length < limit; t += step) rows.push(kline(t));
          return JSON.stringify(rows);
        },
      ],
    ]);
    const hourly = await binance.bars!('BTCUSDT', 'week', start, http);
    expect(hourly.length).toBeGreaterThanOrEqual(2500);
    expect(http.calls).toHaveLength(3);
    expect(hourly.every((b, i) => i === 0 || b.t > hourly[i - 1].t)).toBe(true);
    await binance.bars!('BTCUSDT', 'four', start, http);
    expect(http.calls.at(-1)).toMatch(/interval=4h/);
  });

  it('Yahoo: beyond three months it asks for two years, and falls back', async () => {
    const chart = fixture('yahoo-chart-THYAO-5m.json');
    const long = fakeHttp([[/interval=60m/, chart]]);
    await yahoo.bars!('THYAO.IS', 'week', Date.now() - 365 * DAY_MS, long);
    expect(long.calls[0]).toMatch(/period1=\d+&period2=\d+&interval=60m/);
    const short = fakeHttp([[/range=3mo&interval=60m/, chart]]);
    await yahoo.bars!('THYAO.IS', 'four', Date.now() - 1460 * DAY_MS, short);
    expect(short.calls.at(-1)).toMatch(/range=3mo/);
  });
});

describe('router', () => {
  const bars = (closes: number[], t0 = 0, step = 1000): Bar[] =>
    closes.map((c, i) => ({ t: t0 + i * step, open: c, high: c, low: c, close: c }));

  const source = (id: MarketSource['id'], table: Record<string, Bar[] | Error>): MarketSource => ({
    id,
    quotes: async () => new Map(),
    history: async () => ({ closes: [], splits: [], dividends: [] }),
    async bars(ref) {
      const v = table[ref];
      if (v instanceof Error) throw v;
      return v ?? [];
    },
  });

  it('falls back down the list and converts with a multiplier', async () => {
    const r = new MarketRouter(
      {
        yahoo: source('yahoo', {
          'USDTRY=X': bars([40, 41]),
          'EURTRY=X': new MarketError('not_found', 'Yahoo: veri yok'),
        }),
        binance: source('binance', { EURUSDT: bars([1.1, 1.2], 500) }),
      },
      fakeHttp([]),
    );
    const eur = await r.bars(instrumentFor('FX:EURTRY')!, 'day', 0);
    expect(eur.source).toBe('binance');
    // 500 → the USD/TRY bar at 0 (40); 1500 → the one at 1000 (41).
    expect(eur.bars.map((b) => b.close)).toEqual([1.1 * 40, 1.2 * 41]);
  });

  it('a market that has not opened gives no bars; funds have none', async () => {
    const r = new MarketRouter({ yahoo: source('yahoo', {}) }, fakeHttp([]));
    expect(await r.bars(instrumentFor('BIST:THYAO')!, 'day', 0)).toEqual({
      bars: [],
      source: 'yahoo',
    });
    expect((await r.bars(instrumentFor('FUND:AFT')!, 'day', 0)).bars).toEqual([]);
  });

  it('reports the error when every source failed', async () => {
    const r = new MarketRouter(
      { yahoo: source('yahoo', { AAPL: new MarketError('network', 'offline') }) },
      fakeHttp([]),
    );
    await expect(r.bars(instrumentFor('US:AAPL')!, 'day', 0)).rejects.toThrow('offline');
  });

  it('multiplies bar by bar with the last known rate', () => {
    expect(
      multiplyBars(bars([1, 2, 3], 0, 10), bars([10, 20], 15, 10)).map((b) => b.close),
    ).toEqual([10, 20, 30]);
    expect(multiplyBars(bars([1]), [])).toEqual([]);
  });
});

describe('illustrative bars', () => {
  it('follow trading hours and end at the current price', () => {
    const now = Date.parse('2026-11-09T12:02:00Z'); // Monday 15:02 in Istanbul
    const from = trDayStart('2026-11-09');
    const closes: Record<string, number> = { '2026-11-06': 100 };
    const b = syntheticBars({
      key: 'BIST:THYAO',
      venue: 'BIST',
      span: 'day',
      from,
      now,
      closeOn: (d) => closes[d],
      price: 104,
    });
    expect(b[0].t).toBe(Date.parse('2026-11-09T07:00:00Z'));
    expect(b.at(-1)!.t).toBe(Date.parse('2026-11-09T12:00:00Z'));
    expect(b[0].open).toBeCloseTo(100, 10); // from Friday's close
    expect(b.at(-1)!.close).toBeCloseTo(104, 10);
    expect(
      b.every((x) => x.high >= Math.max(x.open, x.close) && x.low <= Math.min(x.open, x.close)),
    ).toBe(true);
    const crypto = syntheticBars({
      key: 'BTC',
      venue: 'CRYPTO',
      span: 'day',
      from,
      now,
      closeOn: () => 70_000,
      price: 71_000,
    });
    expect(crypto[0].t).toBe(from);
    expect(crypto).toHaveLength(Math.floor((now - from) / BAR_MS.day) + 1);
  });

  it('spread an example move over a day its market is closed', () => {
    const now = Date.parse('2026-12-20T09:00:00Z'); // Sunday 12:00 in Istanbul
    const from = trDayStart('2026-12-20');
    const b = syntheticBars({
      key: 'BIST:THYAO',
      venue: 'BIST',
      span: 'day',
      from,
      now,
      closeOn: (d) => (d === '2026-12-18' ? 100 : undefined),
      price: 103,
    });
    expect(b[0].t).toBe(from);
    expect(b).toHaveLength(Math.floor((now - from) / BAR_MS.day) + 1);
    expect(b[0].open).toBeCloseTo(100, 10);
    expect(b.at(-1)!.close).toBeCloseTo(103, 10);
  });

  it('read the same hour by hour as five minute by five minute', () => {
    const now = Date.parse('2026-11-09T12:02:00Z');
    const args = {
      key: 'BTC',
      venue: 'CRYPTO' as const,
      now,
      closeOn: (d: string) => (d < '2026-11-09' ? 70_000 + Number(d.slice(8)) * 100 : undefined),
      price: 71_000,
    };
    const day = syntheticBars({ ...args, span: 'day', from: trDayStart('2026-11-09') });
    const week = syntheticBars({ ...args, span: 'week', from: trDayStart('2026-11-03') });
    const today = week.filter((b) => b.t >= trDayStart('2026-11-09'));
    expect(today).toHaveLength(Math.floor((now - trDayStart('2026-11-09')) / BAR_MS.week) + 1);
    for (const h of today) {
      const inside = day.filter((b) => b.t >= h.t && b.t < h.t + BAR_MS.week);
      expect(h.open).toBe(inside[0].open);
      expect(h.close).toBe(inside.at(-1)!.close);
      expect(h.high).toBe(Math.max(...inside.map((b) => b.high)));
      expect(h.low).toBe(Math.min(...inside.map((b) => b.low)));
    }
    expect(week.at(-1)!.close).toBeCloseTo(71_000, 10);
  });

  it('the preview source has them for every reference', async () => {
    const b = await mock.bars!('BTCUSDT', 'week', Date.now() - 2 * 86_400_000, fakeHttp([]));
    expect(b.length).toBeGreaterThan(40);
    expect(b[1].t - b[0].t).toBe(BAR_MS.week);
  });
});
