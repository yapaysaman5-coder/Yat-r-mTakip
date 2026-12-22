/**
 * Shapes of the series for the visible window. Paths are written into a `PathSink` (a Skia
 * path builder when drawing, a recorder in tests), so no intermediate arrays are made while a
 * finger moves.
 *
 * Lines with more points than pixels are reduced per pixel column to its first, lowest,
 * highest and last point (M4): what is drawn is identical to drawing every point, so peaks
 * and dips are never smoothed away.
 */
import { formatTick, formatValue, logTicks, niceStep, niceTicks, valueToY } from './scale';
import type { Pane, Rect, Series, Viewport } from './types';
import { barSpacing, visibleIndices, xOf } from './viewport';

export interface PathSink {
  moveTo(x: number, y: number): unknown;
  lineTo(x: number, y: number): unknown;
  close(): unknown;
  addRect(rect: { x: number; y: number; width: number; height: number }): unknown;
  addCircle?(x: number, y: number, r: number): unknown;
}

/**
 * Vertical mapping of one pane. In percent mode (and on a `relative` pane) values stay raw;
 * only the labels change.
 */
export interface PaneScale {
  min: number;
  max: number;
  top: number;
  height: number;
  log: boolean;
  /** Percent mode / relative pane: the value that reads as 0 % (first visible point); 0 otherwise. */
  pctBase: number;
}

export function yOf(v: number, s: PaneScale): number {
  'worklet';
  return valueToY(v, s.min, s.max, s.top, s.height, s.log);
}

const isNum = (v: number) => {
  'worklet';
  return v === v && v !== Infinity && v !== -Infinity;
};

function extendRange(values: readonly number[], a: number, b: number, r: number[], k = 1) {
  'worklet';
  for (let i = a; i <= b; i++) {
    const v = values[i] * k;
    if (isNum(v)) {
      if (v < r[0]) r[0] = v;
      if (v > r[1]) r[1] = v;
    }
  }
}

/** The values a series is read by (crosshair, extremes, last value, range start). */
export function seriesValues(s: Series): readonly number[] {
  'worklet';
  return s.kind === 'candles' ? s.close : s.kind === 'cloud' ? s.a : s.values;
}

function seriesRange(s: Series, a: number, b: number, r: number[], k = 1) {
  'worklet';
  if (s.kind === 'cloud') {
    extendRange(s.a, a, b, r);
    extendRange(s.b, a, b, r);
  } else if (s.kind === 'candles') {
    extendRange(s.low, a, b, r);
    extendRange(s.high, a, b, r);
  } else if (s.kind === 'histogram') {
    extendRange(s.values, a, b, r);
    if (r[0] > 0) r[0] = 0;
    if (r[1] < 0) r[1] = 0;
  } else {
    extendRange(s.values, a, b, r, k);
  }
}

/** Labels written as the change from the first visible point. */
export function isRelative(pane: Pane): boolean {
  'worklet';
  return pane.scale === 'percent' || pane.relative === true;
}

function firstVisibleOf(values: readonly number[], vp: Viewport, count: number): number {
  'worklet';
  const start = Math.max(0, Math.ceil(vp.from - 1e-9));
  for (let i = start; i < count; i++) if (isNum(values[i])) return values[i];
  return NaN;
}

/** First finite value of the pane's first series inside the window (percent mode's 0 %). */
export function firstVisible(pane: Pane, vp: Viewport, count: number): number {
  'worklet';
  const s = pane.series[0];
  if (!s) return 0;
  const v = firstVisibleOf(seriesValues(s), vp, count);
  return isNum(v) ? v : 0;
}

/**
 * A comparison line's factor: it starts where the pane's first series is at the window's left
 * edge (NaN when either has no visible value). 1 for any other series.
 */
export function compareFactor(pane: Pane, series: Series, vp: Viewport, count: number): number {
  'worklet';
  if (series.kind !== 'line' || !series.compare) return 1;
  const main = firstVisible(pane, vp, count);
  const own = firstVisibleOf(series.values, vp, count);
  return isNum(own) && own !== 0 && main !== 0 ? main / own : NaN;
}

