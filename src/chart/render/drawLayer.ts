/**
 * Draws the user's drawings (core/drawings.ts) over the main pane: shapes clipped to the plot,
 * then their labels, their prices on the value axis and, for the selected one, its handles.
 * While a handle is dragged, guides run through it to both axes, so the point can be placed
 * to the price and the moment.
 */
import { ClipOp, Skia, type SkCanvas, type SkFont } from '@shopify/react-native-skia';

import {
  channelOf,
  handlesOf,
  drawingWidth,
  indexOfTime,
  lineYAt,
  positionBox,
  positionMetrics,
  positionOutcome,
  priceAtY,
  segmentOf,
  trendChange,
  xOfTime,
  yOfPrice,
  type DrawContext,
  type Drawing,
  type PriceSource,
  WATCH_CROSS,
} from '../core/drawings';
import { seriesValues, type PaneScale } from '../core/geometry';
import { formatValue } from '../core/scale';
import type { ChartModel, Rect, ValueFormat } from '../core/types';
import { xOf } from '../core/viewport';
import { fill, pill, stroke, textOn, textWidth } from './paint';
import type { ChartTheme } from './theme';

export interface DrawingsFrame {
  drawings: readonly Drawing[];
  /** Id of the selected drawing ('' for none). */
  selected: string;
  /** The handle being dragged (−1: none) and whether the whole drawing is being moved. */
  handle: number;
  moving: boolean;
  /** Time label of each point (the crosshair's), for the guide. */
  crossLabels: readonly string[];
  /** Privacy mode: a position shows prices and percentages, no money. */
  hideAmounts?: boolean;
}

const pct = (r: number) => {
  'worklet';
  return formatValue(r, { kind: 'percent' });
};

/** Signed money with its own sign in front ("+$1.240", "-₺560"). */
const signed = (v: number, f: ValueFormat) => {
  'worklet';
  const body = formatValue(Math.abs(v), f);
  return v > 0 ? `+${body}` : v < 0 ? `-${body}` : body;
};

/** The main series' prices, for the magnet and for reading a position. */
export function pricesOf(model: ChartModel): PriceSource {
  'worklet';
  const s = model.panes[0]?.series[0];
  if (!s) return { close: [] };
  if (s.kind === 'candles') {
    return { open: s.open, high: s.high, low: s.low, close: s.close, starts: model.starts };
  }
  return { close: seriesValues(s) };
}

/** A small coloured label box with its own text colour. */
function tag(
  canvas: SkCanvas,
  text: string,
  x: number,
  cy: number,
  color: string,
  theme: ChartTheme,
  font: SkFont,
  align: 'left' | 'center' | 'right',
  plot: Rect,
) {
  'worklet';
  pill(
    canvas,
    text,
    x,
    cy,
    color,
    textOn(color, theme),
    font,
    align,
    plot.x + 2,
    plot.x + plot.width,
  );
}

/** A price on the value axis, in the drawing's colour. */
function axisPrice(
  canvas: SkCanvas,
  p: number,
  y: number,
  color: string,
  theme: ChartTheme,
  font: SkFont,
  format: ValueFormat,
  axisX: number,
  width: number,
  plot: Rect,
) {
  'worklet';
  if (y < plot.y - 2 || y > plot.y + plot.height + 2) return;
  pill(
    canvas,
    formatValue(p, format),
    axisX + 2,
    y,
    color,
    textOn(color, theme),
    font,
    'left',
    axisX,
    width,
  );
}

