/**
 * Tam ekran grafik ayarları: the value axis stretched by a finger, the crosshair's look, and
 * the purchases and sales drawn at their prices (docs/01-URUN-TASARIMI.md §6.17).
 */
import { describe, expect, it } from '@jest/globals';

import { crossPaint, DEFAULT_CROSSHAIR } from '../core/crosshair';
import { paneScale } from '../core/geometry';
import type { Pane } from '../core/types';
import { fullAssetModel, type FullPalette } from '../models/full';
import { dragGap, gapAt, layoutChart } from '../render/layout';

const pane: Pane = {
  id: 'p',
  weight: 1,
  series: [{ kind: 'line', id: 'l', values: [10, 20, 15, 30], color: '#fff' }],
  format: { kind: 'money', symbol: '₺' },
};

describe('value axis zoom', () => {
  it('stretches and squeezes the range about its middle', () => {
    const auto = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0);
    expect([auto.min, auto.max]).toEqual([10, 30]);
    const tall = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0, 0.5);
    expect(tall.min).toBeCloseTo(15, 9);
    expect(tall.max).toBeCloseTo(25, 9);
    const flat = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0, 2);
    expect(flat.min).toBeCloseTo(0, 9);
    expect(flat.max).toBeCloseTo(40, 9);
  });

  it('zooms a log scale in log space and ignores nonsense', () => {
    const log: Pane = {
      ...pane,
      scale: 'log',
      series: [{ kind: 'line', id: 'l', values: [10, 1000], color: '#fff' }],
    };
    const s = paneScale(log, { from: 0, to: 1 }, 2, 0, 100, 0, 0, 0.5);
    // log10 range 1..3, middle 2, half-width 0.5: 10^1.5 .. 10^2.5.
    expect(Math.log10(s.min)).toBeCloseTo(1.5, 9);
    expect(Math.log10(s.max)).toBeCloseTo(2.5, 9);
    const bad = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0, Number.NaN);
    expect([bad.min, bad.max]).toEqual([10, 30]);
  });
});

describe('crosshair look', () => {
  const colors = { auto: 'grey', palette: ['red', 'blue'] };

  it('defaults to a small dot on short dashes in the quiet colour', () => {
    const p = crossPaint(DEFAULT_CROSSHAIR, colors);
    expect(p).toEqual({ color: 'grey', width: 1, dash: [3, 4], dot: 2.5 });
  });

  it('turns the names into pixels', () => {
    expect(crossPaint({ line: 'solid', width: 'thin', dot: 'none', color: 1 }, colors)).toEqual({
      color: 'blue',
      width: 0.75,
      dash: null,
      dot: 0,
    });
    // Patterns grow with a thick line; an unknown colour falls back to the quiet one.
    const thick = crossPaint({ line: 'long', width: 'thick', dot: 'large', color: 9 }, colors);
    expect(thick.dash![0]).toBeCloseTo(12.8, 9);
    expect(thick.color).toBe('grey');
    expect(thick.dot).toBe(5.5);
  });
});

