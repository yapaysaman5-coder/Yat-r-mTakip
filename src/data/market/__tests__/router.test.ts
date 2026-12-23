import { describe, expect, it } from '@jest/globals';

import { FIXED_INSTRUMENTS, instrumentFor } from '../instruments';
import { joins, MarketRouter, multiply, redenominated, withTail } from '../router';
import { isyatirim as isyatirimSource } from '../providers/isyatirim';
import { searchInstruments, catalogSize } from '../search';
import {
  dayRange,
  MarketError,
  type DailyClose,
  type MarketSource,
  type SourceQuote,
} from '../types';
import { fakeHttp } from './fakeHttp';

const q = (price: number, prevClose: number | null = null): SourceQuote => ({
  price,
  prevClose,
  time: 1_000,
  delayMinutes: 0,
});

/** A source that answers from a table, or fails with the given error. */
function source(
  id: MarketSource['id'],
  prices: Record<string, number>,
  fail?: MarketError,
  history: Record<string, DailyClose[]> = {},
): MarketSource & { calls: string[][] } {
  const calls: string[][] = [];
  return {
    id,
    calls,
    async quotes(refs) {
      calls.push([...refs]);
      if (fail) throw fail;
      return new Map(
        refs.filter((r) => r in prices).map((r) => [r, q(prices[r], prices[r] * 0.99)]),
      );
    },
    async history(ref) {
      if (fail) throw fail;
      return { closes: history[ref] ?? [], splits: [], dividends: [] };
    },
  };
}

const inst = (id: string) => instrumentFor(id)!;

describe('instruments', () => {
  it('maps asset ids to sources in order of preference', () => {
    expect(inst('BIST:THYAO').sources.map((s) => `${s.source}:${s.ref}`)).toEqual([
      'yahoo:THYAO.IS',
      'isyatirim:THYAO',
    ]);
    expect(inst('US:AAPL').currency).toBe('USD');
    expect(inst('CRYPTO:BTC').sources.map((s) => s.ref)).toEqual(['BTCUSDT', 'bitcoin']);
    expect(inst('CRYPTO:USDT').sources.map((s) => s.source)).toEqual(['coingecko']);
    expect(inst('CRYPTO:NEWCOIN').sources.map((s) => s.ref)).toEqual(['NEWCOINUSDT']);
    expect(inst('FX:USDTRY').name).toBe('Dolar/TL');
    expect(instrumentFor('demo:THYAO')).toBeNull();
    expect(instrumentFor('XYZ:ABC')).toBeNull();
    expect(FIXED_INSTRUMENTS.length).toBeGreaterThan(5);
  });
});