/** A value as the pane writes it: its own format, or the change from the window's start. */
export function labelOf(v: number, pane: Pane, s: PaneScale): string {
  'worklet';
  if (isRelative(pane) && s.pctBase > 0) return formatValue(v / s.pctBase - 1, { kind: 'percent' });
  return formatValue(v, pane.format);
}

/**
 * Value range of a pane over the visible window, padded so the highest and lowest points
 * keep `padTop` / `padBottom` pixels of room (for their labels).
 *
 * `zoom` stretches or squeezes that range about its middle (the value axis dragged): 0.5 shows
 * half the range (the moves look twice as tall), 2 twice the range. The range still follows the
 * window as it moves; 1 is the automatic scale. `shift` then moves the range up or down by
 * that share of itself (the chart dragged vertically in free mode): 0.25 shows a quarter of a
 * screen higher values, so the line moves down.
 */
export function paneScale(
  pane: Pane,
  vp: Viewport,
  count: number,
  top: number,
  height: number,
  padTop: number,
  padBottom: number,
  zoom = 1,
  shift = 0,
): PaneScale {
  'worklet';
  const [a, b] = visibleIndices(vp, count);
  const r = [Infinity, -Infinity];
  for (const s of pane.series) {
    const k = compareFactor(pane, s, vp, count);
    if (isNum(k)) seriesRange(s, a, b, r, k);
  }
  const dataSpan = r[1] - r[0];
  // Bases (net invested, zero): kept in view, unless (soft) they would squash the line.
  const extra = [Infinity, -Infinity];
  for (const s of pane.series) {
    if (s.kind !== 'baseline') continue;
    if (typeof s.base === 'number') {
      if (s.base < extra[0]) extra[0] = s.base;
      if (s.base > extra[1]) extra[1] = s.base;
    } else extendRange(s.base, a, b, extra);
  }
  if (isNum(extra[0])) {
    const lo = Math.min(r[0], extra[0]);
    const hi = Math.max(r[1], extra[1]);
    const squashes = pane.softBase && dataSpan > 0 && hi - lo > dataSpan * 3;
    if (!squashes || !isNum(dataSpan)) {
      r[0] = lo;
      r[1] = hi;
    }
  }
  for (const v of pane.include ?? []) {
    if (v < r[0]) r[0] = v;
    if (v > r[1]) r[1] = v;
  }
  // A horizontal line joins the range when it is near (previous close); a far target does not.
  const span = r[1] - r[0] > 0 ? r[1] - r[0] : Math.abs(r[1]) * 0.05;
  for (const l of pane.lines ?? []) {
    const lo = Math.min(r[0], l.value);
    const hi = Math.max(r[1], l.value);
    if (!isNum(span) || hi - lo <= span * 1.6) {
      r[0] = lo;
      r[1] = hi;
    }
  }
  let min = r[0];
  let max = r[1];
  if (!isNum(min) || !isNum(max)) {
    min = 0;
    max = 1;
  }
  const log = pane.scale === 'log' && min > 0;
  if (max - min < Math.abs(max) * 1e-9 || max === min) {
    const pad = Math.abs(max) * 0.01 || 1;
    min -= pad;
    max += pad;
  }
  const usable = Math.max(1, height - padTop - padBottom);
  if (log) {
    const la = Math.log(min);
    const lb = Math.log(max);
    const per = (lb - la) / usable;
    min = Math.exp(la - padBottom * per);
    max = Math.exp(lb + padTop * per);
  } else {
    const per = (max - min) / usable;
    min -= padBottom * per;
    max += padTop * per;
  }
  if (zoom !== 1 && zoom > 0 && isNum(zoom)) {
    if (log) {
      const la = Math.log(min);
      const lb = Math.log(max);
      const mid = (la + lb) / 2;
      const half = ((lb - la) / 2) * zoom;
      min = Math.exp(mid - half);
      max = Math.exp(mid + half);
    } else {
      const mid = (min + max) / 2;
      const half = ((max - min) / 2) * zoom;
      min = mid - half;
      max = mid + half;
    }
  }
  if (shift !== 0 && isNum(shift)) {
    if (log) {
      const la = Math.log(min);
      const d = (Math.log(max) - la) * shift;
      min = Math.exp(la + d);
      max = Math.exp(Math.log(max) + d);
    } else {
      const d = (max - min) * shift;
      min += d;
      max += d;
    }
  }
  const pctBase = isRelative(pane) ? firstVisible(pane, vp, count) : 0;
  return { min, max, top, height, log, pctBase };
}

