import { describe, expect, it } from '@jest/globals';

import {
  ALERT_PREFIX,
  anchorAt,
  channelOf,
  cleanDrawings,
  drawingWidth,
  flipped,
  hitBody,
  hitHandle,
  hitTest,
  HANDLE,
  indexOfTime,
  moved,
  newDrawing,
  positionMetrics,
  positionOutcome,
  segmentOf,
  timeOfIndex,
  trendChange,
  WATCH_MARK_ID,
  withHandle,
  xOfTime,
  yOfPrice,
  type DrawContext,
  type Drawing,
} from '../core/drawings';

const DAY = 86_400_000;
const T0 = Date.parse('2026-01-05T15:00:00Z');
// Five weekdays, a weekend, five more.
const times = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11].map((d) => T0 + d * DAY);

/** 10 points over 400 px; prices 100 (bottom, y 300) … 200 (top, y 0). */
const ctx = (log = false): DrawContext => ({
  times,
  vp: { from: 0, to: 9 },
  plot: { x: 0, y: 0, width: 360, height: 300 },
  s: { min: 100, max: 200, top: 0, height: 300, log, pctBase: 0 },
});

describe('drawings: time and price anchors', () => {
  it('a moment maps to its point, between points in between, and past the end by the usual step', () => {
    expect(indexOfTime(times, times[3])).toBe(3);
    expect(indexOfTime(times, times[4] + 1.5 * DAY)).toBeCloseTo(4.5, 9); // the weekend
    const step = (times[9] - times[0]) / 9;
    expect(indexOfTime(times, times[9] + 2 * step)).toBeCloseTo(11, 9);
    expect(indexOfTime(times, times[0] - step)).toBeCloseTo(-1, 9);
    for (const i of [-2, 0, 2.5, 4.5, 9, 12.25]) {
      expect(indexOfTime(times, timeOfIndex(times, i))).toBeCloseTo(i, 9);
    }
  });

  it('the same moment stays put when candles change (daily → two points a week)', () => {
    const weekly = [times[4], times[9]];
    // Wednesday of the first week is before the first weekly close.
    expect(indexOfTime(weekly, times[2])).toBeLessThan(0);
    expect(indexOfTime(weekly, times[7])).toBeCloseTo(5 / 7, 9); // Wed of week 2: 5 of 7 days on
  });

  it('the magnet takes the nearest open, high, low or close within reach', () => {
    const close = times.map((_, i) => 150 + i);
    const high = close.map((v) => v + 5);
    const prices = { close, high, low: close.map((v) => v - 5), open: close };
    const c = ctx();
    const x = xOfTime(times[2], c);
    // A finger a few pixels above the high of point 2 (157).
    const near = anchorAt(x + 6, yOfPrice(157, c) - 8, c, prices, true);
    expect(near).toEqual({ t: times[2], p: 157 });
    // Far from every price: the finger's own price.
    const far = anchorAt(x, yOfPrice(190, c), c, prices, true);
    expect(far.p).toBeCloseTo(190, 9);
    // Without the magnet the price is free.
    expect(anchorAt(x, yOfPrice(157, c) - 8, c, prices, false).p).toBeCloseTo(157 + 8 / 3, 9);
  });

  it('past the last point a finger lands on a whole future step', () => {
    const c = { ...ctx(), vp: { from: 0, to: 14 } };
    const x = (12 / 14) * 360;
    const a = anchorAt(x, 150, c, { close: [] }, true);
    expect(indexOfTime(times, a.t)).toBeCloseTo(12, 9);
  });
});