describe('source router', () => {
  it('batches by source and falls back when a source fails or lacks a symbol', async () => {
    const yahoo = source('yahoo', {}, new MarketError('http', '429', 429));
    const isy = source('isyatirim', { THYAO: 299.25 });
    const binance = source('binance', { BTCUSDT: 74_600, USDTTRY: 50.1 });
    const router = new MarketRouter({ yahoo, isyatirim: isy, binance }, fakeHttp([]), () => 0);
    const r = await router.quotes([
      inst('BIST:THYAO'),
      inst('CRYPTO:BTC'),
      inst('FX:USDTRY'),
      inst('US:AAPL'),
    ]);
    expect(r.quotes.get('BIST:THYAO')).toMatchObject({ price: 299.25, source: 'isyatirim' });
    expect(r.quotes.get('CRYPTO:BTC')).toMatchObject({ price: 74_600, source: 'binance' });
    expect(r.quotes.get('FX:USDTRY')).toMatchObject({ price: 50.1, source: 'binance' });
    expect(r.failed.get('US:AAPL')).toBe('429');
    expect(r.offline).toBe(false);
    // Yahoo is resting now: the next round does not ask it at all.
    yahoo.calls.length = 0;
    await router.quotes([inst('BIST:THYAO')]);
    expect(yahoo.calls).toEqual([]);
    expect(router.status()[0]).toMatchObject({ source: 'yahoo', failures: 1 });
  });

  it('rests a failing source longer each time and tries it again afterwards', async () => {
    let t = 0;
    const yahoo = source('yahoo', {}, new MarketError('http', '429', 429));
    const router = new MarketRouter({ yahoo }, fakeHttp([]), () => t);
    await router.quotes([inst('US:AAPL')]);
    expect(router.status()[0].restingFor).toBe(30_000);
    t = 30_000;
    await router.quotes([inst('US:AAPL')]);
    expect(router.status()[0].restingFor).toBe(60_000);
    expect(yahoo.calls).toHaveLength(2);
  });

  it('prices the Darphane coins by their gold content, from one gold quote', async () => {
    const binance = source('binance', { PAXGTRY: 206_100 });
    const router = new MarketRouter({ binance }, fakeHttp([]));
    const ids = ['GAU', 'CEYREK', 'YARIM', 'TAM', 'GREMSE', 'ATA'].map((k) => `COMMODITY:${k}`);
    const r = await router.quotes(ids.map(inst));
    const gram = 206_100 / 31.1034768;
    const fine = (g: number) => gram * g * (22 / 24);
    expect(r.quotes.get('COMMODITY:CEYREK')!.price).toBeCloseTo(fine(1.754), 6);
    expect(r.quotes.get('COMMODITY:YARIM')!.price).toBeCloseTo(fine(3.508), 6);
    expect(r.quotes.get('COMMODITY:TAM')!.price).toBeCloseTo(fine(7.016), 6);
    expect(r.quotes.get('COMMODITY:GREMSE')!.price).toBeCloseTo(fine(17.54), 6);
    expect(r.quotes.get('COMMODITY:ATA')!.price).toBeCloseTo(fine(7.216), 6);
    // A çeyrek holds about 1.6 g of fine gold.
    expect(r.quotes.get('COMMODITY:CEYREK')!.price / gram).toBeCloseTo(1.6078, 4);
    expect(searchInstruments('çeyrek').some((x) => x.id === 'COMMODITY:CEYREK')).toBe(true);
  });

  it('derives gram gold and Euro/TL, and reports being offline', async () => {
    const binance = source('binance', { PAXGTRY: 206_100, EURUSDT: 1.12, USDTTRY: 50 });
    const router = new MarketRouter({ binance }, fakeHttp([]));
    const r = await router.quotes([inst('COMMODITY:GAU'), inst('FX:EURTRY')]);
    expect(r.quotes.get('COMMODITY:GAU')!.price).toBeCloseTo(206_100 / 31.1034768, 6);
    expect(r.quotes.get('FX:EURTRY')!.price).toBeCloseTo(56, 9);
    expect(r.quotes.get('FX:EURTRY')!.prevClose).toBeCloseTo(1.12 * 0.99 * 50 * 0.99, 9);
    expect(r.quotes.has('FX:USDTRY')).toBe(false); // only a helper here

    const offline = new MarketRouter(
      { binance: source('binance', {}, new MarketError('network', 'no net')) },
      fakeHttp([]),
    );
    expect((await offline.quotes([inst('CRYPTO:BTC')])).offline).toBe(true);
  });

  it('takes history from the first source that has it, converting with a multiplier', async () => {
    const yahoo = source('yahoo', {}, undefined, {
      'GC=F': [
        { date: '2026-01-05', close: 3110.34768 },
        { date: '2026-01-06', close: 3110.34768 * 2 },
      ],
      'USDTRY=X': [
        { date: '2025-12-31', close: 40 },
        { date: '2026-01-06', close: 41 },
      ],
    });
    const binance = source('binance', {}, new MarketError('http', '451', 451));
    const router = new MarketRouter({ yahoo, binance }, fakeHttp([]));
    const h = await router.history(inst('COMMODITY:GAU'), '2026-01-01', '2026-01-10');
    expect(h.source).toBe('yahoo');
    expect(h.closes.map((c) => c.date)).toEqual(['2026-01-05', '2026-01-06']);
    expect(h.closes[0].close).toBeCloseTo(100 * 40, 9);
    expect(h.closes[1].close).toBeCloseTo(200 * 41, 9);
    await expect(
      router.history(inst('INDEX:XU030'), '2026-01-01', '2026-01-10'),
    ).rejects.toBeInstanceOf(MarketError);
  });

  it("scales a day's open, high and low with its close, and drops them from a product", async () => {
    const yahoo = source('yahoo', {}, undefined, {
      'GC=F': [{ date: '2026-01-05', close: 3110, open: 3000, high: 3200, low: 2900 }],
      'USDTRY=X': [{ date: '2026-01-05', close: 40 }],
    });
    const binance = source('binance', {}, undefined, {
      PAXGTRY: [{ date: '2026-01-05', close: 311, open: 300, high: 320, low: 290 }],
    });
    const scaled = await new MarketRouter({ binance }, fakeHttp([])).history(
      inst('COMMODITY:GAU'),
      '2026-01-01',
      '2026-01-10',
    );
    expect(scaled.closes[0].open! / scaled.closes[0].close).toBeCloseTo(300 / 311, 12);
    expect(scaled.closes[0].high! / scaled.closes[0].close).toBeCloseTo(320 / 311, 12);
    expect(scaled.closes[0].low! / scaled.closes[0].close).toBeCloseTo(290 / 311, 12);
    const product = await new MarketRouter({ yahoo }, fakeHttp([])).history(
      inst('COMMODITY:GAU'),
      '2026-01-01',
      '2026-01-10',
    );
    expect(Object.keys(product.closes[0]).sort()).toEqual(['close', 'date']);
  });

  it("keeps only the parts of a day's range that agree with its close", () => {
    expect(dayRange(10, 9, 11, 8)).toEqual({ open: 9, high: 11, low: 8 });
    expect(dayRange(10, null, 11, 8)).toEqual({ high: 11, low: 8 });
    expect(dayRange(10, 9, 9.5, 8)).toEqual({ open: 9, low: 8 }); // a high below the close
    expect(dayRange(10, 12, 11, 8)).toEqual({ open: 12, low: 8 }); // a high below the open
    expect(dayRange(10, 0, NaN, -1)).toEqual({});
  });

  it('multiplies series day by day, carrying the last value', () => {
    expect(
      multiply(
        [
          { date: '2026-01-01', close: 1 },
          { date: '2026-01-03', close: 2 },
        ],
        [{ date: '2026-01-02', close: 10 }],
      ),
    ).toEqual([{ date: '2026-01-03', close: 20 }]);
  });
});