export interface AxisTick {
  y: number;
  value: number;
  label: string;
}

/** Round values to write on the value axis, about one every `gap` pixels. */
export function valueTicks(pane: Pane, s: PaneScale, gap: number): AxisTick[] {
  'worklet';
  const count = Math.max(2, Math.floor(s.height / gap));
  const out: AxisTick[] = [];
  // Round changes from the window's start (on a log scale they are placed by the log map).
  if (isRelative(pane) && s.pctBase > 0) {
    const lo = s.min / s.pctBase - 1;
    const hi = s.max / s.pctBase - 1;
    const step = niceStep(hi - lo, count);
    for (const p of niceTicks(lo, hi, count)) {
      const v = (p + 1) * s.pctBase;
      out.push({ y: yOf(v, s), value: v, label: formatTick(p, step, { kind: 'percent' }) });
    }
    return out;
  }
  const ticks = s.log ? logTicks(s.min, s.max, count) : niceTicks(s.min, s.max, count);
  const step = ticks.length > 1 ? Math.abs(ticks[1] - ticks[0]) : niceStep(s.max - s.min, count);
  const ref = Math.max(Math.abs(s.min), Math.abs(s.max));
  for (const v of ticks) {
    // Log ticks are not evenly spaced: each one decides its own decimals.
    const st = s.log ? Math.max(v * 0.1, step * 1e-6) : step;
    out.push({ y: yOf(v, s), value: v, label: formatTick(v, st, pane.format, ref) });
  }
  return out;
}

// ── Paths ─────────────────────────────────────────────────────────────────────

/**
 * Traces a line through the visible points. NaN breaks it. Returns the x of the first and
 * last drawn points ([NaN, NaN] when nothing is visible).
 */
export function traceLine(
  sink: PathSink,
  values: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  step = false,
  /** Every value times this (a comparison line, see `compareFactor`). */
  k = 1,
): [number, number] {
  'worklet';
  const [a, b] = visibleIndices(vp, values.length);
  let started = false;
  let firstX = NaN;
  let lastX = NaN;
  let prevY = NaN;
  const dense = !step && b - a + 1 > plot.width * 1.5;
  // M4 state for the current pixel column.
  let col = -1;
  let iFirst = -1;
  let iMin = -1;
  let iMax = -1;
  let iLast = -1;
  let drawnX = NaN;
  const emit = (i: number) => {
    const x = xOf(i, vp, plot);
    const y = yOf(values[i] * k, s);
    if (!started) {
      sink.moveTo(x, y);
      started = true;
      if (!isNum(firstX)) firstX = x;
    } else sink.lineTo(x, y);
    lastX = x;
  };
  const flush = () => {
    if (iFirst < 0) return;
    const order = [iFirst, iMin, iMax, iLast].sort((p, q) => p - q);
    let last = -1;
    for (const i of order) {
      if (i !== last) emit(i);
      last = i;
    }
    iFirst = iMin = iMax = iLast = -1;
  };
  for (let i = a; i <= b; i++) {
    const v = values[i];
    if (!isNum(v)) {
      if (dense) flush();
      started = false;
      prevY = NaN;
      continue;
    }
    if (step) {
      const x = xOf(i, vp, plot);
      const y = yOf(v * k, s);
      if (!started) {
        sink.moveTo(x, y);
        started = true;
        if (!isNum(firstX)) firstX = x;
        drawnX = x;
      } else if (y !== prevY) {
        sink.lineTo(x, prevY);
        sink.lineTo(x, y);
        drawnX = x;
      }
      prevY = y;
      lastX = x;
      continue;
    }
    if (!dense) {
      emit(i);
      continue;
    }
    const c = Math.floor(xOf(i, vp, plot));
    if (c !== col) {
      flush();
      col = c;
    }
    if (iFirst < 0) {
      iFirst = iMin = iMax = i;
    } else {
      if (v < values[iMin]) iMin = i;
      if (v > values[iMax]) iMax = i;
    }
    iLast = i;
  }
  if (dense) flush();
  if (step && started && lastX > drawnX) {
    // Hold the last level up to the last point.
    sink.lineTo(lastX, prevY);
  }
  return [firstX, lastX];
}

