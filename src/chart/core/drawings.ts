/**
 * Çizimler (docs/02-HESAPLAMA-MOTORU.md §18.10): lines the user draws on a price chart, and the
 * geometry the engine needs to draw them, touch them and read them.
 *
 * - A drawing is anchored to **time and price**, never to pixels or point numbers: it stays on
 *   the same moment and level when the window moves, when it is zoomed, when the scale turns
 *   log, and when the candles change from days to weeks or hours. A moment between two points
 *   falls between them; one past the last point (a line drawn into the future) is placed by
 *   the series' usual step.
 * - Lines are straight on the screen (as on every professional chart): on a log scale a trend
 *   line is a constant rate of change and a channel keeps a constant ratio.
 * - Everything here is a worklet: it runs on the UI thread while a finger moves. Helpers come
 *   before the functions that call them (worklets are not hoisted).
 *
 * Nothing here suggests a level. The user puts every line; the engine only measures.
 */
import { yToValue } from './scale';
import { yOf, type PaneScale } from './geometry';
import type { Rect, Viewport } from './types';
import { indexAt, xOf } from './viewport';

export type DrawingKind = 'hline' | 'trend' | 'channel' | 'long' | 'short' | 'watch' | 'alert';

/**
 * The id of the watch mark (İzleme): the moment and price the instrument was put on the
 * watchlist. The screen adds it to the drawings; it is kept with the watchlist, not with them.
 */
export const WATCH_MARK_ID = 'watch-mark';
/**
 * Price alarms ride on the chart as `alert` lines (a level only, dragged up and down); their id
 * is this prefix and the alarm's id. They are kept with the alarms, not with the drawings.
 */
export const ALERT_PREFIX = 'alert:';
/** Half the size of the watch mark's cross, in pixels. */
export const WATCH_CROSS = 7;

/** A moment and a price. */
export interface Anchor {
  /** Epoch ms. */
  t: number;
  p: number;
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  /**
   * - `hline`: one anchor (only its price counts).
   * - `trend`: the two ends.
   * - `channel`: the two ends of the base line, then a point the parallel line goes through.
   * - `long` / `short`: the entry (moment and price) and the moment the box ends.
   * - `watch`: the moment and price it was put on the watchlist.
   * - `alert`: a price alarm's level (like `hline`).
   */
  points: Anchor[];
  /** Position: the take-profit and stop-loss prices. */
  target?: number;
  stop?: number;
  /** Position: how many units (for the money amounts); absent: none written. */
  qty?: number;
  /** Index into the theme's drawing colours. */
  color: number;
  /** Trend line and channel: carry on to the right edge. */
  extend?: boolean;
  /** Line thickness: 1 thin, 2 normal (when absent), 3 thick. */
  width?: 1 | 2 | 3;
  createdAt: number;
}

/** A drawing's line width in pixels (a little heavier while it is selected). */
export function drawingWidth(d: Pick<Drawing, 'width'>, selected: boolean): number {
  'worklet';
  const base = d.width === 1 ? 1.1 : d.width === 3 ? 2.8 : 1.7;
  return selected ? base + 0.5 : base;
}

/** What the geometry needs from the chart. */
export interface DrawContext {
  times: readonly number[];
  vp: Viewport;
  plot: Rect;
  s: PaneScale;
}

/** Handles of a drawing, in this order. */
export const HANDLE = {
  /** hline: the level. */
  level: 0,
  /** trend / channel: the two ends; channel: the parallel line. */
  a: 0,
  b: 1,
  c: 2,
  /** position: entry, right edge, target, stop. */
  entry: 0,
  end: 1,
  target: 2,
  stop: 3,
} as const;

/** Finger reach for a handle and a line, in pixels. */
export const HANDLE_REACH = 24;
export const LINE_REACH = 14;
/** The magnet takes a price within this many pixels of a candle's open, high, low or close. */
export const MAGNET_PX = 26;

// ── Time ↔ point index ───────────────────────────────────────────────────────

/** The series' usual step at one end: the mean of up to 20 steps (weekends included). */
function stepAt(times: readonly number[], end: boolean): number {
  'worklet';
  const n = times.length;
  if (n < 2) return 86_400_000;
  const k = Math.min(20, n - 1);
  return end ? (times[n - 1] - times[n - 1 - k]) / k : (times[k] - times[0]) / k;
}