function drawShape(
  canvas: SkCanvas,
  d: Drawing,
  c: DrawContext,
  color: string,
  theme: ChartTheme,
  prices: PriceSource,
  selected: boolean,
) {
  'worklet';
  const width = drawingWidth(d, selected);
  if (d.kind === 'watch') {
    // A faint cross at the moment and price it was put on the watchlist; picked, it is solid
    // and a dashed line runs through its price, to read the price against it.
    const x = xOfTime(d.points[0].t, c);
    const y = yOfPrice(d.points[0].p, c);
    const ink = stroke(theme.crosshair, selected ? 2 : 1.6);
    ink.setAlphaf(selected ? 1 : 0.55);
    if (selected) {
      const guide = stroke(theme.crosshair, 1, [2, 5]);
      guide.setAlphaf(0.5);
      canvas.drawLine(c.plot.x, y, c.plot.x + c.plot.width, y, guide);
    }
    canvas.drawLine(x - WATCH_CROSS, y, x + WATCH_CROSS, y, ink);
    canvas.drawLine(x, y - WATCH_CROSS, x, y + WATCH_CROSS, ink);
    return;
  }
  if (d.kind === 'hline') {
    const y = yOfPrice(d.points[0].p, c);
    canvas.drawLine(c.plot.x, y, c.plot.x + c.plot.width, y, stroke(color, width));
    return;
  }
  if (d.kind === 'alert') {
    // A price alarm: a dashed line in the alarm colour, solid while it is picked.
    const y = yOfPrice(d.points[0].p, c);
    canvas.drawLine(
      c.plot.x,
      y,
      c.plot.x + c.plot.width,
      y,
      stroke(color, selected ? 2 : 1.4, selected ? undefined : [7, 5]),
    );
    return;
  }
  if (d.kind === 'trend') {
    const [x1, y1, x2, y2] = segmentOf(d.points[0], d.points[1], !!d.extend, c);
    canvas.drawLine(x1, y1, x2, y2, stroke(color, width));
    return;
  }
  if (d.kind === 'channel') {
    const ch = channelOf(d, c);
    const [x1, y1, x2, y2] = ch.base;
    const o = ch.other;
    const path = Skia.PathBuilder.Make();
    path.moveTo(x1, y1).lineTo(x2, y2).lineTo(o[2], o[3]).lineTo(o[0], o[1]).close();
    const band = fill(color);
    band.setAlphaf(0.1);
    canvas.drawPath(path.build(), band);
    canvas.drawLine(x1, y1, x2, y2, stroke(color, width));
    canvas.drawLine(o[0], o[1], o[2], o[3], stroke(color, width));
    // The middle line, faint and dashed (where the price tends to turn inside a channel).
    canvas.drawLine(x1, y1 + ch.offset / 2, x2, y2 + ch.offset / 2, stroke(color, 1, [5, 5]));
    return;
  }

  // Position.
  const b = positionBox(d, c);
  const w = Math.max(2, b.x1 - b.x0);
  const zone = (top: number, bottom: number, col: string, alpha: number) => {
    const p = fill(col);
    p.setAlphaf(alpha);
    canvas.drawRect(Skia.XYWHRect(b.x0, Math.min(top, bottom), w, Math.abs(bottom - top)), p);
  };
  zone(b.entry, b.target, theme.profit, 0.13);
  zone(b.entry, b.stop, theme.loss, 0.13);
  // The levels follow the chosen thickness (normal: 1.2 and 1.4 as before).
  const lw = drawingWidth(d, false) / 1.7;
  canvas.drawLine(b.x0, b.target, b.x1, b.target, stroke(theme.profit, 1.2 * lw));
  canvas.drawLine(b.x0, b.stop, b.x1, b.stop, stroke(theme.loss, 1.2 * lw));
  canvas.drawLine(b.x0, b.entry, b.x1, b.entry, stroke(theme.crosshair, 1.4 * lw));

  // What the price did: the path from the entry to where it was decided, a darker zone up to it.
  const out = positionOutcome(d, c.times, prices);
  if (out.index >= 0) {
    const xe = Math.min(b.x1, xOf(out.index, c.vp, c.plot));
    const up = d.kind === 'long';
    const m = positionMetrics(d);
    let end = b.entry;
    let col = theme.crosshair;
    if (out.state === 'target') {
      end = b.target;
      col = theme.profit;
    } else if (out.state === 'stop') {
      end = b.stop;
      col = theme.loss;
    } else if (out.state === 'open') {
      const close = prices.close[out.index];
      end = yOfPrice(close, c);
      col = (up ? close >= m.entry : close <= m.entry) ? theme.profit : theme.loss;
    }
    if (out.state !== 'both' && xe > b.x0) {
      const p = fill(col);
      p.setAlphaf(0.2);
      canvas.drawRect(
        Skia.XYWHRect(b.x0, Math.min(b.entry, end), xe - b.x0, Math.abs(end - b.entry)),
        p,
      );
      canvas.drawLine(b.x0, b.entry, xe, end, stroke(col, 1.2, [4, 4]));
      canvas.drawCircle(xe, end, 3.5, fill(col));
    }
  }
}