/** Base levels of a baseline series as points (x, y) along the visible window. */
function basePoints(
  base: number | readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  count: number,
): number[] {
  'worklet';
  const [a, b] = visibleIndices(vp, count);
  if (typeof base === 'number') {
    const y = yOf(base, s);
    return [xOf(a, vp, plot), y, xOf(b, vp, plot), y];
  }
  const out: number[] = [];
  let prevY = NaN;
  for (let i = a; i <= b; i++) {
    const v = base[i];
    if (!isNum(v)) continue;
    const x = xOf(i, vp, plot);
    const y = yOf(v, s);
    if (out.length === 0) out.push(x, y);
    else if (y !== prevY) out.push(x, prevY, x, y);
    prevY = y;
  }
  if (out.length > 0) out.push(xOf(b, vp, plot), prevY);
  return out;
}

/**
 * The area between a line and its base (one closed shape). Drawn twice through `traceSide`
 * clips: the part above the base in the "up" colour, the part below in the "down" colour.
 */
export function traceBand(
  sink: PathSink,
  values: readonly number[],
  base: number | readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
): void {
  'worklet';
  const [x0, x1] = traceLine(sink, values, vp, plot, s);
  if (!isNum(x0)) return;
  const pts = basePoints(base, vp, plot, s, values.length);
  for (let k = pts.length - 2; k >= 0; k -= 2) {
    const x = Math.max(x0, Math.min(x1, pts[k]));
    sink.lineTo(x, pts[k + 1]);
  }
  sink.close();
}

/** The region above (or below) a base across the plot: a clip for colouring by side. */
export function traceSide(
  sink: PathSink,
  base: number | readonly number[],
  count: number,
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  side: 'above' | 'below',
): void {
  'worklet';
  const pts = basePoints(base, vp, plot, s, count);
  if (pts.length < 4) return;
  const edgeY = side === 'above' ? -1e5 : 1e5;
  const left = plot.x - 50;
  const right = plot.x + plot.width + 50;
  sink.moveTo(left, pts[1]);
  for (let k = 0; k < pts.length; k += 2) sink.lineTo(pts[k], pts[k + 1]);
  sink.lineTo(right, pts[pts.length - 1]);
  sink.lineTo(right, edgeY);
  sink.lineTo(left, edgeY);
  sink.close();
}

/** A line closed down to `bottomY` (area series). */
export function traceArea(
  sink: PathSink,
  values: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  bottomY: number,
): void {
  'worklet';
  const [x0, x1] = traceLine(sink, values, vp, plot, s);
  if (!isNum(x0)) return;
  sink.lineTo(x1, bottomY);
  sink.lineTo(x0, bottomY);
  sink.close();
}

/** Candle bodies and wicks, split by colour (close ≥ open: up). */
export function traceCandles(
  up: PathSink,
  down: PathSink,
  o: readonly number[],
  h: readonly number[],
  l: readonly number[],
  c: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  /** One device pixel in drawing units (1 / pixel ratio): the thinnest wick. */
  hairline = 1,
): void {
  'worklet';
  const [a, b] = visibleIndices(vp, c.length);
  const spacing = barSpacing(vp, plot);
  const px = hairline > 0 ? hairline : 1;
  // Widths snap to whole device pixels so neighbours look alike.
  const snap = (w: number) => Math.max(px, Math.round(w / px) * px);
  // A one-pixel wick (a touch thicker on wide candles), a body with a pixel gap on each side.
  const wick = spacing >= 9 ? snap(Math.min(1.2, spacing * 0.12)) : px;
  const body = snap(Math.min(14, spacing * 0.72));
  const bodies = body >= wick + 2 * px;
  for (let i = a; i <= b; i++) {
    if (!isNum(c[i]) || !isNum(h[i]) || !isNum(l[i])) continue;
    const open = isNum(o[i]) ? o[i] : c[i];
    const sink = c[i] >= open ? up : down;
    const x = xOf(i, vp, plot);
    const yh = yOf(h[i], s);
    const yl = yOf(l[i], s);
    if (!bodies) {
      // Too dense for a body to show: one bar from the low to the high, as wide as fits.
      const w = snap(Math.max(px, spacing * 0.6));
      sink.addRect({ x: x - w / 2, y: yh, width: w, height: Math.max(px, yl - yh) });
      continue;
    }
    sink.addRect({ x: x - wick / 2, y: yh, width: wick, height: Math.max(px, yl - yh) });
    const yo = yOf(open, s);
    const yc = yOf(c[i], s);
    sink.addRect({
      x: x - body / 2,
      y: Math.min(yo, yc),
      width: body,
      height: Math.max(px, Math.abs(yc - yo)),
    });
  }
}

