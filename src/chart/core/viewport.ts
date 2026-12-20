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

/** Indices of the points touched by a window (one beyond each edge, clamped). */
export function visibleIndices(vp: Viewport, count: number): [number, number] {
  'worklet';
  const a = Math.max(0, Math.floor(vp.from) - 1);
  const b = Math.min(count - 1, Math.ceil(vp.to) + 1);
  return [a, b];
}