/** Fractional point index of a moment (between points: in between; outside: by the usual step). */
export function indexOfTime(times: readonly number[], t: number): number {
  'worklet';
  const n = times.length;
  if (n === 0) return 0;
  if (n === 1) return (t - times[0]) / 86_400_000;
  if (t <= times[0]) return (t - times[0]) / stepAt(times, false);
  if (t >= times[n - 1]) return n - 1 + (t - times[n - 1]) / stepAt(times, true);
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return lo + (t - times[lo]) / (times[hi] - times[lo] || 1);
}

/** The moment at a fractional point index (inverse of `indexOfTime`). */
export function timeOfIndex(times: readonly number[], i: number): number {
  'worklet';
  const n = times.length;
  if (n === 0) return 0;
  if (n === 1) return times[0] + i * 86_400_000;
  if (i <= 0) return times[0] + i * stepAt(times, false);
  if (i >= n - 1) return times[n - 1] + (i - (n - 1)) * stepAt(times, true);
  const lo = Math.floor(i);
  return times[lo] + (i - lo) * (times[lo + 1] - times[lo]);
}

// ── Screen geometry ──────────────────────────────────────────────────────────

export function xOfTime(t: number, c: DrawContext): number {
  'worklet';
  return xOf(indexOfTime(c.times, t), c.vp, c.plot);
}

export function yOfPrice(p: number, c: DrawContext): number {
  'worklet';
  return yOf(p, c.s);
}

export function priceAtY(y: number, c: DrawContext): number {
  'worklet';
  return yToValue(y, c.s.min, c.s.max, c.s.top, c.s.height, c.s.log);
}

/** y of the straight line through (x1, y1)–(x2, y2) at x. */
export function lineYAt(x1: number, y1: number, x2: number, y2: number, x: number): number {
  'worklet';
  if (Math.abs(x2 - x1) < 1e-9) return y2;
  return y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
}

/** Distance from (px, py) to the segment (x1, y1)–(x2, y2). */
export function distanceToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  'worklet';
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy;
  let u = len > 0 ? ((px - x1) * dx + (py - y1) * dy) / len : 0;
  u = Math.max(0, Math.min(1, u));
  const cx = x1 + u * dx;
  const cy = y1 + u * dy;
  return Math.hypot(px - cx, py - cy);
}

/**
 * A two-point line on screen, from its left end to its right end, or on to the right edge of
 * the plot when it is extended.
 */
export function segmentOf(
  a: Anchor,
  b: Anchor,
  extend: boolean,
  c: DrawContext,
): [number, number, number, number] {
  'worklet';
  let x1 = xOfTime(a.t, c);
  let y1 = yOfPrice(a.p, c);
  let x2 = xOfTime(b.t, c);
  let y2 = yOfPrice(b.p, c);
  if (x2 < x1) {
    const tx = x1;
    const ty = y1;
    x1 = x2;
    y1 = y2;
    x2 = tx;
    y2 = ty;
  }
  if (extend) {
    const right = c.plot.x + c.plot.width;
    if (right > x2 && Math.abs(x2 - x1) > 1e-6) {
      y2 = lineYAt(x1, y1, x2, y2, right);
      x2 = right;
    }
  }
  return [x1, y1, x2, y2];
}

/** A channel's two lines (base first) and its handles' places. */
export function channelOf(
  d: Drawing,
  c: DrawContext,
): {
  base: [number, number, number, number];
  other: [number, number, number, number];
  /** Pixels from the base line to the parallel one (negative: above). */
  offset: number;
  /** The parallel line's handle, half way along. */
  mid: { x: number; y: number };
} {
  'worklet';
  const [a, b, third] = d.points;
  const base = segmentOf(a, b, !!d.extend, c);
  const ax = xOfTime(a.t, c);
  const ay = yOfPrice(a.p, c);
  const bx = xOfTime(b.t, c);
  const by = yOfPrice(b.p, c);
  const cx = xOfTime(third.t, c);
  const offset = yOfPrice(third.p, c) - lineYAt(ax, ay, bx, by, cx);
  const other: [number, number, number, number] = [
    base[0],
    base[1] + offset,
    base[2],
    base[3] + offset,
  ];
  const mx = (ax + bx) / 2;
  return { base, other, offset, mid: { x: mx, y: lineYAt(ax, ay, bx, by, mx) + offset } };
}

