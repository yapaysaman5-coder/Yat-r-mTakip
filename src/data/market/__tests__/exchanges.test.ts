import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { migrate } from '../../db/migrations';
import { openNodeDriver } from '../../db/nodeDriver';
import { refreshCryptoVenues } from '../../service/cryptoVenues';
import {
  clearPinnedSources,
  coingeckoIdWithoutBinance,
  instrumentFor,
  pinSources,
  providerSymbolOf,
} from '../instruments';
import {
  candleRange,
  exchangeSource,
  istanbulDays,
  type Candle,
  type ExchangeApi,
  type Interval,
} from '../providers/exchange';
import { coingecko } from '../providers/coingecko';
import { gate, parseGateCandles, parseGateTicker } from '../providers/gate';
import { kucoin, parseKucoinCandles, parseKucoinStats } from '../providers/kucoin';
import { mexc, parseMexcKlines, parseMexcTicker } from '../providers/mexc';
import { MarketRouter } from '../router';
import { trDay } from '../time';
import { MarketError, type MarketSource } from '../types';
import {
  clearVenues,
  discoverVenues,
  parseTickers,
  setVenues,
  venuesFor,
  VENUES_KEY,
} from '../venues';
import { fakeHttp, fixture } from './fakeHttp';

const H = 3_600_000;
const DAY = 86_400_000;

/**
 * Recorded on 21 Dec 2026 from the real exchanges: LOFI/USDT hourly candles for the three days
 * to 21 Dec 00:00 UTC, KuCoin's daily candles for the 30 days before, the 24-hour tickers, and
 * CoinGecko's list of the exchanges that trade LOFI.
 */
describe('KuCoin, Gate and MEXC (recorded responses)', () => {
  it('reads KuCoin candles: newest first in the answer, open-close-high-low order', () => {
    const rows = (JSON.parse(fixture('kucoin-candles-1h-LOFI.json')) as { data: string[][] }).data;
    const c = parseKucoinCandles(fixture('kucoin-candles-1h-LOFI.json'));
    expect(c).toHaveLength(rows.length);
    expect(c[0]).toEqual({
      t: 1797552000000,
      open: 0.00439,
      close: 0.00448,
      high: 0.00449,
      low: 0.00439,
      volume: 146305.4,
    });
    expect(c.every((b, k) => k === 0 || b.t - c[k - 1].t === H)).toBe(true);
    expect(
      c.every((b) => b.high >= Math.max(b.open, b.close) && b.low <= Math.min(b.open, b.close)),
    ).toBe(true);
  });

  it('reads Gate candles: volume first, open last', () => {
    const c = parseGateCandles(fixture('gate-candles-1h-LOFI.json'));
    expect(c[0]).toEqual({
      t: 1797552000000,
      close: 0.004461,
      high: 0.004462,
      low: 0.004461,
      open: 0.004462,
      volume: 14632,
    });
    expect(c.every((b, k) => k === 0 || b.t > c[k - 1].t)).toBe(true);
  });

  it('reads MEXC candles in Binance’s order', () => {
    const c = parseMexcKlines(fixture('mexc-klines-1h-LOFI.json'));
    expect(c[0]).toMatchObject({ t: 1797552000000, open: 0.004564, close: 0.004564, volume: 0 });
    expect(c.length).toBe(72);
  });

  it('reads the 24-hour tickers: the previous close is the price a day ago', () => {
    const k = parseKucoinStats(fixture('kucoin-stats-LOFI.json'))!;
    expect(k.price).toBe(0.00463);
    expect(k.prevClose).toBeCloseTo(0.00463 / (1 - 0.0453), 10);
    expect(k.time).toBe(1797889795385);
    const g = parseGateTicker(fixture('gate-ticker-LOFI.json'), 5)!;
    expect(g).toEqual({
      price: 0.004604,
      prevClose: 0.004604 / (1 - 0.0327),
      time: 5,
      delayMinutes: 0,
    });
    const m = parseMexcTicker(fixture('mexc-ticker-LOFI.json'))!;
    expect(m.price).toBe(0.004759);
    expect(m.prevClose).toBeCloseTo(0.00493, 10); // the answer's own open price
  });

  it('treats an unknown pair as not listed, not as a failing exchange', async () => {
    expect(() => parseKucoinCandles(fixture('kucoin-error-symbol.json'))).toThrow(
      expect.objectContaining({ kind: 'not_found' }),
    );
    const bad = fakeHttp([[/./, new MarketError('http', 'api.gateio.ws 400', 400)]]);
    await expect(gate.bars!('NOPE_USDT', 'week', Date.now() - DAY, bad)).rejects.toMatchObject({
      kind: 'not_found',
    });
    await expect(mexc.bars!('NOPEUSDT', 'week', Date.now() - DAY, bad)).rejects.toMatchObject({
      kind: 'not_found',
    });
  });

  it('gathers hourly candles into Istanbul days', () => {
    const hourly = parseKucoinCandles(fixture('kucoin-candles-1h-LOFI.json'));
    const days = istanbulDays(hourly);
    // 18 Dec 00:00 UTC is 03:00 in Istanbul: three partial days around two whole ones.
    expect(days.map((d) => d.date)).toEqual([
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
    ]);
    const d19 = hourly.filter((b) => trDay(b.t) === '2026-12-19');
    expect(d19).toHaveLength(24);
    expect(days[1]).toEqual({
      date: '2026-12-19',
      open: d19[0].open,
      high: Math.max(...d19.map((b) => b.high)),
      low: Math.min(...d19.map((b) => b.low)),
      close: d19[23].close,
    });
  });
});

