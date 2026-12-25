/**
 * Draws a whole chart onto a Skia canvas: grid, series, lines, labels, axes, record badges,
 * the measurement and the crosshair. Runs on the UI thread every time the window, the
 * crosshair or the data changes; nothing here waits for JavaScript.
 *
 * Adding a series kind means adding a case to `drawSeries` (and its range to
 * `core/geometry.paneScale`); adding an overlay means adding a step to `drawChart`.
 */
import { ClipOp, Skia, TileMode, type SkCanvas, type SkFont } from '@shopify/react-native-skia';

import {
  compareFactor,
  extremesIn,
  labelOf,
  paneScale,
  seriesValues,
  traceArea,
  traceBand,
  traceCandles,
  traceCloud,
  traceDots,
  traceClassHistogram,
  traceCrosses,
  traceHistogram,
  traceLine,
  traceSide,
  traceTonedLine,
  valueTicks,
  yOf,
  type PaneScale,
} from '../core/geometry';
import { placeMarkers } from '../core/markers';
import { yToValue } from '../core/scale';
import { pickTicks, type TimeMarks } from '../core/timeAxis';
import type { ChartModel, Pane, Rect, Series, TradeMark, Viewport } from '../core/types';
import { xOf } from '../core/viewport';
import { drawDrawings, type DrawingsFrame } from './drawLayer';
import { MARKER_GAP, type ChartLayout } from './layout';
import { faded, fill, pill, stroke, textOn, textWidth } from './paint';
import type { ChartTheme } from './theme';

/** The shape the main line had before new data arrived (for the change-over animation). */
export interface Morph {
  /** 0 → 1. */
  t: number;
  /** Positions of the old line: x as 0–1 across the plot, y in pixels. */
  xn: number[];
  y: number[];
}

export interface Frame {
  model: ChartModel;
  marks: TimeMarks;
  layout: ChartLayout;
  vp: Viewport;
  /** Point under the crosshair (−1: none). */
  cross: number;
  /** Two points being measured (a = −1: none). */
  rangeA: number;
  rangeB: number;
  morph: Morph | null;
  theme: ChartTheme;
  font: SkFont;
  bold: SkFont;
  /** Room kept free for the highest / lowest point labels. */
  padTop: number;
  padBottom: number;
  /** Words written next to the extremes ("En yüksek", "En düşük"). */
  highWord: string;
  lowWord: string;
  /** Draw faint vertical lines at the time labels. */
  verticalGrid: boolean;
  /** The user's drawings over the main pane (price charts). */
  drawings?: DrawingsFrame;
  /** One device pixel in drawing units (1 / pixel ratio); 1 when unknown. */
  hairline?: number;
  /** Value axes stretched by a finger, by pane id (`paneScale`'s zoom; missing: automatic). */
  zoom?: Record<string, number>;
  /** Value ranges moved by a finger (free mode), as a share of the range, by pane id. */
  shift?: Record<string, number>;
  /** Draw a grip on the gaps between panes (they can be dragged). */
  grips?: boolean;
  /** A line under the main pane's last value (the candle's countdown); '' for none. */
  note?: string;
}

// ── Series ────────────────────────────────────────────────────────────────────

/** The first series' values, bent toward the old shape while the change-over runs. */
function morphed(values: readonly number[], frame: Frame, plot: Rect, s: PaneScale): number[] {
  'worklet';
  const m = frame.morph;
  if (!m || m.t >= 1 || m.xn.length < 2 || s.log) return values as number[];
  const out = values.slice();
  let k = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!(v === v)) continue;
    const xn = (xOf(i, frame.vp, plot) - plot.x) / (plot.width || 1);
    while (k < m.xn.length - 2 && m.xn[k + 1] < xn) k++;
    const span = m.xn[k + 1] - m.xn[k] || 1;
    const f = Math.max(0, Math.min(1, (xn - m.xn[k]) / span));
    const oldY = m.y[k] + (m.y[k + 1] - m.y[k]) * f;
    const y = oldY + (yOf(v, s) - oldY) * m.t;
    out[i] = yToValue(y, s.min, s.max, s.top, s.height, false);
  }
  return out;
}