describe('symbol search', () => {
  it('finds BIST, US and crypto by ticker or name, Turkish letters included', () => {
    expect(catalogSize().bist).toBeGreaterThan(500);
    expect(searchInstruments('THYAO')[0]).toMatchObject({
      id: 'BIST:THYAO',
      name: 'Türk Hava Yolları',
    });
    expect(searchInstruments('türk hava')[0].id).toBe('BIST:THYAO');
    expect(searchInstruments('turk hava')[0].id).toBe('BIST:THYAO');
    expect(searchInstruments('aselsan')[0].id).toBe('BIST:ASELS');
    expect(searchInstruments('apple')[0].id).toBe('US:AAPL');
    expect(searchInstruments('btc')[0].id).toBe('CRYPTO:BTC');
    expect(searchInstruments('altın').some((r) => r.id === 'COMMODITY:GAU')).toBe(true);
    expect(searchInstruments('ethereum', { market: 'CRYPTO' })[0].id).toBe('CRYPTO:ETH');
    expect(searchInstruments('')).toEqual([]);
  });

  it('offers a typed ticker that is not in a catalog', () => {
    const r = searchInstruments('zzzq');
    expect(r.map((x) => x.id)).toEqual(['BIST:ZZZQ', 'US:ZZZQ', 'CRYPTO:ZZZQ']);
    expect(r.every((x) => x.unverified)).toBe(true);
    expect(searchInstruments('zzzq', { market: 'US' }).map((x) => x.id)).toEqual(['US:ZZZQ']);
  });
});