/** A position's box on screen. */
export function positionBox(
  d: Drawing,
  c: DrawContext,
): { x0: number; x1: number; entry: number; target: number; stop: number } {
  'worklet';
  const x0 = xOfTime(d.points[0].t, c);
  const x1 = xOfTime(d.points[1].t, c);
  return {
    x0: Math.min(x0, x1),
    x1: Math.max(x0, x1),
    entry: yOfPrice(d.points[0].p, c),
    target: yOfPrice(d.target ?? d.points[0].p, c),
    stop: yOfPrice(d.stop ?? d.points[0].p, c),
  };
}

/** The x of the hline's handle: near the right edge, clear of the axis labels. */
export const hlineHandleX = (plot: Rect) => {
  'worklet';
  return plot.x + plot.width - 34;
};

/** Where each handle of a drawing is on screen. */
export function handlesOf(d: Drawing, c: DrawContext): { x: number; y: number }[] {
  'worklet';
  switch (d.kind) {
    case 'hline':
    case 'alert':
      return [{ x: hlineHandleX(c.plot), y: yOfPrice(d.points[0].p, c) }];
    case 'watch':
      return [{ x: xOfTime(d.points[0].t, c), y: yOfPrice(d.points[0].p, c) }];
    case 'trend':
      return d.points.slice(0, 2).map((a) => ({ x: xOfTime(a.t, c), y: yOfPrice(a.p, c) }));
    case 'channel': {
      const ch = channelOf(d, c);
      return [
        { x: xOfTime(d.points[0].t, c), y: yOfPrice(d.points[0].p, c) },
        { x: xOfTime(d.points[1].t, c), y: yOfPrice(d.points[1].p, c) },
        ch.mid,
      ];
    }
    default: {
      const box = positionBox(d, c);
      const x0 = xOfTime(d.points[0].t, c);
      return [
        { x: x0, y: box.entry },
        { x: xOfTime(d.points[1].t, c), y: box.entry },
        { x: x0, y: box.target },
        { x: x0, y: box.stop },
      ];
    }
  }
}

// ── Touch ────────────────────────────────────────────────────────────────────

/** The handle of `d` under the finger (−1: none). */
export function hitHandle(d: Drawing, x: number, y: number, c: DrawContext): number {
  'worklet';
  const hs = handlesOf(d, c);
  let best = -1;
  let dist = HANDLE_REACH;
  for (let k = 0; k < hs.length; k++) {
    const r = Math.hypot(hs[k].x - x, hs[k].y - y);
    if (r <= dist) {
      dist = r;
      best = k;
    }
  }
  return best;
}

/** Whether the finger is on the drawing (its lines, or inside a channel or a position box). */
export function hitBody(d: Drawing, x: number, y: number, c: DrawContext): boolean {
  'worklet';
  switch (d.kind) {
    case 'hline':
    case 'alert':
      return Math.abs(y - yOfPrice(d.points[0].p, c)) <= LINE_REACH;
    case 'watch':
      return (
        Math.hypot(x - xOfTime(d.points[0].t, c), y - yOfPrice(d.points[0].p, c)) <= HANDLE_REACH
      );
    case 'trend': {
      const [x1, y1, x2, y2] = segmentOf(d.points[0], d.points[1], !!d.extend, c);
      return distanceToSegment(x, y, x1, y1, x2, y2) <= LINE_REACH;
    }
    case 'channel': {
      const ch = channelOf(d, c);
      const [x1, y1, x2, y2] = ch.base;
      if (distanceToSegment(x, y, x1, y1, x2, y2) <= LINE_REACH) return true;
      const o = ch.other;
      if (distanceToSegment(x, y, o[0], o[1], o[2], o[3]) <= LINE_REACH) return true;
      if (x < x1 || x > x2) return false;
      const ya = lineYAt(x1, y1, x2, y2, x);
      const yb = ya + ch.offset;
      return y >= Math.min(ya, yb) && y <= Math.max(ya, yb);
    }
    default: {
      const b = positionBox(d, c);
      const top = Math.min(b.target, b.stop);
      const bottom = Math.max(b.target, b.stop);
      return x >= b.x0 - 4 && x <= b.x1 + 4 && y >= top - 4 && y <= bottom + 4;
    }
  }
}

/**
 * The drawing to act on under the finger: a handle of the selected one first, then any
 * drawing's line (the latest on top).
 */