function drawSeries(
  canvas: SkCanvas,
  series: Series,
  values: readonly number[] | null,
  frame: Frame,
  plot: Rect,
  s: PaneScale,
  k = 1,
) {
  'worklet';
  const vp = frame.vp;
  switch (series.kind) {
    case 'line': {
      if (!(k === k)) return; // a comparison with nothing visible
      const v = values ?? series.values;
      if (series.crosses) {
        const sinks = [0, 1, 2].map(() => Skia.PathBuilder.Make());
        const w = series.width ?? 2;
        traceCrosses(sinks, v, series.tones, vp, plot, s, 4 + w * 2, Math.max(1.5, w * 0.6));
        const colors = series.toneColors ?? [series.color, series.color, series.color];
        sinks.forEach((p, t) => canvas.drawPath(p.build(), fill(colors[t])));
        return;
      }
      if (series.dots) {
        const b = Skia.PathBuilder.Make();
        traceDots(b, v, vp, plot, s, Math.max(1.2, (series.width ?? 1.6) * 0.9));
        canvas.drawPath(b.build(), fill(series.color));
        return;
      }
      if (series.tones && series.toneColors) {
        const sinks: [
          ReturnType<typeof Skia.PathBuilder.Make>,
          ReturnType<typeof Skia.PathBuilder.Make>,
          ReturnType<typeof Skia.PathBuilder.Make>,
        ] = [Skia.PathBuilder.Make(), Skia.PathBuilder.Make(), Skia.PathBuilder.Make()];
        traceTonedLine(sinks, v, series.tones, vp, plot, s);
        for (let t = 0; t < 3; t++) {
          canvas.drawPath(
            sinks[t].build(),
            stroke(series.toneColors[t], series.width ?? 1.6, series.dash),
          );
        }
        return;
      }
      const b = Skia.PathBuilder.Make();
      traceLine(b, v, vp, plot, s, series.step, k);
      canvas.drawPath(b.build(), stroke(series.color, series.width ?? 1.6, series.dash));
      return;
    }
    case 'area': {
      const v = values ?? series.values;
      const bottom = plot.y + plot.height;
      const area = Skia.PathBuilder.Make();
      traceArea(area, v, vp, plot, s, bottom);
      const paint = fill(series.fill);
      paint.setShader(
        Skia.Shader.MakeLinearGradient(
          { x: 0, y: plot.y },
          { x: 0, y: bottom },
          [Skia.Color(series.fill), faded(series.fill, 0)],
          null,
          TileMode.Clamp,
        ),
      );
      canvas.drawPath(area.build(), paint);
      const line = Skia.PathBuilder.Make();
      traceLine(line, v, vp, plot, s);
      canvas.drawPath(line.build(), stroke(series.color, series.width ?? 2, series.dash));
      return;
    }
    case 'baseline': {
      const v = values ?? series.values;
      const band = Skia.PathBuilder.Make();
      traceBand(band, v, series.base, vp, plot, s);
      const bandPath = band.build();
      const line = Skia.PathBuilder.Make();
      traceLine(line, v, vp, plot, s);
      const linePath = line.build();
      const count = v.length;
      const sides: ['above' | 'below', string, string][] = [
        ['above', series.up, series.upFill],
        ['below', series.down, series.downFill],
      ];
      for (const [side, color, fillColor] of sides) {
        const clip = Skia.PathBuilder.Make();
        traceSide(clip, series.base, count, vp, plot, s, side);
        canvas.save();
        canvas.clipPath(clip.build(), ClipOp.Intersect, true);
        const paint = fill(fillColor);
        const top = plot.y;
        const bottom = plot.y + plot.height;
        paint.setShader(
          Skia.Shader.MakeLinearGradient(
            { x: 0, y: top },
            { x: 0, y: bottom },
            side === 'above'
              ? [Skia.Color(fillColor), faded(fillColor, 0.15)]
              : [faded(fillColor, 0.15), Skia.Color(fillColor)],
            null,
            TileMode.Clamp,
          ),
        );
        canvas.drawPath(bandPath, paint);
        canvas.drawPath(linePath, stroke(color, series.width ?? 2.2));
        canvas.restore();
      }
      if (series.baseLine) {
        const bl = series.baseLine;
        if (typeof series.base === 'number') {
          const y = yOf(series.base, s);
          canvas.drawLine(
            plot.x,
            y,
            plot.x + plot.width,
            y,
            stroke(bl.color, bl.width ?? 1, bl.dash),
          );
        } else {
          const b = Skia.PathBuilder.Make();
          traceLine(b, series.base, vp, plot, s, true);
          canvas.drawPath(b.build(), stroke(bl.color, bl.width ?? 1.2, bl.dash));
        }
      }
      return;
    }
    case 'candles': {
      const up = Skia.PathBuilder.Make();
      const down = Skia.PathBuilder.Make();
      traceCandles(
        up,
        down,
        series.open,
        series.high,
        series.low,
        series.close,
        vp,
        plot,
        s,
        frame.hairline ?? 1,
      );
      canvas.drawPath(up.build(), fill(series.up));
      canvas.drawPath(down.build(), fill(series.down));
      return;
    }
    case 'histogram': {
      if (series.classes && series.classColors) {
        const sinks = series.classColors.map(() => Skia.PathBuilder.Make());
        traceClassHistogram(sinks, series.values, series.classes, vp, plot, s, series.barWidth);
        sinks.forEach((p, k) => canvas.drawPath(p.build(), fill(series.classColors![k])));
        return;
      }
      const up = Skia.PathBuilder.Make();
      const down = Skia.PathBuilder.Make();
      const upSoft = series.upSoft ? Skia.PathBuilder.Make() : undefined;
      const downSoft = series.downSoft ? Skia.PathBuilder.Make() : undefined;
      traceHistogram(up, down, series.values, vp, plot, s, upSoft, downSoft);
      canvas.drawPath(up.build(), fill(series.up));
      canvas.drawPath(down.build(), fill(series.down));
      if (upSoft && series.upSoft) canvas.drawPath(upSoft.build(), fill(series.upSoft));
      if (downSoft && series.downSoft) canvas.drawPath(downSoft.build(), fill(series.downSoft));
      return;
    }
    case 'cloud': {
      const up = Skia.PathBuilder.Make();
      const down = Skia.PathBuilder.Make();
      traceCloud(up, down, series.a, series.b, vp, plot, s);
      canvas.drawPath(up.build(), fill(series.up));
      canvas.drawPath(down.build(), fill(series.down));
      return;
    }
  }
}

