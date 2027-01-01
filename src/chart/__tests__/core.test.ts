import { describe, expect, it } from '@jest/globals';

import {
  paneScale,
  traceBand,
  traceCandles,
  traceHistogram,
  traceLine,
  traceSide,
  valueTicks,
  yOf,
  extremesIn,
  type PathSink,
} from '../core/geometry';
import {
  bollinger,
  defaultParams,
  drawdown,
  ema,
  GROUPS,
  INDICATORS,
  rsi,
  sma,
} from '../core/indicators';
import { markersAt, placeMarkers } from '../core/markers';
import {
  formatMoneyTick,
  formatPercentTick,
  formatTick,
  formatValue,
  groupNumber,
  logTicks,
  niceStep,
  niceTicks,
  valueToY,
  yToValue,
} from '../core/scale';
import { annualPace, highLow, maxDrawdownIn, upDownSteps } from '../core/stats';
import { longDate, pickTicks, timeMarks, weekday, WEIGHT } from '../core/timeAxis';
import type { BaselineSeries, Marker, Pane, Rect } from '../core/types';
import {
  barSpacing,
  clampViewport,
  fitAll,
  indexAt,
  lastPoints,
  nearestIndex,
  panBy,
  visibleIndices,
  xOf,
  zoomAt,
  keepViewport,
  axisDragFactor,
} from '../core/viewport';

/** Records what a path builder would be told. */
function recorder() {
  const ops: (string | number)[][] = [];
  const sink: PathSink = {
    moveTo: (x, y) => ops.push(['M', x, y]),
    lineTo: (x, y) => ops.push(['L', x, y]),
    close: () => ops.push(['Z']),
    addRect: (r) => ops.push(['R', r.x, r.y, r.width, r.height]),
  };
  return { ops, sink };
}

