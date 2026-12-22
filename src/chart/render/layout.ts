/** Where each part of a chart goes inside the canvas. */
import { formatValue } from '../core/scale';
import type { ChartModel, Rect, Series } from '../core/types';

/** Least room between two record badges' centres (badge 15 px, ring 19 px). */
export const MARKER_GAP = 21;

export interface LayoutOptions {
  /** Width of the value axis on the right. */
  axisWidth: number;
  /** Height of the time axis (0: none). */
  timeAxis: number;
  /** Height of the lane of record badges (used only when there are markers). */
  markerLane: number;
  /** Room between panes. */
  paneGap: number;
  /** Room above the first pane. */
  top: number;
}

export interface ChartLayout {
  width: number;
  height: number;
  /** One rectangle per pane, top to bottom. */
  panes: Rect[];
  /** The plotting width shared by every pane (left edge to the value axis). */
  plotX: number;
  plotWidth: number;
  /** Top of the record badges lane, and of the time axis. */
  markerY: number;
  timeY: number;
}

export function layoutChart(
  model: ChartModel,
  width: number,
  height: number,
  o: LayoutOptions,
  /** Pane heights changed by a finger (the gap between two dragged), by pane id. */
  weights?: Record<string, number>,
): ChartLayout {
  'worklet';
  const lane = model.markers && model.markers.length > 0 ? o.markerLane : 0;
  const plotX = 0;
  const plotWidth = Math.max(1, width - o.axisWidth);
  const paneCount = model.panes.length;
  const available = Math.max(
    1,
    height - o.top - o.timeAxis - lane - o.paneGap * Math.max(0, paneCount - 1),
  );
  let total = 0;
  const weightOf = (p: { id: string; weight: number }) => weights?.[p.id] ?? p.weight;
  for (const p of model.panes) total += weightOf(p);
  const panes: Rect[] = [];
  let y = o.top;
  for (const p of model.panes) {
    const h = (available * weightOf(p)) / (total || 1);
    panes.push({ x: plotX, y, width: plotWidth, height: h });
    y += h + o.paneGap;
  }
  const bottom = y - o.paneGap;
  return {
    width,
    height,
    panes,
    plotX,
    plotWidth,
    markerY: bottom,
    timeY: bottom + lane,
  };
}

function seriesExtremes(series: Series): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  const scan = (vs: readonly number[]) => {
    for (const v of vs) {
      if (!Number.isFinite(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  };
  if (series.kind === 'candles') {
    scan(series.high);
    scan(series.low);
  } else if (series.kind === 'cloud') {
    scan(series.a);
    scan(series.b);
  } else scan(series.values);
  return [lo, hi];
}

/**
 * How wide the value axis must be for the widest label it can show (the last value and the
 * crosshair are written in full), measured with the label font: `₺1.435.285` needs more
 * room than `%12,4`.
 */
export function axisWidthFor(
  model: ChartModel,
  measure: (text: string) => number,
  min = 44,
  max = 112,
): number {
  let widest = 0;
  for (const pane of model.panes) {
    const relative = pane.scale === 'percent' || pane.relative;
    for (const series of pane.series) {
      const [lo, hi] = seriesExtremes(series);
      if (!Number.isFinite(lo)) continue;
      // A relative pane writes changes; the widest is about the whole range's change.
      const texts = relative
        ? [formatValue(lo > 0 ? hi / lo - 1 : 0, { kind: 'percent' }), '-%99,99']
        : [lo, hi].map((v) => formatValue(v, pane.format));
      for (const t of texts) widest = Math.max(widest, measure(t));
    }
    for (const l of pane.lines ?? []) {
      if (l.label) widest = Math.max(widest, measure(l.label));
    }
  }
  // Pill padding (10) and a little air on both sides.
  return Math.max(min, Math.min(max, Math.ceil(widest + 18)));
}

/** Room a finger has to grab the gap between two panes (pixels each side of its middle). */
export const GAP_GRAB = 14;
/** The least height a pane keeps when its border is dragged. */
const MIN_PANE = 36;

/** The gap under a point: k for the gap below pane k, −1 for none. */
export function gapAt(l: ChartLayout, y: number): number {
  'worklet';
  for (let k = 0; k + 1 < l.panes.length; k++) {
    const mid = (l.panes[k].y + l.panes[k].height + l.panes[k + 1].y) / 2;
    if (Math.abs(y - mid) <= GAP_GRAB) return k;
  }
  return -1;
}

/**
 * The panes' weights after the gap below pane k moved `dy` pixels (down: the upper pane grows,
 * the lower one shrinks). Only those two change; each keeps at least `MIN_PANE` pixels.
 */
export function dragGap(
  model: ChartModel,
  l: ChartLayout,
  start: Record<string, number>,
  k: number,
  dy: number,
): Record<string, number> {
  'worklet';
  const a = model.panes[k];
  const b = model.panes[k + 1];
  if (!a || !b) return start;
  const wa = start[a.id] ?? a.weight;
  const wb = start[b.id] ?? b.weight;
  const ha = l.panes[k].height;
  const hb = l.panes[k + 1].height;
  const per = ha > 0 ? wa / ha : 0; // weight per pixel
  if (!(per > 0)) return start;
  const move = Math.max(MIN_PANE - ha, Math.min(hb - MIN_PANE, dy));
  return { ...start, [a.id]: wa + move * per, [b.id]: wb - move * per };
}