const readValues = seriesValues;

/** The colour of a series at point i (baseline: by side of its base). */
function colorAt(series: Series, i: number): string {
  'worklet';
  switch (series.kind) {
    case 'line': {
      if (!series.tones || !series.toneColors) return series.color;
      const t = series.tones[i];
      return series.toneColors[t === 1 ? 0 : t === -1 ? 1 : 2];
    }
    case 'area':
      return series.color;
    case 'baseline': {
      const base = typeof series.base === 'number' ? series.base : series.base[i];
      return series.values[i] >= base ? series.up : series.down;
    }
    case 'candles':
      return series.close[i] >= series.open[i] ? series.up : series.down;
    case 'histogram':
      if (series.classes && series.classColors) {
        return series.classColors[series.classes[i]] ?? series.up;
      }
      return series.values[i] >= 0 ? series.up : series.down;
    case 'cloud':
      return series.a[i] >= series.b[i] ? series.up : series.down;
  }
}

function lastFinite(values: readonly number[]): number {
  'worklet';
  for (let i = values.length - 1; i >= 0; i--) if (values[i] === values[i]) return i;
  return -1;
}

/**
 * Purchases and sales at their prices: a faint dashed line down the pane at the time, a dot at
 * the price and a tag ("A 10") above a purchase, below a sale.
 */