/**
 * Bars from zero, split by sign. With `soft` sinks, a bar smaller than the one before it (same
 * sign) goes there instead: strong while the bars grow, pale while they fade.
 */
export function traceHistogram(
  up: PathSink,
  down: PathSink,
  values: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  upSoft?: PathSink,
  downSoft?: PathSink,
): void {
  'worklet';
  const [a, b] = visibleIndices(vp, values.length);
  const spacing = barSpacing(vp, plot);
  const w = Math.max(0.8, Math.min(12, spacing * 0.7));
  const y0 = yOf(0, s);
  for (let i = a; i <= b; i++) {
    const v = values[i];
    if (!isNum(v) || v === 0) continue;
    const x = xOf(i, vp, plot);
    const y = yOf(v, s);
    const prev = i > 0 ? values[i - 1] : NaN;
    // TradingView's rule: above zero a fall is pale; below zero a rise is pale.
    let sink = v > 0 ? up : down;
    if (v > 0 && upSoft && isNum(prev) && prev > v) sink = upSoft;
    if (v < 0 && downSoft && isNum(prev) && prev < v) sink = downSoft;
    sink.addRect({
      x: x - w / 2,
      y: Math.min(y, y0),
      width: w,
      height: Math.max(0.5, Math.abs(y0 - y)),
    });
  }
}

/**
 * Bars from zero coloured by class: bar i goes to `sinks[classes[i]]` (no sink: not drawn).
 * `barWidth` gives thin bars of that width; without it the bars are wide columns.
 */
export function traceClassHistogram(
  sinks: readonly PathSink[],
  values: readonly number[],
  classes: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  barWidth?: number,
): void {
  'worklet';
  const [a, b] = visibleIndices(vp, values.length);
  const spacing = barSpacing(vp, plot);
  const w =
    barWidth !== undefined
      ? Math.max(0.8, Math.min(spacing * 0.7, barWidth))
      : Math.max(0.8, Math.min(14, spacing * 0.8));
  const y0 = yOf(0, s);
  for (let i = a; i <= b; i++) {
    const v = values[i];
    const sink = sinks[classes[i]];
    if (!isNum(v) || v === 0 || !sink) continue;
    const x = xOf(i, vp, plot);
    const y = yOf(v, s);
    sink.addRect({
      x: x - w / 2,
      y: Math.min(y, y0),
      width: w,
      height: Math.max(0.5, Math.abs(y0 - y)),
    });
  }
}

/**
 * A line coloured point by point: the segment ending at point i goes to `sinks[0]` when
 * `tones[i]` is 1, `sinks[1]` when −1 and `sinks[2]` otherwise. Runs of one colour stay one
 * path, so joins are smooth.
 */
export function traceTonedLine(
  sinks: [PathSink, PathSink, PathSink],
  values: readonly number[],
  tones: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
): void {
  'worklet';
  const [a, b] = visibleIndices(vp, values.length);
  let lastSink = -1;
  let px = NaN;
  let py = NaN;
  for (let i = a; i <= b; i++) {
    const v = values[i];
    if (!isNum(v)) {
      lastSink = -1;
      px = NaN;
      continue;
    }
    const x = xOf(i, vp, plot);
    const y = yOf(v, s);
    if (isNum(px)) {
      const t = tones[i];
      const k = t === 1 ? 0 : t === -1 ? 1 : 2;
      if (k !== lastSink) sinks[k].moveTo(px, py);
      sinks[k].lineTo(x, y);
      lastSink = k;
    }
    px = x;
    py = y;
  }
}

/** Each visible point as a small dot (Parabolic SAR). */
/**
 * A "+" at each point with a value, `size` pixels across with arms `thick` wide; with tones,
 * point i goes to `sinks[0]` when `tones[i]` is 1, `sinks[1]` when −1, `sinks[2]` otherwise.
 */