/** A fake exchange over fixed candles per length, recording the windows asked for. */
function fakeApi(
  candles: Candle[] | Partial<Record<Interval, Candle[]>>,
  maxCandles = 3,
): ExchangeApi & { asked: [number, number][] } {
  const asked: [number, number][] = [];
  return {
    id: 'kucoin',
    maxCandles,
    asked,
    async candles(_ref, interval, start, end) {
      asked.push([start, end]);
      const list = Array.isArray(candles) ? candles : (candles[interval] ?? []);
      return list.filter((c) => c.t >= start && c.t <= end);
    },
    async ticker() {
      return null;
    },
  };
}

const candle = (t: number, close: number, volume = 1): Candle => ({
  t,
  open: close,
  high: close * 1.01,
  low: close * 0.99,
  close,
  volume,
});

describe('exchange candles', () => {
  it('pages a long range by the exchange’s limit, without gaps or repeats', async () => {
    const list = Array.from({ length: 8 }, (_, k) => candle(k * H, 1 + k));
    const api = fakeApi(list);
    const got = await candleRange(api, 'X', '1h', 0, 7 * H + 5, fakeHttp([]));
    // Each request reaches to just before the next candle (KuCoin and MEXC stop before the end).
    expect(api.asked).toEqual([
      [0, 3 * H - 1],
      [3 * H, 6 * H - 1],
      [6 * H, 8 * H - 1],
    ]);
    expect(got.map((c) => c.close)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('gives nothing for a range with not one trade (a frozen pair)', async () => {
    const api = fakeApi([candle(0, 1, 0), candle(H, 1, 0)]);
    expect(await candleRange(api, 'X', '1h', 0, H, fakeHttp([]))).toEqual([]);
  });

  describe('history', () => {
    const now = Date.parse('2026-12-21T09:30:00Z'); // 12:30 in Istanbul
    beforeEach(() => {
      jest.spyOn(Date, 'now').mockReturnValue(now);
    });
    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('builds the last 40 days from hourly candles, older days from daily ones', async () => {
      const start = Date.parse('2026-10-01T00:00:00Z');
      const daily = Array.from({ length: 90 }, (_, k) => candle(start + k * DAY, 100 + k));
      const hourly = Array.from({ length: 51 * 24 }, (_, k) =>
        candle(Date.parse('2026-11-01T00:00:00Z') + k * H, 1 + k / 1000),
      ).filter((c) => c.t <= now);
      const api = fakeApi({ '1d': daily, '1h': hourly }, 1000);
      const h = await exchangeSource(api).history('X', '2026-10-05', '2026-12-21', fakeHttp([]));
      const dates = h.closes.map((c) => c.date);
      expect(dates[0]).toBe('2026-10-05');
      expect(dates.at(-1)).toBe('2026-12-21');
      expect(new Set(dates).size).toBe(dates.length);
      // Daily candles up to 11 Nov, Istanbul days from hourly candles from 12 Nov on.
      expect(h.closes.find((c) => c.date === '2026-11-11')!.close).toBe(100 + 41);
      const d12 = h.closes.find((c) => c.date === '2026-11-12')!;
      const lastHour = Date.parse('2026-11-12T20:00:00Z'); // 23:00 in Istanbul
      expect(d12.close).toBeCloseTo(
        1 + (lastHour - Date.parse('2026-11-01T00:00:00Z')) / H / 1000,
        9,
      );
      expect(h.closes.at(-1)!.close).toBeCloseTo(
        1 + (now - 30 * 60_000 - Date.parse('2026-11-01T00:00:00Z')) / H / 1000,
        9,
      );
    });
  });
});

describe('finding a coin’s exchanges', () => {
  const now = Date.parse('2026-12-21T21:50:00Z');
  afterEach(() => {
    clearVenues();
    clearPinnedSources();
  });

  it('keeps the live USDT pairs, busiest first, written as each exchange writes them', () => {
    expect(parseTickers(fixture('coingecko-tickers-lofi.json'), now)).toEqual([
      { source: 'kucoin', ref: 'LOFI-USDT', volumeUsd: 28147 },
      { source: 'gate', ref: 'LOFI_USDT', volumeUsd: 3939.52 },
      { source: 'mexc', ref: 'LOFIUSDT', volumeUsd: 3114.48 },
    ]);
    // Half a day later MEXC's last trade (18:58) is too old; Gate's (21:39) is not yet.
    expect(
      parseTickers(fixture('coingecko-tickers-lofi.json'), now + 10 * H).map((v) => v.source),
    ).toEqual(['kucoin', 'gate']);
  });

  it('looks a coin up once a week, saves it, and reports a new first exchange', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    };
    const http = fakeHttp([[/coins\/lofi-2\/tickers/, fixture('coingecko-tickers-lofi.json')]]);
    expect(await discoverVenues(['lofi-2', 'lofi-2'], http, storage, now)).toEqual(['lofi-2']);
    expect(http.calls).toHaveLength(1);
    expect(venuesFor('lofi-2').map((v) => v.source)).toEqual(['kucoin', 'gate', 'mexc']);
    expect(JSON.parse(store.get(VENUES_KEY)!)['lofi-2'].venues).toHaveLength(3);

    // A fresh start a day later reads the saved copy and asks nothing.
    clearVenues();
    expect(await discoverVenues(['lofi-2'], http, storage, now + DAY)).toEqual([]);
    expect(http.calls).toHaveLength(1);
    expect(venuesFor('lofi-2')).toHaveLength(3);

    // After a week it asks again; this answer's trades are by then a week old, so the coin
    // has no live exchange left and goes back to CoinGecko alone.
    expect(await discoverVenues(['lofi-2'], http, storage, now + 8 * DAY)).toEqual([]);
    expect(http.calls).toHaveLength(2);
    expect(venuesFor('lofi-2')).toEqual([]);
  });

  it('keeps what it knew when the lookup fails, and tries again within hours', async () => {
    setVenues('lofi-2', [{ source: 'gate', ref: 'LOFI_USDT', volumeUsd: 1 }], now - 8 * DAY);
    const down = fakeHttp([[/./, new MarketError('http', 'api.coingecko.com 429', 429)]]);
    expect(await discoverVenues(['lofi-2'], down, null, now)).toEqual([]);
    expect(venuesFor('lofi-2')).toHaveLength(1);
    await discoverVenues(['lofi-2'], down, null, now + H);
    expect(down.calls).toHaveLength(1);
    await discoverVenues(['lofi-2'], down, null, now + 7 * H);
    expect(down.calls).toHaveLength(2);
  });

  it('puts the exchanges before CoinGecko for coins Binance does not list', () => {
    pinSources([{ id: 'CRYPTO:LOFI', name: 'LOFI', providerSymbol: 'coingecko:lofi-2' }]);
    expect(coingeckoIdWithoutBinance('CRYPTO:LOFI')).toBe('lofi-2');
    expect(instrumentFor('CRYPTO:LOFI')!.sources).toEqual([{ source: 'coingecko', ref: 'lofi-2' }]);
    setVenues('lofi-2', parseTickers(fixture('coingecko-tickers-lofi.json'), now));
    const inst = instrumentFor('CRYPTO:LOFI')!;
    expect(inst.sources.map((s) => `${s.source}:${s.ref}`)).toEqual([
      'kucoin:LOFI-USDT',
      'gate:LOFI_USDT',
      'mexc:LOFIUSDT',
      'coingecko:lofi-2',
    ]);
    expect(providerSymbolOf(inst)).toBe('coingecko:lofi-2');

    // A catalog coin without a Binance pair, too; a Binance coin keeps Binance alone in front.
    expect(coingeckoIdWithoutBinance('CRYPTO:LEO')).toBe('leo-token');
    setVenues('leo-token', [{ source: 'gate', ref: 'LEO_USDT', volumeUsd: 9 }]);
    expect(instrumentFor('CRYPTO:LEO')!.sources.map((s) => s.source)).toEqual([
      'gate',
      'coingecko',
    ]);
    expect(providerSymbolOf(instrumentFor('CRYPTO:LEO')!)).toBe('leo-token');
    expect(coingeckoIdWithoutBinance('CRYPTO:BTC')).toBeNull();
    expect(instrumentFor('CRYPTO:BTC')!.sources[0].source).toBe('binance');
  });

  it('downloads a coin’s history again when its first exchange is found', async () => {
    const db = openNodeDriver();
    await migrate(db);
    pinSources([{ id: 'CRYPTO:LOFI', providerSymbol: 'coingecko:lofi-2' }]);
    for (const id of ['CRYPTO:LOFI', 'CRYPTO:BTC']) {
      await db.run(
        `INSERT INTO price_sync (asset_id, first_date, last_date, source, synced_at) VALUES ('${id}', '2026-01-01', '2026-12-20', 'coingecko', 1)`,
      );
    }
    const http = fakeHttp([[/coins\/lofi-2\/tickers/, fixture('coingecko-tickers-lofi.json')]]);
    expect(await refreshCryptoVenues(db, ['CRYPTO:LOFI', 'CRYPTO:BTC'], http, null, now)).toBe(
      true,
    );
    expect(http.calls).toHaveLength(1); // BTC is on Binance: nothing to look up
    expect(await db.all('SELECT asset_id, first_date FROM price_sync ORDER BY asset_id')).toEqual([
      { asset_id: 'CRYPTO:BTC', first_date: '2026-01-01' },
      { asset_id: 'CRYPTO:LOFI', first_date: null },
    ]);
    expect(await refreshCryptoVenues(db, ['CRYPTO:LOFI'], http, null, now + H)).toBe(false);
  });
});

describe('router with exchanges', () => {
  afterEach(() => {
    clearVenues();
    clearPinnedSources();
  });

  it('fills the days before a coin was listed on the exchange from CoinGecko', async () => {
    pinSources([{ id: 'CRYPTO:LOFI', providerSymbol: 'coingecko:lofi-2' }]);
    setVenues('lofi-2', [{ source: 'kucoin', ref: 'LOFI-USDT', volumeUsd: 1 }]);
    const asked: string[] = [];
    const source = (id: 'kucoin' | 'coingecko', first: string): MarketSource => ({
      id,
      quotes: async () => new Map(),
      history: async (_ref, from, to) => {
        asked.push(`${id} ${from}..${to}`);
        const closes = [];
        for (
          let d = from < first ? first : from;
          d <= to;
          d = trDay(Date.parse(`${d}T12:00:00Z`) + DAY)
        ) {
          closes.push({ date: d, close: id === 'kucoin' ? 2 : 1 });
        }
        return { closes, splits: [], dividends: [] };
      },
    });
    const router = new MarketRouter(
      { kucoin: source('kucoin', '2026-12-10'), coingecko: source('coingecko', '2026-01-01') },
      fakeHttp([]),
    );
    const h = await router.history(instrumentFor('CRYPTO:LOFI')!, '2026-12-05', '2026-12-12');
    expect(h.source).toBe('kucoin');
    expect(asked).toEqual(['kucoin 2026-12-05..2026-12-12', 'coingecko 2026-12-05..2026-12-09']);
    expect(h.closes.map((c) => `${c.date.slice(8)}:${c.close}`)).toEqual([
      '05:1',
      '06:1',
      '07:1',
      '08:1',
      '09:1',
      '10:2',
      '11:2',
      '12:2',
    ]);
  });

  it('asks the next source when a pair only repeats a frozen price', async () => {
    pinSources([{ id: 'CRYPTO:LOFI', providerSymbol: 'coingecko:lofi-2' }]);
    setVenues('lofi-2', [{ source: 'mexc', ref: 'LOFIUSDT', volumeUsd: 1 }]);
    const frozen = JSON.stringify(
      Array.from({ length: 5 }, (_, k) => [
        Date.now() - (5 - k) * H,
        '1',
        '1',
        '1',
        '1',
        '0',
        0,
        '0',
      ]),
    );
    const http = fakeHttp([
      [/api\.mexc\.com/, frozen],
      [
        /coingecko/,
        JSON.stringify({
          prices: [
            [Date.now() - 2 * H, 1],
            [Date.now() - H, 2],
            [Date.now(), 3],
          ],
        }),
      ],
    ]);
    const router = new MarketRouter({ mexc, kucoin, coingecko }, http);
    const r = await router.bars(instrumentFor('CRYPTO:LOFI')!, 'week', Date.now() - 6 * H);
    expect(r.source).toBe('coingecko');
  });
});