export function hitTest(
  drawings: readonly Drawing[],
  selected: string,
  x: number,
  y: number,
  c: DrawContext,
): { id: string; handle: number } | null {
  'worklet';
  for (const d of drawings) {
    if (d.id !== selected) continue;
    const h = hitHandle(d, x, y, c);
    if (h >= 0) return { id: d.id, handle: h };
  }
  for (let k = drawings.length - 1; k >= 0; k--) {
    if (hitBody(drawings[k], x, y, c)) return { id: drawings[k].id, handle: -1 };
  }
  return null;
}

// ── Placing points ───────────────────────────────────────────────────────────

/** Open, high, low and close (or one value) of the main series, for the magnet. */
export interface PriceSource {
  open?: readonly number[];
  high?: readonly number[];
  low?: readonly number[];
  close: readonly number[];
  /** With candles, each one's first moment (its time is its last day). */
  starts?: readonly number[];
}

/**
 * The anchor under the finger. The moment snaps to the nearest point (or, past the last one, to
 * a whole step); with the magnet, the price snaps to that point's open, high, low or close when
 * one is within reach.
 */
export function anchorAt(
  x: number,
  y: number,
  c: DrawContext,
  prices: PriceSource,
  magnet: boolean,
): Anchor {
  'worklet';
  const i = Math.round(indexAt(x, c.vp, c.plot));
  const n = c.times.length;
  const t = i >= 0 && i < n ? c.times[i] : timeOfIndex(c.times, i);
  let p = priceAtY(y, c);
  if (magnet && i >= 0 && i < n) {
    let best = MAGNET_PX;
    const lists = [prices.open, prices.high, prices.low, prices.close];
    for (const list of lists) {
      if (!list) continue;
      const v = list[i];
      if (!(v === v)) continue;
      const d = Math.abs(yOfPrice(v, c) - y);
      if (d <= best) {
        best = d;
        p = v;
      }
    }
  }
  return { t, p };
}

/** The moment `bars` points after `t` (for default sizes). */
export function timeAfter(times: readonly number[], t: number, bars: number): number {
  'worklet';
  return timeOfIndex(times, indexOfTime(times, t) + bars);
}

/**
 * A new drawing placed with one tap at `at`, at a size that reads well at this zoom (the user
 * then shapes it with its handles). A position's first target and stop are placed at a
 * neutral 2 : 1 shape of the visible range, only so they can be grabbed; they are not advice.
 */
export function newDrawing(
  kind: DrawingKind,
  at: Anchor,
  c: DrawContext,
  id: string,
  color: number,
  now: number,
): Drawing {
  'worklet';
  const span = c.vp.to - c.vp.from;
  const bars = Math.max(3, Math.round(span * 0.22));
  const range = c.s.max - c.s.min;
  const base: Drawing = { id, kind, points: [at], color, createdAt: now };
  if (kind === 'hline' || kind === 'watch' || kind === 'alert') return base;
  const later = timeAfter(c.times, at.t, bars);
  if (kind === 'trend') {
    const y = yOfPrice(at.p, c) - c.s.height * 0.08;
    return { ...base, points: [at, { t: later, p: priceAtY(y, c) }] };
  }
  if (kind === 'channel') {
    const y = yOfPrice(at.p, c) - c.s.height * 0.08;
    const b = { t: later, p: priceAtY(y, c) };
    const mid = timeAfter(c.times, at.t, bars / 2);
    const midY = (yOfPrice(at.p, c) + y) / 2 - c.s.height * 0.12;
    return { ...base, points: [at, b, { t: mid, p: priceAtY(midY, c) }] };
  }
  const up = kind === 'long' ? 1 : -1;
  // Capped so that a wide window never asks for a level at or below zero.
  const risk = Math.min(range * 0.06, Math.abs(at.p) * 0.25);
  return {
    ...base,
    points: [at, { t: later, p: at.p }],
    target: at.p + up * risk * 2,
    stop: at.p - up * risk,
  };
}

/** A drawing moved by whole points and a price step on screen (dragging its body). */
export function moved(d: Drawing, start: Drawing, dx: number, dy: number, c: DrawContext): Drawing {
  'worklet';
  const bars = Math.round((dx / (c.plot.width || 1)) * (c.vp.to - c.vp.from));
  const shift = (a: Anchor): Anchor => {
    const t = timeOfIndex(c.times, indexOfTime(c.times, a.t) + bars);
    return { t, p: priceAtY(yOfPrice(a.p, c) + dy, c) };
  };
  const out: Drawing = { ...d, points: start.points.map(shift) };
  if (start.target !== undefined) out.target = priceAtY(yOfPrice(start.target, c) + dy, c);
  if (start.stop !== undefined) out.stop = priceAtY(yOfPrice(start.stop, c) + dy, c);
  return out;
}

