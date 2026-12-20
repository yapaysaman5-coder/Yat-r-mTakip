import { describe, expect, it } from '@jest/globals';

import type { MarketRouter } from '../market/router';
import type { Bar } from '../market/types';
import { ASSET_BAR_DAYS, clearAssetBars, loadAssetBars } from '../service/assetBars';

const NOW = Date.parse('2026-12-18T12:00:00Z'); // a Friday
const H = 3_600_000;

function fakeRouter(bars: Bar[]) {
  const calls: { id: string; span: string; from: number }[] = [];
  const router = {
    async bars(inst: { id: string }, span: string, from: number) {
      calls.push({ id: inst.id, span, from });
      return { bars, source: 'binance' };
    },
  } as unknown as MarketRouter;
  return { router, calls };
}

describe('an asset’s hourly bars', () => {
  it('asks the sources for the last 30 days of hourly bars, once in five minutes', async () => {
    clearAssetBars();
    const old = { t: NOW - 40 * 86_400_000, open: 1, high: 1, low: 1, close: 1 };
    const fresh = { t: NOW - 2 * H, open: 2, high: 3, low: 1, close: 2.5 };
    const { router, calls } = fakeRouter([old, fresh]);
    const opts = { router, market: 'CRYPTO', now: NOW, closes: new Map(), price: null };
    const a = await loadAssetBars('CRYPTO:BTC', opts);
    expect(calls).toEqual([
      { id: 'CRYPTO:BTC', span: 'week', from: NOW - ASSET_BAR_DAYS * 86_400_000 },
    ]);
    expect(a.bars).toEqual([fresh]);
    expect(a.illustrative).toBe(false);
    await loadAssetBars('CRYPTO:BTC', { ...opts, now: NOW + 60_000 });
    expect(calls).toHaveLength(1);
    await loadAssetBars('CRYPTO:BTC', { ...opts, now: NOW + 6 * 60_000 });
    expect(calls).toHaveLength(2);
  });

  it('funds have none; the example portfolio gets illustrative bars ending at the price', async () => {
    const { router, calls } = fakeRouter([]);
    const base = { router, now: NOW, closes: new Map([['2026-12-17', 300]]), price: 312 };
    expect((await loadAssetBars('FUND:AFT', { ...base, market: 'FUND' })).bars).toEqual([]);
    const ex = await loadAssetBars('BIST:THYAO', { ...base, market: 'BIST', illustrative: true });
    expect(calls).toHaveLength(0);
    expect(ex.illustrative).toBe(true);
    expect(ex.bars.length).toBeGreaterThan(20 * 8); // ~21 trading days of 8 hourly bars
    expect(ex.bars.every((b, i) => i === 0 || b.t - ex.bars[i - 1].t >= H)).toBe(true);
    expect(ex.bars.at(-1)!.close).toBeCloseTo(312, 6);
  });
});