function drawTrades(
  canvas: SkCanvas,
  trades: readonly TradeMark[],
  frame: Frame,
  plot: Rect,
  s: PaneScale,
) {
  'worklet';
  const { theme, bold, vp } = frame;
  canvas.save();
  canvas.clipRect(Skia.XYWHRect(plot.x, plot.y, plot.width, plot.height), ClipOp.Intersect, true);
  for (const t of trades) {
    const x = xOf(t.index, vp, plot);
    if (x < plot.x - 40 || x > plot.x + plot.width + 40) continue;
    const y = yOf(t.price, s);
    const guide = stroke(t.color, 1, [2, 4]);
    guide.setAlphaf(0.55);
    canvas.drawLine(x, plot.y, x, plot.y + plot.height, guide);
    canvas.drawCircle(x, y, 6.5, fill(theme.surface));
    canvas.drawCircle(x, y, 4.5, fill(t.color));
    // The tag, with a short stem to the dot.
    const up = t.side === 'buy';
    const h = bold.getSize() + 7;
    const w = textWidth(bold, t.label) + 10;
    let cy = up ? y - 10 - h / 2 : y + 10 + h / 2;
    if (cy - h / 2 < plot.y) cy = y + 10 + h / 2;
    if (cy + h / 2 > plot.y + plot.height) cy = y - 10 - h / 2;
    const left = Math.max(plot.x + 2, Math.min(plot.x + plot.width - w - 2, x - w / 2));
    canvas.drawLine(x, y, x, cy, stroke(t.color, 1));
    canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(left, cy - h / 2, w, h), 4, 4), fill(t.color));
    canvas.drawText(
      t.label,
      left + 5,
      cy + bold.getSize() * 0.36,
      fill(textOn(t.color, theme)),
      bold,
    );
  }
  canvas.restore();
}

// ── The chart ─────────────────────────────────────────────────────────────────

