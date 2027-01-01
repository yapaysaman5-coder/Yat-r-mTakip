/**
 * The visible window of a chart and the gestures that move it: index ↔ pixel mapping,
 * zooming about a finger, panning and keeping the window inside the data.
 */
import type { Rect, Viewport } from './types';

/** Pixel x of point `i`. */
export function xOf(i: number, vp: Viewport, plot: Rect): number {
  'worklet';
  const span = vp.to - vp.from;
  return plot.x + ((i - vp.from) / (span || 1)) * plot.width;
}

/** Fractional point index under pixel x. */
export function indexAt(x: number, vp: Viewport, plot: Rect): number {
  'worklet';
  return vp.from + ((x - plot.x) / (plot.width || 1)) * (vp.to - vp.from);
}

/** Nearest existing point to pixel x (crosshair snapping). */
export function nearestIndex(x: number, vp: Viewport, plot: Rect, count: number): number {
  'worklet';
  if (count <= 0) return -1;
  return Math.max(0, Math.min(count - 1, Math.round(indexAt(x, vp, plot))));
}

/** Width of one point in pixels (bar spacing). */
export function barSpacing(vp: Viewport, plot: Rect): number {
  'worklet';
  return plot.width / Math.max(1e-9, vp.to - vp.from);
}

export interface ViewportLimits {
  count: number;
  /** Fewest points a window may show (zoomed in fully). */
  minSpan: number;
  /** Empty room allowed after the last point, in points (TradingView's right offset). */
  rightRoom: number;
  /** Room before the first point and after the last one when the whole series is shown. */
  edge: number;
}

/** The whole series in view (with half a bar at each edge for candles). */
export function fitAll(limits: ViewportLimits): Viewport {
  'worklet';
  const { count, edge } = limits;
  if (count <= 1) return { from: -1, to: 1 };
  return { from: 0 - edge, to: count - 1 + edge };
}

/** Keeps a window inside the data: not narrower than `minSpan`, not wider than everything. */
export function clampViewport(vp: Viewport, limits: ViewportLimits): Viewport {
  'worklet';
  const { count, minSpan, rightRoom, edge } = limits;
  const full = fitAll(limits);
  const maxSpan = full.to - full.from;
  let span = Math.min(maxSpan, Math.max(Math.min(minSpan, maxSpan), vp.to - vp.from));
  let from = vp.from;
  let to = from + span;
  const lo = 0 - edge;
  const hi = count - 1 + Math.max(edge, rightRoom);
  if (to > hi) {
    to = hi;
    from = to - span;
  }
  if (from < lo) {
    from = lo;
    to = Math.min(hi, from + span);
    span = to - from;
  }
  return { from, to };
}

/** Zoom by `factor` (> 1 zooms in) keeping the point under pixel `focusX` in place. */
export function zoomAt(
  vp: Viewport,
  focusX: number,
  factor: number,
  plot: Rect,
  limits: ViewportLimits,
): Viewport {
  'worklet';
  const focus = indexAt(focusX, vp, plot);
  const f = Math.max(0.05, Math.min(20, factor));
  const from = focus - (focus - vp.from) / f;
  const to = focus + (vp.to - focus) / f;
  // Keep the focus where it was when the span hits a limit.
  const clamped = clampViewport({ from, to }, limits);
  return clamped;
}

/**
 * The zoom factor of a sideways drag on the time axis: to the right fits more candles in, to
 * the left spreads them apart (chosen by the person using the app, 1 January 2027).
 */
export function axisDragFactor(dx: number): number {
  'worklet';
  return Math.exp(-dx / 160);
}

/** Move the window by `dx` pixels (a finger moving right shows earlier points). */
export function panBy(vp: Viewport, dx: number, plot: Rect, limits: ViewportLimits): Viewport {
  'worklet';
  const shift = (dx / (plot.width || 1)) * (vp.to - vp.from);
  return clampViewport({ from: vp.from - shift, to: vp.to - shift }, limits);
}

/** The last `span` points (a "1A" window on a longer series), with room on the right. */
export function lastPoints(span: number, limits: ViewportLimits): Viewport {
  'worklet';
  const to = limits.count - 1 + limits.edge;
  return clampViewport({ from: to - span, to }, limits);
}

/**
 * The window after the same series' data changed. At the end it follows the end; elsewhere it
 * keeps its left edge on the same moment, even when older points arrived in front (the hourly
 * history loading) or the oldest ones dropped off.
 */
export function keepViewport(
  vp: Viewport,
  beforeTimes: readonly number[],
  afterTimes: readonly number[],
  before: ViewportLimits,
  after: ViewportLimits,
): Viewport {
  'worklet';
  let shift = 0;
  if (vp.to >= before.count - 1) shift = after.count - before.count;
  else if (beforeTimes.length > 0 && afterTimes.length > 0) {
    const i = Math.max(0, Math.min(beforeTimes.length - 1, Math.round(vp.from)));
    const t = beforeTimes[i];
    // The last of the new points at or before that moment.
    let lo = 0;
    let hi = afterTimes.length - 1;
    let k = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (afterTimes[mid] <= t) {
        k = mid;
        lo = mid + 1;
      } else hi = mid - 1;
    }
    shift = k - i;
  }
  return clampViewport({ from: vp.from + shift, to: vp.to + shift }, after);
}

/** Indices of the points touched by a window (one beyond each edge, clamped). */
export function visibleIndices(vp: Viewport, count: number): [number, number] {
  'worklet';
  const a = Math.max(0, Math.floor(vp.from) - 1);
  const b = Math.min(count - 1, Math.ceil(vp.to) + 1);
  return [a, b];
}