/**
 * A drawing with one handle moved to `at`. A position keeps its sides: the target stays on the
 * profit side of the entry and the stop on the loss side (a long's target above, a short's
 * below).
 */
export function withHandle(d: Drawing, handle: number, at: Anchor): Drawing {
  'worklet';
  const pts = d.points.slice();
  if (d.kind === 'hline' || d.kind === 'alert')
    return { ...d, points: [{ t: d.points[0].t, p: at.p }] };
  if (d.kind === 'watch') return { ...d, points: [at] };
  if (d.kind === 'trend' || d.kind === 'channel') {
    pts[handle] = at;
    return { ...d, points: pts };
  }
  const entry = d.points[0].p;
  const up = d.kind === 'long' ? 1 : -1;
  const eps = Math.abs(entry) * 1e-4 || 1e-6;
  if (handle === HANDLE.entry) {
    // The entry moves the whole trade's level; target and stop keep their distance.
    const dp = at.p - entry;
    return {
      ...d,
      points: [
        { t: at.t, p: at.p },
        { t: d.points[1].t, p: at.p },
      ],
      target: d.target !== undefined ? d.target + dp : undefined,
      stop: d.stop !== undefined ? d.stop + dp : undefined,
    };
  }
  if (handle === HANDLE.end) {
    return { ...d, points: [d.points[0], { t: at.t, p: entry }] };
  }
  if (handle === HANDLE.target) {
    const p = up > 0 ? Math.max(entry + eps, at.p) : Math.min(entry - eps, at.p);
    return { ...d, target: p };
  }
  const p = up > 0 ? Math.min(entry - eps, at.p) : Math.max(entry + eps, at.p);
  return { ...d, stop: p };
}

// ── Reading a position ───────────────────────────────────────────────────────

export interface PositionMetrics {
  entry: number;
  target: number;
  stop: number;
  /** Price distance to the target and to the stop (positive). */
  reward: number;
  risk: number;
  /** reward / risk (null without risk). */
  ratio: number | null;
  /** Change to the target and to the stop, as a share of the entry (signed for the trade). */
  targetPct: number;
  stopPct: number;
  /** Money at the target and at the stop for `qty` units (null without a quantity). */
  targetAmount: number | null;
  stopAmount: number | null;
}

export function positionMetrics(d: Drawing): PositionMetrics {
  'worklet';
  const entry = d.points[0].p;
  const target = d.target ?? entry;
  const stop = d.stop ?? entry;
  const reward = Math.abs(target - entry);
  const risk = Math.abs(entry - stop);
  const qty = d.qty !== undefined && d.qty > 0 ? d.qty : null;
  return {
    entry,
    target,
    stop,
    reward,
    risk,
    ratio: risk > 0 ? reward / risk : null,
    targetPct: entry !== 0 ? reward / Math.abs(entry) : 0,
    stopPct: entry !== 0 ? -risk / Math.abs(entry) : 0,
    targetAmount: qty === null ? null : qty * reward,
    stopAmount: qty === null ? null : -qty * risk,
  };
}

export type OutcomeState = 'target' | 'stop' | 'both' | 'open' | 'waiting';

export interface PositionOutcome {
  /**
   * - `target` / `stop`: the price reached it first, at `index`.
   * - `both`: one candle reached both; which came first cannot be told from the candle.
   * - `open`: neither yet, inside the box (`index`: the last point read).
   * - `waiting`: the box starts after the last point.
   */
  state: OutcomeState;
  index: number;
  /** Points from the entry to `index`. */
  bars: number;
  /** Open trade: change from the entry to the last close read (signed for the trade). */
  openPct: number;
}

/**
 * What the price did after the entry, inside the box: the first point whose high (low) reached
 * the target or the stop. The entry's own candle does not count: the trade starts at its close.
 */