function drawPane(canvas: SkCanvas, frame: Frame, pane: Pane, plot: Rect, isMain: boolean) {
  'worklet';
  const { theme, font, layout, model } = frame;
  const count = model.times.length;
  const s = paneScale(
    pane,
    frame.vp,
    count,
    plot.y,
    plot.height,
    isMain ? frame.padTop : 6,
    isMain ? frame.padBottom : 4,
    frame.zoom?.[pane.id] ?? 1,
    frame.shift?.[pane.id] ?? 0,
  );
  const axisX = layout.plotX + layout.plotWidth;

  // Grid and value labels.
  const ticks = valueTicks(pane, s, isMain ? 38 : 26);
  const gridPaint = stroke(theme.grid, 1);
  const textPaint = fill(theme.text);
  // Labels in boxes on the axis (last value, labelled lines) hide the tick labels they cover.
  const taken: number[] = [];
  const firstSeries = pane.series[0];
  if (pane.lastValue && firstSeries) {
    const vs = readValues(firstSeries);
    const i = lastFinite(vs);
    if (i >= 0) taken.push(Math.max(plot.y + 8, Math.min(plot.y + plot.height - 8, yOf(vs[i], s))));
  }
  for (const l of pane.lines ?? []) if (l.label) taken.push(yOf(l.value, s));
  if (isMain && firstSeries && frame.cross >= 0) {
    const v = readValues(firstSeries)[frame.cross];
    if (v === v) taken.push(yOf(v, s));
  }
  const room = font.getSize() + 3;
  for (const t of ticks) {
    if (t.y < plot.y + 2 || t.y > plot.y + plot.height - 2) continue;
    if (pane.grid !== false) canvas.drawLine(plot.x, t.y, axisX, t.y, gridPaint);
    let covered = false;
    for (const y of taken) if (Math.abs(y - t.y) < room) covered = true;
    if (!covered) canvas.drawText(t.label, axisX + 6, t.y + font.getSize() * 0.36, textPaint, font);
  }

  // Series, clipped to the pane.
  canvas.save();
  canvas.clipRect(
    Skia.XYWHRect(plot.x, plot.y - 2, plot.width, plot.height + 4),
    ClipOp.Intersect,
    true,
  );
  // Fills and bars first (behind the price and the lines), then everything else in order.
  const behind = (x: Series) => x.kind === 'cloud' || x.kind === 'histogram';
  pane.series.forEach((series, k) => {
    if (!behind(series) || (isMain && k === 0)) return;
    drawSeries(canvas, series, null, frame, plot, s);
  });
  pane.series.forEach((series, k) => {
    if (behind(series) && !(isMain && k === 0)) return;
    const values =
      isMain &&
      k === 0 &&
      (series.kind === 'line' || series.kind === 'area' || series.kind === 'baseline')
        ? morphed(series.values, frame, plot, s)
        : null;
    drawSeries(
      canvas,
      series,
      values,
      frame,
      plot,
      s,
      compareFactor(pane, series, frame.vp, count),
    );
  });
  for (const l of pane.lines ?? []) {
    const y = yOf(l.value, s);
    if (y >= plot.y && y <= plot.y + plot.height) {
      canvas.drawLine(
        plot.x,
        y,
        plot.x + plot.width,
        y,
        stroke(l.color, l.width ?? 1, l.dash ?? [4, 4]),
      );
    }
  }
  canvas.restore();

  // A lower pane's name, over its lines on a patch of the background.
  if (pane.title) {
    const w = font.measureText(pane.title).width;
    const h = font.getSize();
    canvas.drawRRect(
      Skia.RRectXY(Skia.XYWHRect(plot.x + 4, plot.y + 1, w + 8, h + 5), 4, 4),
      fill(theme.surface),
    );
    canvas.drawText(pane.title, plot.x + 8, plot.y + h + 2, textPaint, font);
  }

  const first = pane.series[0];
  if (!first) return s;
  const values = readValues(first);
  const morphing = !!frame.morph && frame.morph.t < 1;

  // Highest and lowest point of the window, labelled.
  if (pane.extremes && !morphing) {
    // Candles are read at their wicks: the highest high and the lowest low.
    const highs = first.kind === 'candles' ? first.high : values;
    const lows = first.kind === 'candles' ? first.low : values;
    const hi = extremesIn(highs, frame.vp)[0];
    const lo = extremesIn(lows, frame.vp)[1];
    const marks: [number, boolean][] = [
      [hi, true],
      [lo, false],
    ];
    for (const [i, high] of marks) {
      if (i < 0 || (high === false && lo === hi && highs === lows)) continue;
      const v = high ? highs[i] : lows[i];
      const x = xOf(i, frame.vp, plot);
      const y = yOf(v, s);
      // A stretched axis can push the point out of the pane.
      if (y < plot.y || y > plot.y + plot.height) continue;
      const text = `${high ? frame.highWord : frame.lowWord} ${labelOf(v, pane, s)} · ${frame.marks.short[i]}`;
      const w = textWidth(font, text) + 12;
      const ty = high ? y - 9 : y + 9 + font.getSize() * 0.7;
      let left = x - w / 2;
      left = Math.max(plot.x + 2, Math.min(plot.x + plot.width - w - 2, left));
      // A small triangle pointing at the value, then the words.
      const tri = Skia.PathBuilder.Make();
      const cy = ty - font.getSize() * 0.36;
      if (high)
        tri
          .moveTo(left, cy + 3)
          .lineTo(left + 7, cy + 3)
          .lineTo(left + 3.5, cy - 3)
          .close();
      else
        tri
          .moveTo(left, cy - 3)
          .lineTo(left + 7, cy - 3)
          .lineTo(left + 3.5, cy + 3)
          .close();
      const c = colorAt(first, i);
      canvas.drawPath(tri.build(), fill(c));
      canvas.drawText(text, left + 11, ty, fill(theme.crosshair), font);
      canvas.drawCircle(x, y, 3, fill(c));
    }
  }

  // Lines' labels and the last value on the axis.
  for (const l of pane.lines ?? []) {
    if (!l.label) continue;
    const y = yOf(l.value, s);
    if (y < plot.y || y > plot.y + plot.height) continue;
    pill(
      canvas,
      l.label,
      axisX + 2,
      y,
      l.color,
      textOn(l.color, theme),
      frame.bold,
      'left',
      axisX,
      layout.width,
    );
  }
  if (pane.lastValue) {
    const i = lastFinite(values);
    if (i >= 0) {
      const y = Math.max(plot.y + 8, Math.min(plot.y + plot.height - 8, yOf(values[i], s)));
      const c = colorAt(first, i);
      const ly = yOf(values[i], s);
      // The last price as a faint short-dashed line across the plot (TradingView's price line).
      if (ly >= plot.y && ly <= plot.y + plot.height && !morphing) {
        const paint = stroke(c, 1, [2, 3]);
        paint.setAlphaf(0.55);
        canvas.drawLine(plot.x, ly, plot.x + plot.width, ly, paint);
      }
      pill(
        canvas,
        labelOf(values[i], pane, s),
        axisX + 2,
        y,
        c,
        textOn(c, theme),
        frame.bold,
        'left',
        axisX,
        layout.width,
      );
      if (isMain && frame.note) {
        // Under the price; over it at the pane's foot.
        const h = font.getSize() + 8;
        const ny = y + h * 1.5 <= plot.y + plot.height + 4 ? y + h : y - h;
        pill(
          canvas,
          frame.note,
          axisX + 2,
          ny,
          c,
          textOn(c, theme),
          font,
          'left',
          axisX,
          layout.width,
        );
      }
    }
  }
  return s;
}