function drawLabels(
  canvas: SkCanvas,
  d: Drawing,
  c: DrawContext,
  color: string,
  theme: ChartTheme,
  prices: PriceSource,
  font: SkFont,
  bold: SkFont,
  format: ValueFormat,
  axisX: number,
  width: number,
  selected: boolean,
  last: number,
  hideAmounts: boolean,
) {
  'worklet';
  const plot = c.plot;
  if (d.kind === 'watch') {
    const p = d.points[0].p;
    const x = xOfTime(d.points[0].t, c);
    const y = yOfPrice(p, c);
    if (x < plot.x - 4 || x > plot.x + plot.width + 4) return;
    if (!selected) {
      const ink = fill(theme.crosshair);
      ink.setAlphaf(0.6);
      // Beside the cross; on the left near the right edge (today's mark), clear of the price.
      const w = textWidth(font, 'İzleme');
      const right = x + WATCH_CROSS + 3 + w <= plot.x + plot.width - 4;
      canvas.drawText(
        'İzleme',
        right ? x + WATCH_CROSS + 3 : x - WATCH_CROSS - 3 - w,
        y - 6,
        ink,
        font,
      );
      return;
    }
    const since = last === last && p > 0 ? ` · ${pct(last / p - 1)}` : '';
    tag(canvas, `İzlemeye alındı${since}`, x, y - 20, theme.pill, theme, bold, 'center', plot);
    axisPrice(canvas, p, y, theme.pill, theme, bold, format, axisX, width, plot);
    return;
  }
  if (d.kind === 'alert') {
    const p = d.points[0].p;
    const y = yOfPrice(p, c);
    axisPrice(canvas, p, y, color, theme, bold, format, axisX, width, plot);
    if (y >= plot.y && y <= plot.y + plot.height) {
      const away = last === last && last !== 0 ? ` · ${pct(p / last - 1)}` : '';
      canvas.drawText(`Alarm${away}`, plot.x + 6, y - 5, fill(color), selected ? bold : font);
    }
    return;
  }
  if (d.kind === 'hline') {
    const p = d.points[0].p;
    const y = yOfPrice(p, c);
    axisPrice(canvas, p, y, color, theme, bold, format, axisX, width, plot);
    // How far the level is from the last price.
    if (last === last && last !== 0 && y >= plot.y && y <= plot.y + plot.height) {
      canvas.drawText(pct(p / last - 1), plot.x + 6, y - 5, fill(color), font);
    }
    return;
  }
  if (d.kind === 'trend' || d.kind === 'channel') {
    if (!selected) return;
    for (let k = 0; k < 2; k++) {
      const a = d.points[k];
      axisPrice(canvas, a.p, yOfPrice(a.p, c), color, theme, bold, format, axisX, width, plot);
    }
    if (d.kind === 'trend') {
      const ch = trendChange(d, c.times);
      const [x1, y1, x2, y2] = segmentOf(d.points[0], d.points[1], false, c);
      if (x2 < plot.x || x1 > plot.x + plot.width) return;
      const mx = (x1 + x2) / 2;
      const my = lineYAt(x1, y1, x2, y2, mx);
      tag(
        canvas,
        `${pct(ch.pct)} · ${Math.abs(ch.bars)} mum`,
        mx,
        my - 16,
        color,
        theme,
        bold,
        'center',
        plot,
      );
    } else {
      // The channel's width at its right end, as a share of the lower line.
      const ch = channelOf(d, c);
      const x = ch.base[2];
      const pa = priceAtY(ch.base[3], c);
      const pb = priceAtY(ch.other[3], c);
      const lo = Math.min(pa, pb);
      const hi = Math.max(pa, pb);
      if (lo > 0) {
        const top = Math.min(ch.base[3], ch.other[3]);
        tag(canvas, `Genişlik ${pct(hi / lo - 1)}`, x, top - 14, color, theme, bold, 'right', plot);
      }
    }
    return;
  }

  // Position: target and stop with their change (and money), the ratio and what happened.
  const b = positionBox(d, c);
  if (b.x1 < plot.x || b.x0 > plot.x + plot.width) return;
  const m = positionMetrics(d);
  const x = Math.max(plot.x + 2, b.x0 + 4);
  const above = b.target < b.entry; // the target is drawn above the entry (a long)
  const t1 = `Hedef ${formatValue(m.target, format)} · ${pct(m.targetPct)}${
    m.targetAmount !== null && !hideAmounts ? ` · ${signed(m.targetAmount, format)}` : ''
  }`;
  const t2 = `Stop ${formatValue(m.stop, format)} · ${pct(m.stopPct)}${
    m.stopAmount !== null && !hideAmounts ? ` · ${signed(m.stopAmount, format)}` : ''
  }`;
  tag(canvas, t1, x, b.target + (above ? -11 : 11), theme.profit, theme, bold, 'left', plot);
  tag(canvas, t2, x, b.stop + (above ? 11 : -11), theme.loss, theme, bold, 'left', plot);
  const out = positionOutcome(d, c.times, prices);
  const state =
    out.state === 'target'
      ? `Hedefe ulaştı · ${out.bars} mum`
      : out.state === 'stop'
        ? `Stop oldu · ${out.bars} mum`
        : out.state === 'both'
          ? 'Aynı mumda ikisi de'
          : out.state === 'open'
            ? `Açık · ${pct(out.openPct)}`
            : 'Başlamadı';
  const ratio = m.ratio === null ? '—' : m.ratio.toFixed(2).replace('.', ',');
  // The entry tag sits beside the box (left first, then right), so it never covers the zones
  // or the end handle; only when neither side has room does it go inside.
  const entryText = `${d.kind === 'long' ? 'Uzun' : 'Kısa'} · R/K ${ratio} · ${state}`;
  const need = textWidth(bold, entryText) + 18;
  if (b.x0 - plot.x >= need) {
    tag(canvas, entryText, b.x0 - 8, b.entry, theme.pill, theme, bold, 'right', plot);
  } else if (plot.x + plot.width - b.x1 >= need) {
    tag(canvas, entryText, b.x1 + 8, b.entry, theme.pill, theme, bold, 'left', plot);
  } else {
    tag(canvas, entryText, x, b.entry, theme.pill, theme, bold, 'left', plot);
  }
  if (selected) {
    axisPrice(canvas, m.entry, b.entry, theme.pill, theme, bold, format, axisX, width, plot);
    axisPrice(canvas, m.target, b.target, theme.profit, theme, bold, format, axisX, width, plot);
    axisPrice(canvas, m.stop, b.stop, theme.loss, theme, bold, format, axisX, width, plot);
  }
}