describe('drawings: shapes and touch', () => {
  const trend: Drawing = {
    id: 't',
    kind: 'trend',
    points: [
      { t: times[1], p: 120 },
      { t: times[5], p: 160 },
    ],
    color: 0,
    createdAt: 0,
  };

  it('a trend line runs between its ends, or on to the right edge', () => {
    const c = ctx();
    expect(segmentOf(trend.points[0], trend.points[1], false, c)).toEqual([40, 240, 200, 120]);
    const [, , x2, y2] = segmentOf(trend.points[0], trend.points[1], true, c);
    expect(x2).toBe(360);
    expect(y2).toBeCloseTo(0, 9); // 120 px up per 160 px → 240 − 240
    expect(trendChange(trend, times)).toEqual({ pct: 160 / 120 - 1, bars: 4 });
  });

  it('on a log scale the line is straight on screen (a constant rate)', () => {
    const c = ctx(true);
    const [x1, y1, x2, y2] = segmentOf(trend.points[0], trend.points[1], false, c);
    expect(y1).toBeCloseTo(300 * (1 - Math.log(1.2) / Math.log(2)), 9);
    expect(x2 - x1).toBe(160);
    expect(y2).toBeCloseTo(300 * (1 - Math.log(1.6) / Math.log(2)), 9);
  });

  it('handles win over lines, and the latest drawing is on top', () => {
    const c = ctx();
    expect(hitHandle(trend, 42, 236, c)).toBe(HANDLE.a);
    expect(hitHandle(trend, 120, 180, c)).toBe(-1);
    expect(hitBody(trend, 120, 186, c)).toBe(true); // 6 px off the line
    expect(hitBody(trend, 120, 210, c)).toBe(false);
    const level: Drawing = { ...trend, id: 'h', kind: 'hline', points: [{ t: 0, p: 140 }] };
    expect(hitTest([trend, level], '', 120, 180, c)).toEqual({ id: 'h', handle: -1 });
    expect(hitTest([trend, level], 't', 200, 122, c)).toEqual({ id: 't', handle: HANDLE.b });
  });

  it('a channel keeps its width along the base line and is touched inside', () => {
    const c = ctx();
    const ch: Drawing = {
      ...trend,
      id: 'c',
      kind: 'channel',
      points: [...trend.points, { t: times[3], p: 160 }],
    };
    const shape = channelOf(ch, c);
    // The base at point 3 is at 140 (y 180); the third point at 160 (y 120): 60 px above.
    expect(shape.offset).toBeCloseTo(-60, 9);
    expect(shape.other).toEqual([40, 180, 200, 60]);
    expect(shape.mid).toEqual({ x: 120, y: 120 });
    expect(hitBody(ch, 120, 150, c)).toBe(true);
    expect(hitBody(ch, 120, 260, c)).toBe(false);
  });

  it('dragging a body moves every point by whole steps and the same screen height', () => {
    const c = ctx();
    const m = moved(trend, trend, 80, -30, c); // 2 points right, 10 up
    expect(m.points.map((a) => indexOfTime(times, a.t))).toEqual([3, 7]);
    expect(m.points[0].p).toBeCloseTo(130, 9);
    expect(m.points[1].p).toBeCloseTo(170, 9);
  });
});

