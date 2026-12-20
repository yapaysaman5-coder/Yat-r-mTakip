/**
 * Event markers along the time axis. Markers closer than a badge's width are drawn as one
 * badge (the most important glyph, with a count when more than one).
 */
import type { Marker, Rect, Viewport } from './types';
import { xOf } from './viewport';

export interface MarkerSlot {
  x: number;
  glyph: string;
  color: string;
  count: number;
  /** Index range the slot covers (for opening what it holds). */
  first: number;
  last: number;
}

/** Badges for the visible window (markers sorted by index). */
export function placeMarkers(
  markers: readonly Marker[],
  vp: Viewport,
  plot: Rect,
  minGap: number,
): MarkerSlot[] {
  'worklet';
  const out: MarkerSlot[] = [];
  let best: Marker | null = null;
  let start = 0;
  let count = 0;
  let first = 0;
  let last = 0;
  const flush = () => {
    if (best) {
      out.push({ x: start, glyph: best.glyph, color: best.color, count, first, last });
    }
    best = null;
    count = 0;
  };
  for (const m of markers) {
    if (m.index < vp.from - 0.5 || m.index > vp.to + 0.5) continue;
    const x = xOf(m.index, vp, plot);
    if (x < plot.x - 2 || x > plot.x + plot.width + 2) continue;
    if (best && x - start < minGap) {
      count++;
      last = m.index;
      if (m.priority > best.priority) best = m;
      continue;
    }
    flush();
    best = m;
    start = x;
    count = 1;
    first = m.index;
    last = m.index;
  }
  flush();
  return out;
}

/** The markers inside the badge drawn at pixel x (for a tap). */
export function markersAt(
  markers: readonly Marker[],
  x: number,
  vp: Viewport,
  plot: Rect,
  minGap: number,
): Marker[] {
  const slots = placeMarkers(markers, vp, plot, minGap);
  // Badges at the edge are drawn pulled inside by their radius (10 px); hit them there.
  const at = (sx: number) => Math.max(plot.x + 10, Math.min(plot.x + plot.width - 10, sx));
  const hit = slots.find((s) => Math.abs(at(s.x) - x) <= Math.max(12, minGap / 2));
  if (!hit) return [];
  return markers.filter((m) => m.index >= hit.first && m.index <= hit.last);
}