/** The moment a handle stands for. */
function timeAt(d: Drawing, handle: number): number {
  'worklet';
  if (d.kind === 'channel' && handle === 2) {
    return (d.points[0].t + d.points[1].t) / 2;
  }
  if ((d.kind === 'long' || d.kind === 'short') && handle >= 2) return d.points[0].t;
  return d.points[Math.min(handle, d.points.length - 1)].t;
}

/**
 * Draws every drawing over the main pane `plot` (scale `s`). Labels may leave the plot; shapes
 * do not.
 */
export function drawDrawings(
  canvas: SkCanvas,
  frame: DrawingsFrame,
  model: ChartModel,
  plot: Rect,
  s: PaneScale,
  vp: { from: number; to: number },
  theme: ChartTheme,
  font: SkFont,
  bold: SkFont,
  axisX: number,
  width: number,
  timeY: number,
) {
  'worklet';
  if (frame.drawings.length === 0) return;
  const c: DrawContext = { times: model.times, vp, plot, s };
  const prices = pricesOf(model);
  const format = model.panes[0].format;
  let last = NaN;
  for (let i = prices.close.length - 1; i >= 0; i--) {
    if (prices.close[i] === prices.close[i]) {
      last = prices.close[i];
      break;
    }
  }
  const colorOf = (d: Drawing) => {
    const list = theme.drawings;
    return list[((d.color % list.length) + list.length) % list.length] ?? theme.crosshair;
  };

  canvas.save();
  canvas.clipRect(Skia.XYWHRect(plot.x, plot.y, plot.width, plot.height), ClipOp.Intersect, true);
  for (const d of frame.drawings) {
    drawShape(canvas, d, c, colorOf(d), theme, prices, d.id === frame.selected);
  }
  canvas.restore();

  for (const d of frame.drawings) {
    drawLabels(
      canvas,
      d,
      c,
      colorOf(d),
      theme,
      prices,
      font,
      bold,
      format,
      axisX,
      width,
      d.id === frame.selected,
      last,
      !!frame.hideAmounts,
    );
  }

  // The selected drawing's handles, and guides through the one being dragged.
  const sel = frame.drawings.find((d) => d.id === frame.selected);
  if (!sel) return;
  const color = colorOf(sel);
  const hs = handlesOf(sel, c);
  if (frame.handle >= 0 && frame.handle < hs.length) {
    const h = hs[frame.handle];
    const guide = stroke(theme.crosshair, 1, [3, 4]);
    canvas.drawLine(plot.x, h.y, plot.x + plot.width, h.y, guide);
    if (sel.kind !== 'hline' && sel.kind !== 'alert') {
      canvas.drawLine(h.x, plot.y, h.x, plot.y + plot.height, guide);
      const i = Math.round(indexOfTime(model.times, timeAt(sel, frame.handle)));
      const label = i >= 0 && i < frame.crossLabels.length ? frame.crossLabels[i] : '';
      if (label) {
        pill(
          canvas,
          label,
          h.x,
          timeY + font.getSize() / 2 + 4,
          theme.pill,
          theme.pillText,
          bold,
          'center',
          0,
          axisX,
        );
      }
    }
    axisPrice(canvas, priceAtY(h.y, c), h.y, theme.pill, theme, bold, format, axisX, width, plot);
  }
  for (let k = 0; k < hs.length; k++) {
    const h = hs[k];
    if (h.x < plot.x - 8 || h.x > plot.x + plot.width + 8) continue;
    const active = k === frame.handle;
    if (sel.kind === 'watch') {
      // A ring around the cross, so the cross stays readable while it is placed.
      canvas.drawCircle(h.x, h.y, active ? 13 : 11, stroke(theme.crosshair, 1.6));
      continue;
    }
    const col =
      sel.kind === 'long' || sel.kind === 'short'
        ? k === 2
          ? theme.profit
          : k === 3
            ? theme.loss
            : color
        : color;
    canvas.drawCircle(h.x, h.y, active ? 9 : 6.5, fill(theme.surface));
    canvas.drawCircle(h.x, h.y, active ? 9 : 6.5, stroke(col, 2));
    if (active) canvas.drawCircle(h.x, h.y, 3, fill(col));
  }
  // Moving the whole drawing: its anchors' moments on the time axis.
  if (frame.moving && sel.points.length > 1) {
    const x0 = xOfTime(sel.points[0].t, c);
    const x1 = xOfTime(sel.points[1].t, c);
    const band = fill(color);
    band.setAlphaf(0.12);
    canvas.drawRect(Skia.XYWHRect(Math.min(x0, x1), timeY, Math.abs(x1 - x0), 18), band);
  }
}