describe('trades on the asset chart', () => {
  const palette = {
    up: 'up',
    down: 'down',
    upFill: 'upFill',
    downFill: 'downFill',
    base: 'base',
    reference: 'ref',
    events: { deposit: 'd', withdraw: 'w', buy: 'buy', sell: 'sell', dividend: 'v', fee: 'f' },
    line: 'line',
    lineFill: 'lineFill',
    overlays: ['o1'],
    compare: ['c1'],
    goal: 'goal',
    cost: 'cost',
    signal: {
      blue: 'blue',
      red: 'red',
      green: 'green',
      yellow: 'yellow',
      orange: 'orange',
      purple: 'purple',
      aqua: 'aqua',
      olive: 'olive',
      maroon: 'maroon',
      ink: 'ink',
    },
    cloudUp: 'cloudUp',
    cloudDown: 'cloudDown',
  } satisfies FullPalette;
  // Ten weekdays from Monday 5 Jan 2026.
  const days = Array.from({ length: 10 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
    close: 100 + i,
  }));

  it("hides an indicator's name in the legend and its pane, keeping its values", () => {
    const many = Array.from({ length: 60 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, 5 + i)).toISOString().slice(0, 10),
      close: 100 + Math.sin(i / 4) * 5,
    }));
    const opts = { type: 'line', scale: 'linear', period: 'day', palette, symbol: '₺' } as const;
    const shown = fullAssetModel(many, { ...opts, indicators: [{ id: 'rsi' }] });
    const hidden = fullAssetModel(many, { ...opts, indicators: [{ id: 'rsi', hideName: true }] });
    expect(shown.model.panes[1].title).toBeTruthy();
    expect(hidden.model.panes[1].title).toBeUndefined();
    const item = hidden.legend.find((l) => l.choice?.id === 'rsi')!;
    expect(item.nameHidden).toBe(true);
    expect(item.read?.length).toBeGreaterThan(0);
  });

  it('puts each purchase and sale at its point and price, in its colour', () => {
    const f = fullAssetModel(days, {
      type: 'line',
      scale: 'linear',
      period: 'day',
      indicators: [],
      palette,
      symbol: '₺',
      cost: 103,
      trades: [
        { index: 2, price: 101.5, side: 'buy', label: 'A 10' },
        { index: 7, price: 107, side: 'sell', label: 'S 4' },
        { index: 4, price: 0, side: 'buy', label: 'A 1' },
      ],
    });
    expect(f.model.trades).toEqual([
      { index: 2, price: 101.5, side: 'buy', label: 'A 10', color: 'buy' },
      { index: 7, price: 107, side: 'sell', label: 'S 4', color: 'sell' },
    ]);
    // The cost line is the one a tap shows them with.
    expect(f.model.panes[0].lines?.[0]).toMatchObject({ id: 'cost', label: 'Maliyet' });
  });

  it('lands a trade on its weekly candle', () => {
    const f = fullAssetModel(days, {
      type: 'candles',
      scale: 'linear',
      period: 'week',
      indicators: [],
      palette,
      symbol: '₺',
      trades: [{ index: 8, price: 108, side: 'buy', label: 'A 2' }],
    });
    // Days 5–9 Jan are the first week, 12–14 the second.
    expect(f.model.trades?.[0].index).toBe(1);
    // With nothing to show, the model carries none.
    expect(
      fullAssetModel(days, {
        type: 'line',
        scale: 'linear',
        period: 'day',
        indicators: [],
        palette,
        symbol: '₺',
      }).model.trades,
    ).toBeUndefined();
  });
});

describe('dragging the gap between panes and the chart in free mode', () => {
  const model = {
    times: [0, 1, 2, 3],
    interval: 'day' as const,
    panes: [
      { ...pane, id: 'main', weight: 1 },
      { ...pane, id: 'rsi', weight: 0.25 },
    ],
  };
  const o = { axisWidth: 50, timeAxis: 20, markerLane: 0, paneGap: 10, top: 0 };

  it('finds the gap and moves only the two panes beside it, keeping both visible', () => {
    // 510 px: 20 for time, 10 the gap, 480 shared 1 : 0.25 → 384 and 96.
    const l = layoutChart(model, 300, 510, o);
    expect(l.panes[0].height).toBeCloseTo(384, 9);
    expect(gapAt(l, 389)).toBe(0);
    expect(gapAt(l, 300)).toBe(-1);
    const w = dragGap(model, l, {}, 0, -96);
    const after = layoutChart(model, 300, 510, o, w);
    expect(after.panes[0].height).toBeCloseTo(288, 9);
    expect(after.panes[1].height).toBeCloseTo(192, 9);
    // Too far: the lower pane keeps 36 px.
    const squeezed = layoutChart(model, 300, 510, o, dragGap(model, l, {}, 0, 500));
    expect(squeezed.panes[1].height).toBeCloseTo(36, 9);
  });

  it('moves the value range by a share of itself', () => {
    const s = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0, 1, 0.25);
    expect([s.min, s.max]).toEqual([15, 35]);
    const both = paneScale(pane, { from: 0, to: 3 }, 4, 0, 100, 0, 0, 0.5, -0.5);
    expect(both.min).toBeCloseTo(10, 9);
    expect(both.max).toBeCloseTo(20, 9);
  });
});