export function positionOutcome(
  d: Drawing,
  times: readonly number[],
  prices: PriceSource,
): PositionOutcome {
  'worklet';
  const n = times.length;
  let start = Math.floor(indexOfTime(times, d.points[0].t) + 1e-9) + 1;
  // A week or month that began before the entry holds days the trade did not have.
  const starts = prices.starts;
  while (starts && start < n && starts[start] <= d.points[0].t) start++;
  const end = Math.min(n - 1, Math.floor(indexOfTime(times, d.points[1].t) + 1e-9));
  const m = positionMetrics(d);
  const up = d.kind === 'long' ? 1 : -1;
  if (start > n - 1 || start < 0) {
    return { state: 'waiting', index: -1, bars: 0, openPct: 0 };
  }
  const high = prices.high ?? prices.close;
  const low = prices.low ?? prices.close;
  for (let i = start; i <= end; i++) {
    const h = high[i];
    const l = low[i];
    if (!(h === h) || !(l === l)) continue;
    const toTarget = up > 0 ? h >= m.target : l <= m.target;
    const toStop = up > 0 ? l <= m.stop : h >= m.stop;
    const bars = i - start + 1;
    if (toTarget && toStop) return { state: 'both', index: i, bars, openPct: 0 };
    if (toTarget) return { state: 'target', index: i, bars, openPct: 0 };
    if (toStop) return { state: 'stop', index: i, bars, openPct: 0 };
  }
  const last = Math.max(start, end);
  const close = prices.close[Math.min(n - 1, last)];
  const openPct = m.entry !== 0 && close === close ? (up * (close - m.entry)) / m.entry : 0;
  return { state: 'open', index: Math.min(n - 1, last), bars: last - start + 1, openPct };
}

/** A trend line's change from its left end to its right end, and how many points it spans. */
export function trendChange(d: Drawing, times: readonly number[]): { pct: number; bars: number } {
  'worklet';
  const [a, b] = d.points[0].t <= d.points[1].t ? d.points : [d.points[1], d.points[0]];
  const pct = a.p !== 0 ? b.p / a.p - 1 : 0;
  const bars = Math.round(indexOfTime(times, b.t) - indexOfTime(times, a.t));
  return { pct, bars };
}

/**
 * The same position the other way round (Uzun ↔ Kısa): target and stop mirrored around the
 * entry, so the distances (and the R/K) stay as they were.
 */
export function flipped(d: Drawing): Drawing {
  if (d.kind !== 'long' && d.kind !== 'short') return d;
  const e = d.points[0].p;
  const mirror = (v: number | undefined) => Math.max(e * 0.001, 2 * e - (v ?? e));
  return {
    ...d,
    kind: d.kind === 'long' ? 'short' : 'long',
    target: mirror(d.target),
    stop: mirror(d.stop),
  };
}

// ── Storage ──────────────────────────────────────────────────────────────────

const KINDS: readonly DrawingKind[] = ['hline', 'trend', 'channel', 'long', 'short'];
const POINTS: Record<DrawingKind, number> = {
  hline: 1,
  trend: 2,
  channel: 3,
  long: 2,
  short: 2,
  watch: 1,
  alert: 1,
};
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * The drawings in a stored or restored value, each checked (a backup file is outside data): a
 * broken one is left out rather than reaching the chart.
 */
export function cleanDrawings(value: unknown): Drawing[] {
  if (!Array.isArray(value)) return [];
  const out: Drawing[] = [];
  for (const raw of value as unknown[]) {
    if (!raw || typeof raw !== 'object') continue;
    const d = raw as Record<string, unknown>;
    const kind = d.kind as DrawingKind;
    if (typeof d.id !== 'string' || !KINDS.includes(kind) || !Array.isArray(d.points)) continue;
    const points = (d.points as unknown[]).filter(
      (p): p is Anchor =>
        !!p && typeof p === 'object' && finite((p as Anchor).t) && finite((p as Anchor).p),
    );
    if (points.length !== POINTS[kind] || points.some((p) => p.p <= 0)) continue;
    const position = kind === 'long' || kind === 'short';
    if (position && (!finite(d.target) || !finite(d.stop) || d.target <= 0 || d.stop <= 0))
      continue;
    out.push({
      id: d.id,
      kind,
      points: points.map((p) => ({ t: p.t, p: p.p })),
      ...(position ? { target: d.target as number, stop: d.stop as number } : {}),
      ...(position && finite(d.qty) && d.qty > 0 ? { qty: d.qty } : {}),
      color: finite(d.color) ? Math.max(0, Math.floor(d.color)) : 0,
      ...(d.extend === true ? { extend: true } : {}),
      ...(d.width === 1 || d.width === 3 ? { width: d.width } : {}),
      createdAt: finite(d.createdAt) ? d.createdAt : 0,
    });
  }
  return out;
}