/** Draws everything. */
export function drawChart(canvas: SkCanvas, frame: Frame) {
  'worklet';
  const { model, layout, theme, font, bold } = frame;
  const count = model.times.length;
  if (count === 0 || layout.panes.length === 0) return;
  const main = layout.panes[0];
  const plotAll: Rect = {
    x: layout.plotX,
    y: main.y,
    width: layout.plotWidth,
    height:
      layout.panes[layout.panes.length - 1].y +
      layout.panes[layout.panes.length - 1].height -
      main.y,
  };

  // Time labels (and faint vertical grid).
  const ticks = pickTicks(frame.marks.weights, frame.vp, main, 64, 18);
  const textPaint = fill(theme.text);
  for (const i of ticks) {
    const x = xOf(i, frame.vp, main);
    if (frame.verticalGrid) {
      canvas.drawLine(x, plotAll.y, x, plotAll.y + plotAll.height, stroke(theme.grid, 1));
    }
    const label = frame.marks.labels[i];
    const w = textWidth(font, label);
    canvas.drawText(label, x - w / 2, layout.timeY + font.getSize() + 3, textPaint, font);
  }

  // Measurement band behind the series.
  const measuring = frame.rangeA >= 0 && frame.rangeB >= 0 && frame.rangeA !== frame.rangeB;
  if (measuring) {
    const xa = xOf(Math.min(frame.rangeA, frame.rangeB), frame.vp, main);
    const xb = xOf(Math.max(frame.rangeA, frame.rangeB), frame.vp, main);
    canvas.drawRect(
      Skia.XYWHRect(xa, plotAll.y, Math.max(1, xb - xa), plotAll.height),
      fill(theme.measureFill),
    );
    canvas.drawLine(xa, plotAll.y, xa, plotAll.y + plotAll.height, stroke(theme.measureLine, 1.2));
    canvas.drawLine(xb, plotAll.y, xb, plotAll.y + plotAll.height, stroke(theme.measureLine, 1.2));
  }

  const scales: PaneScale[] = [];
  model.panes.forEach((pane, k) => {
    scales.push(drawPane(canvas, frame, pane, layout.panes[k], k === 0));
  });

  // Grips on the gaps between panes: dragging one moves the border.
  if (frame.grips) {
    for (let k = 0; k + 1 < layout.panes.length; k++) {
      const top = layout.panes[k];
      const next = layout.panes[k + 1];
      const cy = (top.y + top.height + next.y) / 2;
      const cx = top.x + top.width / 2;
      const grip = fill(theme.crosshair);
      grip.setAlphaf(0.55);
      canvas.drawRRect(Skia.RRectXY(Skia.XYWHRect(cx - 16, cy - 1.5, 32, 3), 1.5, 1.5), grip);
    }
  }

  // Record badges.
  if (model.markers && model.markers.length > 0) {
    const slots = placeMarkers(model.markers, frame.vp, main, MARKER_GAP);
    const cy = layout.markerY + 10;
    for (const slot of slots) {
      // Badges at the very edge stay whole.
      const x = Math.max(main.x + 10, Math.min(main.x + main.width - 10, slot.x));
      canvas.drawCircle(x, cy, 7.5, fill(slot.color));
      if (slot.count > 1) canvas.drawCircle(x, cy, 9.5, stroke(slot.color, 1));
      const gw = textWidth(bold, slot.glyph);
      canvas.drawText(
        slot.glyph,
        x - gw / 2,
        cy + bold.getSize() * 0.36,
        fill(textOn(slot.color, theme)),
        bold,
      );
    }
  }

  const first = model.panes[0]?.series[0];
  const mainScale = scales[0];
  if (model.trades && model.trades.length > 0 && mainScale) {
    drawTrades(canvas, model.trades, frame, main, mainScale);
  }
  if (frame.drawings && mainScale) {
    drawDrawings(
      canvas,
      frame.drawings,
      model,
      main,
      mainScale,
      frame.vp,
      theme,
      font,
      bold,
      layout.plotX + layout.plotWidth,
      layout.width,
      layout.timeY,
    );
  }
  if (measuring && first && mainScale) {
    const values = readValues(first);
    const a = Math.min(frame.rangeA, frame.rangeB);
    const b = Math.max(frame.rangeA, frame.rangeB);
    const pa = { x: xOf(a, frame.vp, main), y: yOf(values[a], mainScale) };
    const pb = { x: xOf(b, frame.vp, main), y: yOf(values[b], mainScale) };
    canvas.drawLine(pa.x, pa.y, pb.x, pb.y, stroke(theme.measureLine, 1.4, [4, 4]));
    canvas.drawCircle(pa.x, pa.y, 4, fill(theme.measureLine));
    canvas.drawCircle(pb.x, pb.y, 4, fill(theme.measureLine));
  }

  // Crosshair on top.
  if (frame.cross >= 0 && frame.cross < count && first && mainScale) {
    const i = frame.cross;
    const x = xOf(i, frame.vp, main);
    const look = theme.cross;
    const dash = look
      ? stroke(look.color, look.width, look.dash ?? undefined)
      : stroke(theme.crosshair, 1, [3, 4]);
    canvas.drawLine(x, plotAll.y, x, plotAll.y + plotAll.height, dash);
    const values = readValues(first);
    const v = values[i];
    if (v === v) {
      const y = yOf(v, mainScale);
      canvas.drawLine(main.x, y, main.x + main.width, y, dash);
      const c = colorAt(first, i);
      const dot = look ? look.dot : 5;
      if (dot > 0) {
        canvas.drawCircle(x, y, dot + Math.max(1.5, dot * 0.55), fill(theme.surface));
        canvas.drawCircle(x, y, dot, fill(c));
      }
      pill(
        canvas,
        labelOf(v, model.panes[0], mainScale),
        layout.plotX + layout.plotWidth + 2,
        y,
        theme.pill,
        theme.pillText,
        bold,
        'left',
        layout.plotX + layout.plotWidth,
        layout.width,
      );
    }
    // Lower panes: their own value at the crosshair.
    model.panes.forEach((pane, k) => {
      if (k === 0 || !scales[k]) return;
      const series = pane.series[0];
      if (!series) return;
      const pv = readValues(series)[i];
      if (!(pv === pv)) return;
      const py = yOf(pv, scales[k]);
      const pdot = look ? Math.min(look.dot, 3.5) : 3.5;
      if (pdot > 0) canvas.drawCircle(x, py, pdot, fill(colorAt(series, i)));
      pill(
        canvas,
        labelOf(pv, pane, scales[k]),
        layout.plotX + layout.plotWidth + 2,
        py,
        theme.pill,
        theme.pillText,
        bold,
        'left',
        layout.plotX + layout.plotWidth,
        layout.width,
      );
    });
    pill(
      canvas,
      frame.marks.cross[i],
      x,
      layout.timeY + font.getSize() / 2 + 4,
      theme.pill,
      theme.pillText,
      bold,
      'center',
      0,
      layout.plotX + layout.plotWidth,
    );
  }
}
