/**
 * What the full-screen chart's header reads (docs/02-HESAPLAMA-MOTORU.md §18.9): the visible
 * window, the point under the crosshair or the ruler's two points, turned into ranges of the
 * underlying daily (or intraday) points. Candles map back to their days.
 */
import type { Viewport } from '../core/types';
import type { FullChart } from './full';

/** The model points fully inside the window. */
export function visibleRange(vp: Viewport, count: number): [number, number] {
  if (count === 0) return [0, -1];
  const a = Math.min(count - 1, Math.max(0, Math.ceil(vp.from - 1e-9)));
  const b = Math.max(a, Math.min(count - 1, Math.floor(vp.to + 1e-9)));
  return [a, b];
}

/**
 * Model points a..b as points of the source series. A candle stands for its close (its last
 * day), the point the crosshair and the ruler sit on and where the % axis puts its 0, so the
 * header and the axis always read the same change.
 */
export function sourceRange(full: FullChart, a: number, b: number): [number, number] {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  const c = full.candles;
  if (!c) return [lo, hi];
  return [c.last[lo], c.last[hi]];
}

/** The source point a model point stands for (a candle: its last day). */
export function sourceIndex(full: FullChart, k: number): number {
  return full.candles ? full.candles.last[k] : k;
}

/**
 * A price series between two points: change, highest and lowest. With the days' highs and
 * lows (candles) the extremes are read from them, as the wicks show.
 */
export function priceSpan(
  close: readonly number[],
  from: number,
  to: number,
  wicks?: { high: readonly number[]; low: readonly number[] },
  /** Where high and low start: a candle's first day, before the close the change starts at. */
  rangeFrom = from,
): { amount: number; ratio: number | null; high: number; low: number } | null {
  if (from < 0 || to >= close.length || to < from) return null;
  let high = -Infinity;
  let low = Infinity;
  for (let i = rangeFrom; i <= to; i++) {
    high = Math.max(high, wicks?.high[i] ?? close[i]);
    low = Math.min(low, wicks?.low[i] ?? close[i]);
  }
  const a = close[from];
  const b = close[to];
  return { amount: b - a, ratio: a > 0 ? b / a - 1 : null, high, low };
}