describe('4-hour candles', () => {
  const H = 3_600_000;
  const bar = (t: number, o: number, h: number, l: number, c: number) => ({
    t,
    open: o,
    high: h,
    low: l,
    close: c,
  });

  it('adds the candle still forming from the hourly bars after the last one', () => {
    const four = [bar(0, 1, 3, 0.5, 2)];
    const hourly = [
      bar(2 * H, 9, 9, 9, 9), // inside the finished candle: left out
      bar(4 * H, 2, 2.5, 1.8, 2.2),
      bar(5 * H, 2.2, 4, 2.1, 3),
      bar(8 * H, 3, 3.1, 2.9, 3.05),
    ];
    expect(withTail(four, hourly)).toEqual([
      bar(0, 1, 3, 0.5, 2),
      bar(4 * H, 2, 4, 1.8, 3),
      bar(8 * H, 3, 3.1, 2.9, 3.05),
    ]);
    expect(four).toEqual([bar(0, 1, 3, 0.5, 2)]); // not changed
  });

  it('come with the hourly bars from a source that has them', async () => {
    const hourly = [bar(0, 1, 1, 1, 1), bar(4 * H, 1, 1, 1, 1.5)];
    const src: MarketSource = {
      ...source('coingecko', {}),
      bars: async () => hourly,
      candles4h: async () => [bar(0, 1, 2, 0.5, 1)],
    };
    const r = new MarketRouter({ coingecko: src }, fakeHttp([]));
    const coin = { ...inst('CRYPTO:BTC'), sources: [{ source: 'coingecko' as const, ref: 'x' }] };
    const out = await r.bars(coin, 'week', 0);
    expect(out.four).toEqual([bar(0, 1, 2, 0.5, 1), bar(4 * H, 1, 1, 1, 1.5)]);
    // A day's 5-minute bars ask for none; a failure keeps the hourly bars.
    expect((await r.bars(coin, 'day', 0)).four).toBeUndefined();
    const failing = { ...src, candles4h: async () => Promise.reject(new Error('x')) };
    const r2 = new MarketRouter({ coingecko: failing }, fakeHttp([]));
    expect(await r2.bars(coin, 'week', 0)).toEqual({ bars: hourly, source: 'coingecko' });
  });
});