describe('drawings: long and short positions', () => {
  const long: Drawing = {
    id: 'l',
    kind: 'long',
    points: [
      { t: times[1], p: 150 },
      { t: times[8], p: 150 },
    ],
    target: 165,
    stop: 145,
    qty: 10,
    color: 0,
    createdAt: 0,
  };

  it('risk, reward, their ratio and the money at each level', () => {
    expect(positionMetrics(long)).toEqual({
      entry: 150,
      target: 165,
      stop: 145,
      reward: 15,
      risk: 5,
      ratio: 3,
      targetPct: 0.1,
      stopPct: -5 / 150,
      targetAmount: 150,
      stopAmount: -50,
    });
  });

  it('the first level reached after the entry candle decides it', () => {
    const close = [150, 150, 152, 158, 161, 166, 150, 150, 150, 150];
    const high = close.map((v) => v + 1);
    const low = close.map((v) => v - 1);
    expect(positionOutcome(long, times, { close, high, low })).toEqual({
      state: 'target',
      index: 5, // point 4's high (162) falls short; point 5's (167) reaches 165
      bars: 4, // points 2, 3, 4, 5
      openPct: 0,
    });
  });

  it('the stop, both in one candle, an open trade and one not started', () => {
    const close = [150, 150, 148, 144, 150, 150, 150, 150, 150, 150];
    expect(positionOutcome(long, times, { close })).toMatchObject({ state: 'stop', index: 3 });
    const wide = {
      close: times.map(() => 150),
      high: times.map(() => 170),
      low: times.map(() => 140),
    };
    expect(positionOutcome(long, times, wide)).toMatchObject({ state: 'both', index: 2 });
    const flat = { close: [150, 150, 151, 152, 153, 154, 155, 156, 157, 158] };
    const open = positionOutcome(long, times, flat);
    expect(open).toMatchObject({ state: 'open', index: 8, bars: 7 });
    expect(open.openPct).toBeCloseTo(157 / 150 - 1, 12);
    const later = {
      ...long,
      points: [
        { t: times[9] + DAY, p: 150 },
        { t: times[9] + 5 * DAY, p: 150 },
      ],
    };
    expect(positionOutcome(later, times, flat).state).toBe('waiting');
  });

  it('a short wins below and loses above', () => {
    const short: Drawing = { ...long, kind: 'short', target: 140, stop: 155 };
    expect(positionMetrics(short)).toMatchObject({ reward: 10, risk: 5, ratio: 2 });
    expect(
      positionOutcome(short, times, { close: [150, 150, 145, 139, 150, 150, 150, 150, 150, 150] }),
    ).toMatchObject({
      state: 'target',
      index: 3,
    });
  });

  it('handles keep the target and the stop on their own sides', () => {
    const at = (p: number) => ({ t: times[2], p });
    expect(withHandle(long, HANDLE.target, at(140)).target).toBeGreaterThan(150);
    expect(withHandle(long, HANDLE.stop, at(170)).stop).toBeLessThan(150);
    const e = withHandle(long, HANDLE.entry, at(152));
    expect(e).toMatchObject({ target: 167, stop: 147 });
    expect(e.points.map((a) => a.p)).toEqual([152, 152]);
    expect(withHandle(long, HANDLE.end, { t: times[9], p: 999 }).points[1]).toEqual({
      t: times[9],
      p: 150,
    });
  });

  it('a tapped position starts at a neutral 2 : 1 shape the user then moves', () => {
    const d = newDrawing('short', { t: times[2], p: 150 }, ctx(), 'n', 1, 5);
    expect(d.target).toBeCloseTo(150 - 12, 9);
    expect(d.stop).toBeCloseTo(150 + 6, 9);
    expect(indexOfTime(times, d.points[1].t)).toBeCloseTo(5, 9); // at least 3 points on
  });

  it('never starts a target or a stop below zero, however wide the window is', () => {
    // An entry far below the window's range (a coin that has since multiplied).
    for (const kind of ['long', 'short'] as const) {
      const d = newDrawing(kind, { t: times[2], p: 1 }, ctx(), 'n', 1, 5);
      expect(Math.min(d.target!, d.stop!)).toBeGreaterThan(0);
      expect(positionMetrics(d).ratio).toBeCloseTo(2, 9);
    }
  });

  it('flipping a position mirrors it around the entry and keeps its R/K', () => {
    const f = flipped(long);
    expect(f.kind).toBe('short');
    expect(f.target).toBeCloseTo(300 - long.target!, 9);
    expect(f.stop).toBeCloseTo(300 - long.stop!, 9);
    expect(positionMetrics(f).ratio).toBeCloseTo(positionMetrics(long).ratio!, 9);
    expect(flipped(f)).toMatchObject({ kind: 'long', target: long.target, stop: long.stop });
  });
});