export function traceCrosses(
  sinks: readonly PathSink[],
  values: readonly number[],
  tones: readonly number[] | undefined,
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  size: number,
  thick: number,
): void {
  'worklet';
  const [a, b] = visibleIndices(vp, values.length);
  const h = size / 2;
  for (let i = a; i <= b; i++) {
    const v = values[i];
    if (!isNum(v)) continue;
    const t = tones ? tones[i] : 1;
    const sink = sinks[t === 1 ? 0 : t === -1 ? 1 : 2] ?? sinks[0];
    const x = xOf(i, vp, plot);
    const y = yOf(v, s);
    sink.addRect({ x: x - h, y: y - thick / 2, width: size, height: thick });
    sink.addRect({ x: x - thick / 2, y: y - h, width: thick, height: size });
  }
}

export function traceDots(
  sink: PathSink,
  values: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
  r: number,
): void {
  'worklet';
  const [a, b] = visibleIndices(vp, values.length);
  for (let i = a; i <= b; i++) {
    const v = values[i];
    if (!isNum(v)) continue;
    const x = xOf(i, vp, plot);
    const y = yOf(v, s);
    if (sink.addCircle) sink.addCircle(x, y, r);
    else sink.addRect({ x: x - r, y: y - r, width: 2 * r, height: 2 * r });
  }
}

/**
 * The area between two series, one closed shape per stretch where the same one is on top;
 * a stretch ends exactly where the two cross (found on the drawn, straight segments).
 */
export function traceCloud(
  up: PathSink,
  down: PathSink,
  a: readonly number[],
  b: readonly number[],
  vp: Viewport,
  plot: Rect,
  s: PaneScale,
): void {
  'worklet';
  const [i0, i1] = visibleIndices(vp, Math.max(a.length, b.length));
  // The current stretch: points along a (forward) and b (to be walked back).
  let ax: number[] = [];
  let ay: number[] = [];
  let by: number[] = [];
  let side = 0;
  const flush = () => {
    if (ax.length >= 2 && side !== 0) {
      const sink = side > 0 ? up : down;
      sink.moveTo(ax[0], ay[0]);
      for (let k = 1; k < ax.length; k++) sink.lineTo(ax[k], ay[k]);
      for (let k = ax.length - 1; k >= 0; k--) sink.lineTo(ax[k], by[k]);
      sink.close();
    }
    ax = [];
    ay = [];
    by = [];
  };
  for (let i = i0; i <= i1; i++) {
    const va = a[i];
    const vb = b[i];
    if (!isNum(va) || !isNum(vb)) {
      flush();
      side = 0;
      continue;
    }
    const x = xOf(i, vp, plot);
    const ya = yOf(va, s);
    const yb = yOf(vb, s);
    const now = va > vb ? 1 : va < vb ? -1 : 0;
    if (ax.length > 0 && now !== 0 && side !== 0 && now !== side) {
      // Crossing between the last point and this one, on the drawn segments.
      const k = ax.length - 1;
      const e0 = ay[k] - by[k];
      const e1 = ya - yb;
      const t = e0 / (e0 - e1);
      const xm = ax[k] + (x - ax[k]) * t;
      const ym = ay[k] + (ya - ay[k]) * t;
      ax.push(xm);
      ay.push(ym);
      by.push(ym);
      flush();
      ax.push(xm);
      ay.push(ym);
      by.push(ym);
    }
    if (now !== 0) side = now;
    ax.push(x);
    ay.push(ya);
    by.push(yb);
  }
  flush();
}

/** Highest and lowest finite value inside the window: [iMax, iMin] (−1 when none). */
export function extremesIn(values: readonly number[], vp: Viewport): [number, number] {
  'worklet';
  const a = Math.max(0, Math.ceil(vp.from - 1e-9));
  const b = Math.min(values.length - 1, Math.floor(vp.to + 1e-9));
  let hi = -1;
  let lo = -1;
  for (let i = a; i <= b; i++) {
    const v = values[i];
    if (!isNum(v)) continue;
    if (hi < 0 || v > values[hi]) hi = i;
    if (lo < 0 || v < values[lo]) lo = i;
  }
  return [hi, lo];
}