const PLOT: Rect = { x: 0, y: 0, width: 100, height: 100 };
const day = (d: string, h = 9) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00Z`);

describe('scale', () => {
  it('picks round steps and ticks', () => {
    expect(niceStep(100, 4)).toBe(25);
    expect(niceStep(7, 4)).toBe(2);
    expect(niceStep(0, 4)).toBe(1);
    expect(niceTicks(0.1, 0.95, 4)).toEqual([0.25, 0.5, 0.75]);
    expect(niceTicks(990_000, 1_810_000, 4)).toEqual([1_000_000, 1_250_000, 1_500_000, 1_750_000]);
    expect(niceTicks(5, 5, 4)).toEqual([]);
    expect(logTicks(1, 1000, 4)).toEqual([1, 10, 100, 1000]);
    expect(logTicks(3, 40, 4)).toEqual([5, 10, 20]);
    expect(logTicks(1, 1e12, 4)).toEqual([1, 1000, 1e6, 1e9, 1e12]);
    expect(logTicks(11, 12, 4)).toEqual(niceTicks(11, 12, 4));
    expect(logTicks(10, 30, 4)).toEqual([10, 20]);
    expect(logTicks(0, 10, 4)).toEqual([]);
  });

  it('maps values to pixels and back, linear and log', () => {
    expect(valueToY(50, 0, 100, 10, 100, false)).toBe(60);
    expect(yToValue(60, 0, 100, 10, 100, false)).toBe(50);
    const y = valueToY(10, 1, 100, 0, 100, true);
    expect(y).toBeCloseTo(50, 9);
    expect(yToValue(y, 1, 100, 0, 100, true)).toBeCloseTo(10, 9);
  });

  it('writes Turkish axis labels with as many decimals as the step needs', () => {
    expect(groupNumber(1234567.891, 2)).toBe('1.234.567,89');
    expect(groupNumber(-0.004, 2)).toBe('0,00');
    expect(groupNumber(-12, 0)).toBe('-12');
    expect(formatMoneyTick(1_250_000, 250_000, '₺')).toBe('₺1,25 Mn');
    expect(formatMoneyTick(900_000, 100_000, '₺', 1_000_000)).toBe('₺0,9 Mn');
    expect(formatMoneyTick(850_000, 50_000, '₺')).toBe('₺850 B');
    expect(formatMoneyTick(1_740_500, 500, '₺')).toBe('₺1.740,5 B');
    expect(formatMoneyTick(-40_000, 20_000, '$', 400_000)).toBe('-$40 B');
    expect(formatMoneyTick(250, 50, '₺')).toBe('₺250');
    expect(formatMoneyTick(0.5, 0.25, '$')).toBe('$0,50');
    expect(formatPercentTick(0.2, 0.05)).toBe('+%20');
    expect(formatPercentTick(-0.025, 0.005)).toBe('-%2,5');
    expect(formatPercentTick(0, 0.05)).toBe('%0');
    expect(formatTick(12.5, 2.5, { kind: 'number' })).toBe('12,5');
    expect(formatTick(0.1, 0.05, { kind: 'percent' })).toBe('+%10');
    expect(formatValue(1_763_521.4, { kind: 'money', symbol: '₺' })).toBe('₺1.763.521');
    expect(formatValue(12_400_000, { kind: 'money', symbol: '₺' })).toBe('₺12,4 Mn');
    expect(formatValue(-0.5, { kind: 'money', symbol: '$' })).toBe('-$0,5000');
    expect(formatValue(42.5, { kind: 'money', symbol: '₺' })).toBe('₺42,50');
    expect(formatValue(0.000123, { kind: 'money', symbol: '$' })).toBe('$0,000123');
    expect(formatValue(0.299, { kind: 'percent' })).toBe('+%29,90');
    expect(formatValue(-1.234, { kind: 'percent' })).toBe('-%123,4');
    expect(formatValue(12.5, { kind: 'percent' })).toBe('+%1.250');
    expect(formatValue(0.1234, { kind: 'percent' })).toBe('+%12,34');
    expect(formatValue(NaN, { kind: 'percent' })).toBe('—');
    expect(formatValue(70.25, { kind: 'number' })).toBe('70,25');
    expect(formatValue(0.5, { kind: 'number', decimals: 1 })).toBe('0,5');
  });
});

describe('viewport', () => {
  it('dragging the time axis: right fits more candles in, left spreads them', () => {
    const plot = { x: 0, y: 0, width: 100, height: 100 };
    const limits = { count: 500, minSpan: 10, rightRoom: 0, edge: 0 };
    const vp = { from: 300, to: 400 };
    const span = (dx: number) => {
      const next = zoomAt(vp, 100, axisDragFactor(dx), plot, limits);
      return next.to - next.from;
    };
    expect(span(80)).toBeGreaterThan(100);
    expect(span(-80)).toBeLessThan(100);
    expect(span(0)).toBeCloseTo(100);
  });

  const limits = { count: 101, minSpan: 10, rightRoom: 5, edge: 0 };

  it('maps indices to pixels', () => {
    const vp = { from: 0, to: 100 };
    expect(xOf(50, vp, PLOT)).toBe(50);
    expect(indexAt(25, vp, PLOT)).toBe(25);
    expect(nearestIndex(-30, vp, PLOT, 101)).toBe(0);
    expect(nearestIndex(49.6, vp, PLOT, 101)).toBe(50);
    expect(nearestIndex(10, vp, PLOT, 0)).toBe(-1);
    expect(barSpacing(vp, PLOT)).toBe(1);
    expect(visibleIndices({ from: 10.5, to: 20.2 }, 101)).toEqual([9, 22]);
  });

  it('fits, zooms about the finger and pans inside the data', () => {
    expect(fitAll(limits)).toEqual({ from: 0, to: 100 });
    expect(fitAll({ ...limits, count: 1 })).toEqual({ from: -1, to: 1 });
    const zoomed = zoomAt({ from: 0, to: 100 }, 50, 2, PLOT, limits);
    expect(zoomed).toEqual({ from: 25, to: 75 });
    // Zooming in further than minSpan stops at minSpan.
    const deep = zoomAt(zoomed, 50, 100, PLOT, limits);
    expect(deep.to - deep.from).toBeCloseTo(10, 9);
    // Zooming out past everything shows everything.
    expect(zoomAt(zoomed, 50, 0.01, PLOT, limits)).toEqual({ from: 0, to: 100 });
    // A finger moving right shows earlier points; the window stops at the first one.
    expect(panBy({ from: 25, to: 75 }, 20, PLOT, limits)).toEqual({ from: 15, to: 65 });
    expect(panBy({ from: 25, to: 75 }, 200, PLOT, limits)).toEqual({ from: 0, to: 50 });
    // …and may run a little past the last one (right room).
    expect(panBy({ from: 25, to: 75 }, -200, PLOT, limits)).toEqual({ from: 55, to: 105 });
    expect(lastPoints(30, limits)).toEqual({ from: 70, to: 100 });
    expect(clampViewport({ from: -10, to: 500 }, limits)).toEqual({ from: 0, to: 100 });
  });

  it('keeps the same moment in view when older points arrive in front', () => {
    const t = (from: number, n: number) => Array.from({ length: n }, (_, i) => (from + i) * 10);
    const lim = (count: number) => ({ count, minSpan: 10, rightRoom: 0, edge: 0 });
    // 100 older points arrive in front: the window moves with them.
    expect(keepViewport({ from: 20, to: 60 }, t(100, 101), t(0, 201), lim(101), lim(201))).toEqual({
      from: 120,
      to: 160,
    });
    // At the end it stays at the end, however many points arrive.
    expect(keepViewport({ from: 60, to: 100 }, t(100, 101), t(0, 202), lim(101), lim(202))).toEqual(
      { from: 161, to: 201 },
    );
    // The same series with one more point, looking back: nothing moves.
    expect(keepViewport({ from: 20, to: 60 }, t(0, 101), t(0, 102), lim(101), lim(102))).toEqual({
      from: 20,
      to: 60,
    });
  });
});

describe('geometry', () => {
  const pane: Pane = {
    id: 'p',
    weight: 1,
    series: [{ kind: 'line', id: 'l', values: [10, 20, 15, 30], color: '#fff' }],
    format: { kind: 'money', symbol: '₺' },
  };

  it('fits the value range to the window, with room for labels', () => {
    const s = paneScale(pane, { from: 0, to: 3 }, 4, 0, 120, 10, 10);
    // 20 units over 100 usable pixels: 10 px = 2 units each side.
    expect(s.min).toBeCloseTo(8, 9);
    expect(s.max).toBeCloseTo(32, 9);
    expect(yOf(30, s)).toBeCloseTo(10, 9);
    // A baseline base is included unless it would squash the line (soft).
    const withBase: Pane = {
      ...pane,
      series: [
        {
          kind: 'baseline',
          id: 'b',
          values: [100, 101, 102],
          base: 0,
          up: 'g',
          down: 'r',
          upFill: 'g',
          downFill: 'r',
        },
      ],
    };
    expect(paneScale(withBase, { from: 0, to: 2 }, 3, 0, 100, 0, 0).min).toBe(0);
    expect(
      paneScale({ ...withBase, softBase: true }, { from: 0, to: 2 }, 3, 0, 100, 0, 0).min,
    ).toBe(100);
    // Variable bases, candles and histograms all count.
    const stepBase: Pane = {
      ...withBase,
      series: [{ ...(withBase.series[0] as BaselineSeries), base: [99, 99, 98] }],
    };
    expect(paneScale(stepBase, { from: 0, to: 2 }, 3, 0, 100, 0, 0).min).toBe(98);
    const candles: Pane = {
      ...pane,
      series: [
        {
          kind: 'candles',
          id: 'c',
          open: [5],
          high: [9],
          low: [1],
          close: [6],
          up: 'g',
          down: 'r',
        },
      ],
    };
    const cs = paneScale(candles, { from: -0.5, to: 0.5 }, 1, 0, 100, 0, 0);
    expect([cs.min, cs.max]).toEqual([1, 9]);
    const hist: Pane = {
      ...pane,
      series: [{ kind: 'histogram', id: 'h', values: [3, 4], up: 'g', down: 'r' }],
    };
    expect(paneScale(hist, { from: 0, to: 1 }, 2, 0, 100, 0, 0).min).toBe(0);
    // Near horizontal lines join; a flat series still gets a range.
    const flat: Pane = {
      ...pane,
      series: [{ kind: 'line', id: 'l', values: [50, 50], color: '#fff' }],
      lines: [{ id: 'far', value: 5000, color: '#fff' }],
      include: [49],
    };
    const fs = paneScale(flat, { from: 0, to: 1 }, 2, 0, 100, 0, 0);
    expect(fs.min).toBe(49);
    expect(fs.max).toBeLessThan(100);
    // Nothing to show: 0–1.
    const empty = paneScale({ ...pane, series: [] }, { from: 0, to: 1 }, 0, 0, 100, 0, 0);
    expect([empty.min, empty.max]).toEqual([0, 1]);
  });

  it('writes value ticks, also in percent and log modes', () => {
    const s = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0);
    const ticks = valueTicks(pane, s, 30);
    expect(ticks.map((t) => t.label)).toEqual(['₺10', '₺20', '₺30']);
    const pct: Pane = { ...pane, scale: 'percent' };
    const ps = paneScale(pct, { from: 0, to: 3 }, 4, 0, 100, 0, 0);
    expect(ps.pctBase).toBe(10);
    expect(valueTicks(pct, ps, 30).map((t) => t.label)).toEqual(['%0', '+%100', '+%200']);
    const log: Pane = {
      ...pane,
      scale: 'log',
      series: [{ kind: 'line', id: 'l', values: [1, 1000], color: '' }],
    };
    const ls = paneScale(log, { from: 0, to: 1 }, 2, 0, 100, 0, 0);
    expect(ls.log).toBe(true);
    expect(valueTicks(log, ls, 30).length).toBeGreaterThan(1);
  });

  it('traces every point of a short line, and breaks it at gaps', () => {
    const s = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0);
    const { ops, sink } = recorder();
    const [x0, x1] = traceLine(sink, [10, 20, NaN, 30], { from: 0, to: 3 }, PLOT, s);
    expect(ops.map((o) => o[0])).toEqual(['M', 'L', 'M']);
    expect([x0, x1]).toEqual([0, 100]);
    const none = recorder();
    expect(traceLine(none.sink, [NaN], { from: 0, to: 3 }, PLOT, s)[0]).toBeNaN();
  });

  it('keeps every peak and dip when there are more points than pixels (M4)', () => {
    const values = Array.from(
      { length: 2000 },
      (_, i) => Math.sin(i / 7) * 100 + (i === 1234 ? 900 : 0),
    );
    const s = paneScale(
      { ...pane, series: [{ kind: 'line', id: 'l', values, color: '' }] },
      { from: 0, to: 1999 },
      2000,
      0,
      100,
      0,
      0,
    );
    const { ops, sink } = recorder();
    traceLine(sink, values, { from: 0, to: 1999 }, PLOT, s);
    expect(ops.length).toBeLessThanOrEqual(4 * 101);
    const ys = ops.map((o) => o[2] as number);
    expect(Math.min(...ys)).toBeCloseTo(yOf(Math.max(...values), s), 6);
    expect(Math.max(...ys)).toBeCloseTo(yOf(Math.min(...values), s), 6);
  });

  it('traces step lines, bands between a line and its base, and the sides of a base', () => {
    const s = { min: 0, max: 100, top: 0, height: 100, log: false, pctBase: 0 };
    const step = recorder();
    traceLine(
      step.sink,
      [10, 10, 30, 30],
      { from: 0, to: 3 },
      { x: 0, y: 0, width: 90, height: 100 },
      s,
      true,
    );
    expect(step.ops).toEqual([
      ['M', 0, 90],
      ['L', 60, 90],
      ['L', 60, 70],
      ['L', 90, 70],
    ]);
    const band = recorder();
    traceBand(band.sink, [50, 60], [40, 40], { from: 0, to: 1 }, PLOT, s);
    expect(band.ops.at(-1)).toEqual(['Z']);
    expect(band.ops).toContainEqual(['L', 0, 60]);
    const flatBand = recorder();
    traceBand(flatBand.sink, [50, 60], 0, { from: 0, to: 1 }, PLOT, s);
    expect(flatBand.ops).toContainEqual(['L', 0, 100]);
    const emptyBand = recorder();
    traceBand(emptyBand.sink, [NaN, NaN], 0, { from: 0, to: 1 }, PLOT, s);
    expect(emptyBand.ops).toEqual([]);
    const above = recorder();
    traceSide(above.sink, [40, 40, 50], 3, { from: 0, to: 2 }, PLOT, s, 'above');
    expect(above.ops[0]).toEqual(['M', -50, 60]);
    expect(above.ops).toContainEqual(['L', 150, -1e5]);
    const below = recorder();
    traceSide(below.sink, 10, 3, { from: 0, to: 2 }, PLOT, s, 'below');
    expect(below.ops).toContainEqual(['L', 150, 1e5]);
    const none = recorder();
    traceSide(none.sink, [NaN, NaN], 2, { from: 0, to: 1 }, PLOT, s, 'below');
    expect(none.ops).toEqual([]);
  });

  it('draws candles and histogram bars by colour', () => {
    const s = { min: 0, max: 100, top: 0, height: 100, log: false, pctBase: 0 };
    const up = recorder();
    const down = recorder();
    traceCandles(
      up.sink,
      down.sink,
      [10, 50],
      [60, 70],
      [5, 20],
      [50, 30],
      { from: -0.5, to: 1.5 },
      PLOT,
      s,
    );
    expect(up.ops).toHaveLength(2); // wick + body
    expect(down.ops).toHaveLength(2);
    const thin = recorder();
    const values = Array.from({ length: 500 }, (_, i) => i + 1);
    traceCandles(
      thin.sink,
      thin.sink,
      values,
      values,
      values,
      values,
      { from: 0, to: 499 },
      PLOT,
      s,
    );
    expect(thin.ops.every((o) => o[0] === 'R')).toBe(true);
    // 2 units a candle: too narrow at one pixel per unit (one bar each), but on a 3× screen
    // there is room for a one-pixel wick and a body around it.
    const dense = { from: 0, to: 49 }; // 100 wide, 50 candles
    const flat = recorder();
    traceCandles(flat.sink, flat.sink, values, values, values, values, dense, PLOT, s, 1);
    const sharp = recorder();
    traceCandles(sharp.sink, sharp.sink, values, values, values, values, dense, PLOT, s, 1 / 3);
    expect(sharp.ops.length).toBeGreaterThan(flat.ops.length);
    const hu = recorder();
    const hd = recorder();
    traceHistogram(hu.sink, hd.sink, [5, -5, 0, NaN], { from: 0, to: 3 }, PLOT, {
      ...s,
      min: -10,
      max: 10,
    });
    expect(hu.ops).toHaveLength(1);
    expect(hd.ops).toHaveLength(1);
  });

  it('finds the visible extremes', () => {
    expect(extremesIn([3, 9, NaN, 1, 5], { from: 0, to: 4 })).toEqual([1, 3]);
    expect(extremesIn([3, 9, 1], { from: 1.5, to: 2 })).toEqual([2, 2]);
    expect(extremesIn([], { from: 0, to: 1 })).toEqual([-1, -1]);
  });
});

describe('time axis', () => {
  it('weighs boundaries and labels them in Turkish', () => {
    const times = ['2025-12-31', '2026-01-01', '2026-01-02', '2026-01-05', '2026-02-01'].map((d) =>
      day(d),
    );
    const m = timeMarks(times, 'day');
    expect(m.weights).toEqual([WEIGHT.year, WEIGHT.year, WEIGHT.day, WEIGHT.week, WEIGHT.month]);
    expect(m.labels).toEqual(['2025', '2026', '2 Oca', '5 Oca', 'Şub']);
    expect(m.cross[3]).toBe('5 Oca 2026');
    const intraTimes = [
      Date.parse('2026-12-18T07:00:00Z'),
      Date.parse('2026-12-18T07:30:00Z'),
      Date.parse('2026-12-18T07:45:00Z'),
      Date.parse('2026-12-18T07:50:00Z'),
      Date.parse('2026-12-18T08:05:00Z'),
      Date.parse('2026-12-19T07:00:00Z'),
    ];
    const intra = timeMarks(intraTimes, 'intraday');
    expect(intra.weights).toEqual([
      WEIGHT.year,
      WEIGHT.halfHour,
      WEIGHT.quarter,
      WEIGHT.minute,
      WEIGHT.hour,
      WEIGHT.day,
    ]);
    expect(intra.labels).toEqual(['18 Ara', '10:30', '10:45', '10:50', '11:05', '19 Ara']);
    expect(intra.cross[1]).toBe('18 Ara 10:30');
    // Over several days the label next to a value says the day too; inside one day, the clock.
    expect(intra.short[1]).toBe('18 Ara 10:30');
    expect(timeMarks(intraTimes.slice(0, 5), 'intraday').short[1]).toBe('10:30');
    expect(longDate(day('2026-09-08'), 'day')).toBe('8 Eylül 2026 Salı');
    expect(longDate(Date.parse('2026-12-18T12:35:00Z'), 'intraday')).toBe(
      '18 Aralık 2026 Cuma 15:35',
    );
    expect(weekday(day('2026-12-21'))).toBe('Pzt');
  });

  it('labels the heaviest boundaries first, keeping them apart', () => {
    const weights = [60, 0, 0, 40, 0, 0, 0, 0, 40, 50, 0, 0, 30];
    const ticks = pickTicks(
      weights,
      { from: 0, to: 12 },
      { x: 0, y: 0, width: 120, height: 10 },
      25,
      5,
    );
    // The year label at the very edge is skipped; the month wins over the nearby week.
    expect(ticks).toEqual([3, 9]);
    expect(
      pickTicks(weights, { from: 0, to: 12 }, { x: 0, y: 0, width: 120, height: 10 }, 5, 0),
    ).toEqual([0, 3, 8, 9, 12]);
  });
});

describe('indicators', () => {
  it('averages, smooths and measures falls', () => {
    expect(sma([1, 2, 3, 4, NaN, 6, 7], 2)).toEqual([NaN, 1.5, 2.5, 3.5, NaN, NaN, 6.5]);
    const e = ema([1, 2, 3, 4, 5], 2);
    expect(e[0]).toBeNaN();
    expect(e[1]).toBe(1.5);
    expect(e[2]).toBeCloseTo(3 * (2 / 3) + 1.5 / 3, 12);
    expect(ema([1, NaN, 3], 1)).toEqual([1, NaN, 3]);
    expect(drawdown([100, 120, 90, NaN, 130])).toEqual([0, 0, -0.25, NaN, 0]);
    expect(drawdown([0, 0])).toEqual([0, 0]);
    const b = bollinger([1, 1, 1, 3], 2, 2);
    expect(b.mid[3]).toBe(2);
    expect(b.upper[3]).toBe(4);
    expect(b.lower[3]).toBe(0);
    const r = rsi([1, 2, 3, 2, 3, 4, 5, 4], 3);
    expect(r[2]).toBeNaN();
    expect(r[3]).toBeCloseTo(100 - 100 / (1 + 2 / 3 / (1 / 3)), 9);
    expect(rsi([1, 2, 3, 4], 2)[3]).toBe(100);
  });

  it('lists every indicator with working defaults', () => {
    for (const def of Object.values(INDICATORS)) {
      expect(GROUPS.some((g) => g.key === def.group)).toBe(true);
      // Values the screen computes (Ucuzluk) are tested with their own module.
      if (def.external) continue;
      const close = Array.from({ length: 120 }, (_, i) => 100 + Math.sin(i / 4) * 5 + i * 0.1);
      const out = def.compute(
        {
          open: close.map((c, i) => (i ? close[i - 1] : c)),
          high: close.map((c) => c * 1.01),
          low: close.map((c) => c * 0.99),
          close,
        },
        defaultParams(def.id),
      );
      expect(out.length).toBeGreaterThan(0);
      for (const o of out) expect(o.values.length).toBeGreaterThanOrEqual(120);
      // Every indicator has numbers by the end of 120 bars (SuperTrend draws one side,
      // Ichimoku's lagging span stops 25 bars early).
      expect(out.some((o) => Number.isFinite(o.values[119]))).toBe(true);
      expect(GROUPS.some((g) => g.key === def.group)).toBe(true);
      expect(def.short(defaultParams(def.id)).length).toBeGreaterThan(0);
      expect(def.about.length).toBeGreaterThan(10);
    }
    expect(defaultParams('nope')).toEqual({});
  });
});

describe('stats', () => {
  it('reads highs, lows, falls and rising steps', () => {
    expect(highLow([5, 9, NaN, 2], 0, 3)).toEqual({ hi: 1, lo: 3 });
    expect(highLow([], 0, 3)).toEqual({ hi: -1, lo: -1 });
    expect(maxDrawdownIn([100, 120, 90, 110, 60, 130], 0, 5)).toEqual({
      depth: -0.5,
      peak: 1,
      trough: 4,
    });
    expect(maxDrawdownIn([1, 2, 3], 0, 2).depth).toBe(0);
    expect(upDownSteps([1, 2, 2, 1, NaN, 3], 0, 5)).toEqual({ up: 1, down: 1 });
    expect(annualPace(0.1, 60)).toBeNull();
    expect(annualPace(0.1, 365)).toBeCloseTo(0.1, 12);
    expect(annualPace(-1, 365)).toBeNull();
  });
});

describe('markers', () => {
  const markers: Marker[] = [
    { id: 'a', index: 10, glyph: '+', color: 'b', priority: 1 },
    { id: 'b', index: 11, glyph: 'A', color: 'g', priority: 3 },
    { id: 'c', index: 60, glyph: 'T', color: 'p', priority: 2 },
    { id: 'd', index: 500, glyph: 'S', color: 'r', priority: 3 },
  ];
  it('merges markers closer than a badge and finds them by tap', () => {
    const slots = placeMarkers(markers, { from: 0, to: 100 }, PLOT, 8);
    expect(slots.map((s) => [s.glyph, s.count])).toEqual([
      ['A', 2],
      ['T', 1],
    ]);
    expect(markersAt(markers, 10.5, { from: 0, to: 100 }, PLOT, 8).map((m) => m.id)).toEqual([
      'a',
      'b',
    ]);
    expect(markersAt(markers, 90, { from: 0, to: 100 }, PLOT, 8)).toEqual([]);
  });
});