describe('stored drawings', () => {
  it('keep good drawings and drop broken ones', () => {
    const good = {
      id: 'a',
      kind: 'trend',
      points: [
        { t: 1, p: 2 },
        { t: 3, p: 4 },
      ],
      color: 1,
      createdAt: 9,
    };
    const list = cleanDrawings([
      good,
      { ...good, id: 'b', kind: 'circle' },
      { ...good, id: 'c', points: [{ t: 1, p: 2 }] },
      {
        ...good,
        id: 'd',
        points: [
          { t: 1, p: 'x' },
          { t: 3, p: 4 },
        ],
      },
      {
        id: 'e',
        kind: 'long',
        points: [
          { t: 1, p: 10 },
          { t: 3, p: 10 },
        ],
        color: 0,
        createdAt: 0,
      },
      {
        id: 'f',
        kind: 'long',
        points: [
          { t: 1, p: 10 },
          { t: 3, p: 10 },
        ],
        target: 12,
        stop: 9,
        qty: -1,
        color: 7.6,
        extend: 'yes',
        createdAt: 0,
      },
      null,
      'x',
    ]);
    expect(list.map((d) => d.id)).toEqual(['a', 'f']);
    expect(list[1]).toEqual({
      id: 'f',
      kind: 'long',
      points: [
        { t: 1, p: 10 },
        { t: 3, p: 10 },
      ],
      target: 12,
      stop: 9,
      color: 7,
      createdAt: 0,
    });
    expect(cleanDrawings({})).toEqual([]);
  });

  it('keeps a chosen thickness and drops a made-up one', () => {
    const base = {
      id: 'w',
      kind: 'hline',
      points: [{ t: 1, p: 5 }],
      color: 0,
      createdAt: 0,
    };
    const [thick, odd, thin] = cleanDrawings([
      { ...base, width: 3 },
      { ...base, id: 'x', width: 9 },
      { ...base, id: 'y', width: 1 },
    ]);
    expect(thick.width).toBe(3);
    expect(odd.width).toBeUndefined();
    expect(thin.width).toBe(1);
    expect(drawingWidth({}, false)).toBe(1.7);
    expect(drawingWidth({ width: 1 }, false)).toBeLessThan(drawingWidth({}, false));
    expect(drawingWidth({ width: 3 }, true)).toBeGreaterThan(drawingWidth({ width: 3 }, false));
  });
});

describe('drawings: the watch mark (İzleme)', () => {
  const mark: Drawing = {
    id: WATCH_MARK_ID,
    kind: 'watch',
    points: [{ t: times[2] + DAY / 2, p: 150 }],
    color: 0,
    createdAt: times[2],
  };

  it('sits at its moment (between two days) and price, and is grabbed at its cross', () => {
    const c = ctx();
    const x = xOfTime(mark.points[0].t, c);
    expect(x).toBeCloseTo(100, 6); // 2.5 points of 9 over 360 px
    expect(yOfPrice(150, c)).toBeCloseTo(150, 6);
    expect(hitBody(mark, x + 5, 155, c)).toBe(true);
    expect(hitBody(mark, x + 40, 150, c)).toBe(false); // not a whole line, like a level
    expect(hitTest([mark], WATCH_MARK_ID, x, 150, c)).toEqual({ id: WATCH_MARK_ID, handle: 0 });
  });

  it('moves to where its handle is dropped, or by whole points when dragged', () => {
    const c = ctx();
    expect(withHandle(mark, 0, { t: times[6], p: 170 }).points).toEqual([{ t: times[6], p: 170 }]);
    const m = moved(mark, mark, 80, -30, c); // two points right, 10 up
    expect(indexOfTime(times, m.points[0].t)).toBeCloseTo(4.5, 6);
    expect(m.points[0].p).toBeCloseTo(160, 6);
  });

  it('is never kept with the drawings', () => {
    expect(cleanDrawings([mark])).toEqual([]);
  });
});

describe('drawings: a price alarm line', () => {
  const alarm: Drawing = {
    id: `${ALERT_PREFIX}a1`,
    kind: 'alert',
    points: [{ t: 0, p: 150 }],
    color: 1,
    createdAt: 0,
  };

  it('is grabbed anywhere along its level and moves up and down only', () => {
    const c = ctx();
    expect(hitBody(alarm, 20, 155, c)).toBe(true);
    expect(hitBody(alarm, 300, 150, c)).toBe(true);
    expect(hitBody(alarm, 20, 180, c)).toBe(false);
    expect(withHandle(alarm, HANDLE.level, { t: times[5], p: 170 }).points).toEqual([
      { t: 0, p: 170 },
    ]);
  });

  it('is never kept with the drawings', () => {
    expect(cleanDrawings([alarm])).toEqual([]);
  });
});