describe('router: the whole history (a chart asks for every day there is)', () => {
  const c = (date: string, close: number): DailyClose => ({ date, close });
  const asked: [string, string, string][] = [];
  /** A source that answers the days in [from, to] from a table, noting what it was asked. */
  const ranged = (
    id: MarketSource['id'],
    table: Record<string, DailyClose[]>,
    earliest?: (today: string) => string,
  ): MarketSource => ({
    id,
    earliest,
    async quotes() {
      return new Map();
    },
    async history(ref, from, to) {
      asked.push([id, from, to]);
      const closes = (table[ref] ?? []).filter((d) => d.date >= from && d.date <= to);
      return { closes, splits: [], dividends: [] };
    },
  });
  const btc = {
    ...inst('CRYPTO:BTC'),
    sources: [
      { source: 'binance' as const, ref: 'BTCUSDT' },
      { source: 'coingecko' as const, ref: 'bitcoin' },
    ],
    olderSources: [{ source: 'yahoo' as const, ref: 'BTC-USD' }],
  };
  const binance = ranged('binance', {
    BTCUSDT: [c('2017-08-17', 4285), c('2017-08-18', 4108)],
  });
  const coingecko = ranged('coingecko', { bitcoin: [c('2017-08-17', 4300)] }, () => '2025-12-23');

  it('reaches back through the older source when its price joins the first one', async () => {
    asked.length = 0;
    const yahoo = ranged('yahoo', {
      'BTC-USD': [c('2014-09-17', 457), c('2017-08-16', 4385), c('2017-08-17', 4331)],
    });
    const r = new MarketRouter({ binance, coingecko, yahoo }, fakeHttp([]));
    const h = await r.history(btc, '1971-01-01', '2017-08-18', { whole: true });
    expect(h.source).toBe('binance');
    expect(h.closes.map((d) => d.date)).toEqual([
      '2014-09-17',
      '2017-08-16',
      '2017-08-17',
      '2017-08-18',
    ]);
    // The first source's own close stays on the day they share.
    expect(h.closes[2].close).toBe(4285);
    // CoinGecko cannot go back that far, so it is not asked.
    expect(asked.some(([id]) => id === 'coingecko')).toBe(false);
    // A normal sync never asks the older source.
    asked.length = 0;
    const recent = await r.history(btc, '2017-08-10', '2017-08-18');
    expect(recent.closes).toHaveLength(2);
    expect(asked.map(([id]) => id)).toEqual(['binance']);
  });

  it('leaves out older days whose price does not join (another coin behind the symbol)', async () => {
    const yahoo = ranged('yahoo', {
      'BTC-USD': [c('2014-09-17', 1.2), c('2017-08-17', 1.3)],
    });
    const r = new MarketRouter({ binance, coingecko, yahoo }, fakeHttp([]));
    const h = await r.history(btc, '1971-01-01', '2017-08-18', { whole: true });
    expect(h.closes.map((d) => d.date)).toEqual(['2017-08-17', '2017-08-18']);
  });

  it('asks each source from its own oldest day', async () => {
    asked.length = 0;
    const isyatirim = ranged(
      'isyatirim',
      { X: [c('2010-01-04', 5)] },
      (t) => `${Number(t.slice(0, 4)) - 20}-01-01`,
    );
    const r = new MarketRouter({ isyatirim }, fakeHttp([]));
    const x = { ...inst('BIST:THYAO'), sources: [{ source: 'isyatirim' as const, ref: 'X' }] };
    await r.history(x, '1971-01-01', '2026-12-22', { whole: true });
    expect(asked[0]).toEqual(['isyatirim', '2006-01-01', '2026-12-22']);
  });

  it('İş Yatırım: BIST 100 and USD/TRY from 1997, a share 20 years back', () => {
    expect(isyatirimSource.earliest?.('2026-12-23', '@XU100')).toBe('1997-01-01');
    expect(isyatirimSource.earliest?.('2026-12-23', '@USDTRY')).toBe('1997-01-01');
    expect(isyatirimSource.earliest?.('2026-12-23', 'THYAO')).toBe('2006-01-01');
  });

  it('BIST 100: the older days come from İş Yatırım (from 1997) when the first source starts later', async () => {
    asked.length = 0;
    const yahoo = ranged('yahoo', { 'XU100.IS': [c('2015-01-02', 853), c('2015-01-05', 860)] });
    const isy = ranged(
      'isyatirim',
      { '@XU100': [c('1997-01-02', 9.95), c('2014-12-31', 851.8), c('2015-01-02', 853.1)] },
      (_t) => '1997-01-01',
    );
    const r = new MarketRouter({ yahoo, isyatirim: isy }, fakeHttp([]));
    const h = await r.history(inst('INDEX:XU100'), '1970-01-01', '2015-01-05', { whole: true });
    expect(h.closes.map((d) => d.date)).toEqual([
      '1997-01-02',
      '2014-12-31',
      '2015-01-02',
      '2015-01-05',
    ]);
    expect(asked.find(([id]) => id === 'isyatirim')?.[1]).toBe('1997-01-01');
  });

  it('a lira index kept in old points before 27 July 2020 is written in the new ones', () => {
    const old = [c('2020-07-23', 119031), c('2020-07-24', 119202), c('2020-07-27', 1195.67)];
    expect(redenominated(old).map((d) => d.close)).toEqual([1190.31, 1192.02, 1195.67]);
    // Already in the new points: untouched.
    const ok = [c('2020-07-24', 1192.02), c('2020-07-27', 1195.67)];
    expect(redenominated(ok)).toBe(ok);
    // Through the router, from a source that kept the old points.
    const yahoo = ranged('yahoo', { 'XU030.IS': old });
    const r = new MarketRouter({ yahoo }, fakeHttp([]));
    return r
      .history(inst('INDEX:XU030'), '2020-07-01', '2020-07-31')
      .then((h) => expect(h.closes[0].close).toBeCloseTo(1190.31, 6));
  });
});

describe('router: joining two sources', () => {
  const first = { date: '2017-08-17', close: 100 };
  it('needs a close within 8% on the day or up to a week before', () => {
    expect(joins([{ date: '2017-08-17', close: 107 }], first)).toBe(true);
    expect(joins([{ date: '2017-08-16', close: 92.5 }], first)).toBe(true);
    expect(joins([{ date: '2017-08-17', close: 109 }], first)).toBe(false);
    expect(joins([{ date: '2017-08-01', close: 100 }], first)).toBe(false);
    expect(joins([], first)).toBe(false);
  });
});
