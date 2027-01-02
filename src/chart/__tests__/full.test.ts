import { describe, expect, it } from '@jest/globals';

import type { HomeChart } from '@/data/view/chart';

import { atCandles, candleOf, periodKey, toCandles, weekOf } from '../core/candles';
import {
  compareFactor,
  isRelative,
  labelOf,
  paneScale,
  traceLine,
  valueTicks,
  type PathSink,
} from '../core/geometry';
import type { LineSeries, Pane } from '../core/types';
import {
  candlesAllowed,
  drawsBars,
  fullAssetModel,
  fullPortfolioModel,
  eventsOn,
  scalesFor,
  type FullPalette,
} from '../models/full';
import { priceSpan, sourceIndex, sourceRange, visibleRange } from '../models/fullReading';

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

const t = (d: string) => Date.parse(`${d}T09:00:00Z`);

describe('candles', () => {
  // Mon 1 Dec … Fri 12 Dec 2025 (two weeks), weekends left out.
  const days = [
    '2025-12-01',
    '2025-12-02',
    '2025-12-03',
    '2025-12-04',
    '2025-12-05',
    '2025-12-08',
    '2025-12-09',
    '2025-12-10',
    '2025-12-11',
    '2025-12-12',
  ];
  const close = [10, 12, 9, 11, 13, 14, 12, 15, 16, 15];

  it('groups days into ISO weeks and months', () => {
    expect(weekOf('2025-12-07')).toBe('2025-12-01'); // Sunday belongs to Monday's week
    expect(weekOf('2025-12-08')).toBe('2025-12-08');
    expect(weekOf('2026-01-01')).toBe('2025-12-29');
    expect(periodKey('2025-12-31', 'month')).toBe('2025-12');
  });

  it('a line becomes joined candles: each opens at the last close', () => {
    const c = toCandles({ days, times: days.map(t), close }, 'week');
    expect(c.open).toEqual([10, 13]); // the first opens at its first close
    expect(c.close).toEqual([13, 15]);
    expect(c.high).toEqual([13, 16]);
    expect(c.low).toEqual([9, 12]);
    expect(c.first).toEqual([0, 5]);
    expect(c.last).toEqual([4, 9]);
    expect(c.times).toEqual([t('2025-12-05'), t('2025-12-12')]);
    expect([c.fromDay[1], c.toDay[1]]).toEqual(['2025-12-08', '2025-12-12']);
    expect(candleOf(c, 7)).toBe(1);
    expect(candleOf(c, 99)).toBe(-1);
    expect(atCandles(c, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])).toEqual([4, 9]);
  });

  it('daily candles use the stored open, high and low; unknown ones fall back', () => {
    const c = toCandles(
      {
        days: days.slice(0, 3),
        times: days.slice(0, 3).map(t),
        close: [10, 12, 9],
        open: [9.5, undefined, 12.5],
        high: [10.4, undefined, 13],
        low: [9.2, undefined, NaN],
      },
      'day',
    );
    expect(c.open).toEqual([9.5, 10, 12.5]); // day 2 opens at day 1's close
    expect(c.high).toEqual([10.4, 12, 13]);
    expect(c.low).toEqual([9.2, 10, 9]); // low never above the open or the close
  });
});

describe('comparison lines and relative labels', () => {
  const main: LineSeries = { kind: 'line', id: 'm', values: [100, 110, 121], color: '#fff' };
  const bench: LineSeries = {
    kind: 'line',
    id: 'b',
    values: [40, 40, 50],
    color: '#f00',
    compare: true,
  };
  const pane: Pane = {
    id: 'p',
    weight: 1,
    format: { kind: 'percent' },
    relative: true,
    series: [main, bench],
  };

  it('starts where the first series starts at the window’s left edge', () => {
    expect(compareFactor(pane, bench, { from: 0, to: 2 }, 3)).toBeCloseTo(100 / 40, 12);
    // Moved one point: both start from point 1.
    expect(compareFactor(pane, bench, { from: 1, to: 2 }, 3)).toBeCloseTo(110 / 40, 12);
    expect(compareFactor(pane, main, { from: 0, to: 2 }, 3)).toBe(1);
    // The range covers the comparison as drawn (50 × 2,5 = 125 > 121).
    const s = paneScale(pane, { from: 0, to: 2 }, 3, 0, 100, 0, 0);
    expect(s.max).toBeCloseTo(125, 9);
    const { ops, sink } = recorder();
    traceLine(
      sink,
      bench.values,
      { from: 0, to: 2 },
      { x: 0, y: 0, width: 100, height: 100 },
      s,
      false,
      2.5,
    );
    expect(ops[0][2]).toBeCloseTo(100 - ((100 - s.min) / (s.max - s.min)) * 100, 9);
  });

  it('a relative pane writes changes from the window’s start, on linear and log scales', () => {
    expect(isRelative(pane)).toBe(true);
    const s = paneScale(pane, { from: 1, to: 2 }, 3, 0, 100, 0, 0);
    expect(s.pctBase).toBe(110);
    expect(labelOf(121, pane, s)).toBe('+%10,00');
    const ticks = valueTicks(pane, s, 30);
    expect(ticks.every((k) => k.label.includes('%'))).toBe(true);
    const log = { ...pane, scale: 'log' as const };
    const ls = paneScale(log, { from: 0, to: 2 }, 3, 0, 100, 0, 0);
    expect(ls.log).toBe(true);
    expect(labelOf(121, log, ls)).toBe('+%21,00');
    const plain: Pane = { ...pane, relative: false, format: { kind: 'money', symbol: '₺' } };
    expect(labelOf(121, plain, paneScale(plain, { from: 0, to: 2 }, 3, 0, 100, 0, 0))).toBe(
      '₺121,00',
    );
  });
});

const palette: FullPalette = {
  up: 'up',
  down: 'down',
  upFill: 'upFill',
  downFill: 'downFill',
  base: 'base',
  reference: 'ref',
  events: { deposit: 'd', withdraw: 'w', buy: 'b', sell: 's', dividend: 'v', fee: 'f' },
  line: 'line',
  lineFill: 'lineFill',
  overlays: ['o1', 'o2'],
  compare: ['c1', 'c2'],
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
};

function chart(): HomeChart {
  const days = ['2025-12-01', '2025-12-02', '2025-12-03', '2025-12-08', '2025-12-09'];
  const values = [1000, 1100, 2100, 2200, 2000];
  const netInvested = [1000, 1000, 2000, 2000, 2000];
  return {
    interval: 'day',
    times: days.map(t),
    days,
    values,
    netInvested,
    flows: [1000, 0, 1000, 0, 0],
    units: [1, 1.1, 1.15, 1.2, 1.1],
    peaks: [1, 1.1, 1.15, 1.2, 1.2],
    base: { value: 0, netInvested: 0, unit: 1 },
    inception: true,
    prev: null,
    changeRatio: 0.1,
    changeAmount: 0,
  };
}

describe('full-screen portfolio model', () => {
  it('Değer: the value against net invested, with a goal line; no candles', () => {
    const c = chart();
    expect(candlesAllowed(c, 'value')).toBe(false);
    expect(scalesFor('pnl')).toEqual(['linear']);
    const f = fullPortfolioModel(c, {
      mode: 'value',
      type: 'candles',
      scale: 'log',
      period: 'week',
      indicators: [],
      goal: 5000,
      palette,
    });
    expect(f.type).toBe('line');
    expect(f.scale).toBe('log');
    const main = f.model.panes[0];
    expect(main.series[0]).toMatchObject({ kind: 'baseline', base: c.netInvested });
    expect(main.lines?.[0]).toMatchObject({ id: 'goal', value: 5000, label: 'Hedef' });
    expect(f.legend.map((l) => l.name)).toEqual(['Net yatırılan']);
  });

  it('Getiri: weekly candles of the return index, comparisons and the fall from the peak', () => {
    const c = chart();
    const f = fullPortfolioModel(c, {
      mode: 'return',
      type: 'candles',
      scale: 'percent',
      period: 'week',
      indicators: [{ id: 'sma', params: { n: 2 } }, { id: 'drawdown' }],
      compare: [{ key: 'xu100', name: 'BIST 100', values: [10, 11, 12, 13, 14] }],
      palette,
      events: [{ index: 2, kind: 'deposit', items: [] }],
    });
    expect(f.type).toBe('candles');
    expect(f.scale).toBe('linear'); // percent is what Getiri always writes
    expect(f.model.times).toEqual([t('2025-12-03'), t('2025-12-09')]);
    const main = f.model.panes[0];
    expect(main.relative).toBe(true);
    expect(main.series[0]).toMatchObject({
      kind: 'candles',
      open: [1, 1.15],
      close: [1.15, 1.1],
      high: [1.15, 1.2],
      low: [1, 1.1],
    });
    const bench = main.series.find((s) => s.id === 'compare:xu100') as LineSeries;
    expect(bench).toMatchObject({ compare: true, values: [12, 14] });
    expect(main.series.find((s) => s.id.startsWith('sma'))).toBeTruthy();
    // The fall from the peak, from the index at each candle's close: 1,1 ÷ 1,2 − 1.
    const dd = f.model.panes[1];
    expect(dd.title).toBe('Zirveden düşüş');
    expect((dd.series[0] as { values: readonly number[] }).values[1]).toBeCloseTo(
      1.1 / 1.15 - 1,
      12,
    );
    expect(f.model.markers?.[0].index).toBe(0); // the deposit is inside the first candle
    // Lower panes carry their own title; every indicator is in the legend with its reading.
    expect(f.legend.map((l) => l.name)).toEqual(['Portföy', 'BIST 100', 'HO 2', 'Zirveden düşüş']);
    expect(f.legend[3].read?.[0].values).toEqual(
      f.model.panes[1].series[0].kind === 'baseline' ? f.model.panes[1].series[0].values : [],
    );
  });
});

describe('full-screen asset model', () => {
  const days = [
    { date: '2025-12-01', close: 10, open: 9.8, high: 10.2, low: 9.7 },
    { date: '2025-12-02', close: 11 },
    { date: '2025-12-03', close: 10.5, open: 11, high: 11.4, low: 10.1 },
  ];

  it('says so when there are too few days for an indicator', () => {
    const f = fullAssetModel(days, {
      type: 'line',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'sma', params: { length: 200 } }],
      palette,
      symbol: '₺',
    });
    expect(f.legend.find((l) => l.choice?.id === 'sma')?.note).toBe('Veri yetersiz');
  });

  it('draws values the screen computed (Ucuzluk) as named levels, with a note where none', () => {
    const f = fullAssetModel(days, {
      type: 'line',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'ucuzluk' }],
      palette,
      symbol: '₺',
      external: {
        ucuzluk: { byDate: new Map([['2025-12-02', 3]]), note: 'Yeterli bilgi yok' },
      },
    });
    const pane = f.model.panes[1];
    expect(pane).toMatchObject({ title: 'Ucuzluk', include: [0, 4] });
    expect(pane.format).toEqual({
      kind: 'level',
      names: ['Düşük', 'Orta', 'Yüksek', 'Çok yüksek'],
    });
    const col = pane.series[0];
    expect(col.kind).toBe('histogram');
    if (col.kind === 'histogram') expect(col.values).toEqual([NaN, 3, NaN]);
    const item = f.legend.find((l) => l.id === 'ucuzluk');
    expect(item?.note).toBe('Yeterli bilgi yok');
    // Without the screen's values the pane is empty, not an error.
    const none = fullAssetModel(days, {
      type: 'line',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'ucuzluk' }],
      palette,
      symbol: '₺',
    });
    const empty = none.model.panes[1].series[0];
    if (empty.kind === 'histogram') expect(empty.values.every((v) => Number.isNaN(v))).toBe(true);
  });

  it('levels: the indicator’s own, or the user’s values, line, labels and grid', () => {
    const base = { type: 'line' as const, scale: 'linear' as const, period: 'day' as const };
    const own = fullAssetModel(days, {
      ...base,
      indicators: [{ id: 'rsi', params: { n: 2 } }],
      palette,
      symbol: '₺',
    }).model.panes[1];
    expect(own.lines?.map((l) => l.value)).toEqual([70, 30]);
    expect(own.lines?.[0]).toMatchObject({ dash: [3, 4], width: 1, color: palette.base });
    expect(own.lines?.[0].label).toBeUndefined();
    expect(own.grid).toBeUndefined();
    const mine = fullAssetModel(days, {
      ...base,
      indicators: [
        {
          id: 'rsi',
          params: { n: 2 },
          look: {
            values: [80, 50, 20],
            dash: 'solid',
            width: 2.4,
            color: 'red',
            labels: true,
            grid: false,
          },
        },
      ],
      palette,
      symbol: '₺',
    }).model.panes[1];
    expect(mine.lines?.map((l) => l.value)).toEqual([80, 50, 20]);
    expect(mine.lines?.[0]).toMatchObject({
      dash: [],
      width: 2.4,
      color: palette.signal.red,
      label: '80',
    });
    expect(mine.grid).toBe(false);
    // The user's levels stay in view.
    expect(mine.include).toEqual(expect.arrayContaining([80, 50, 20]));
    // An empty list: no lines at all.
    const none = fullAssetModel(days, {
      ...base,
      indicators: [{ id: 'rsi', params: { n: 2 }, look: { values: [] } }],
      palette,
      symbol: '₺',
    }).model.panes[1];
    expect(none.lines).toEqual([]);
  });

  it('candles from the stored prices; a line coloured against the cost', () => {
    const f = fullAssetModel(days, {
      type: 'candles',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'rsi', params: { n: 2 } }],
      palette,
      symbol: '₺',
      cost: 10.4,
    });
    expect(f.model.panes[0].series[0]).toMatchObject({
      kind: 'candles',
      open: [9.8, 10, 11],
      high: [10.2, 11, 11.4],
      low: [9.7, 10, 10.1],
    });
    expect(f.model.panes[0].lines?.[0]).toMatchObject({ id: 'cost', value: 10.4 });
    expect(f.model.panes[1]).toMatchObject({ title: 'RSI 2', include: [0, 100] });
    const line = fullAssetModel(days, {
      ...{
        type: 'line',
        scale: 'log',
        period: 'day',
        indicators: [],
        palette,
        symbol: '$',
        cost: 10.4,
      },
    } as const);
    expect(line.model.panes[0].series[0]).toMatchObject({ kind: 'baseline', base: 10.4 });
    expect(line.model.panes[0].format).toEqual({ kind: 'money', symbol: '$' });
  });
  // Six hourly bars from 10:00 UTC: one 1 sa candle each; 4 sa groups 08–12, 12–16 (UTC).
  const H = 3_600_000;
  const t0 = Date.parse('2026-12-01T10:00:00Z');
  const bars = [10, 11, 12, 13, 14, 15].map((c, i) => ({
    t: t0 + i * H,
    open: c - 0.5,
    high: c + 1,
    low: c - 1,
    close: c,
  }));
  const opts = {
    type: 'candles',
    scale: 'linear',
    indicators: [],
    palette,
    symbol: '$',
    bars,
  } as const;

  it('hourly candles are the bars; four-hour ones group them in UTC blocks', () => {
    const h = fullAssetModel(days, { ...opts, period: 'hour' });
    expect(h.model.interval).toBe('intraday');
    expect(h.model.times).toEqual(bars.map((b) => b.t));
    expect(h.candles?.close).toEqual([10, 11, 12, 13, 14, 15]);
    const h4 = fullAssetModel(days, { ...opts, period: 'hour4' });
    expect(h4.candles).toMatchObject({
      open: [9.5, 11.5],
      high: [12, 16],
      low: [9, 11],
      close: [11, 15],
      first: [0, 2],
      last: [1, 5],
    });
  });

  it('without bars (a fund, no connection) an hourly choice falls back to day candles', () => {
    expect(drawsBars({ type: 'candles', period: 'hour', bars: [] })).toBe(false);
    expect(drawsBars({ type: 'line', period: 'hour', bars })).toBe(false);
    const f = fullAssetModel(days, { ...opts, period: 'hour4', bars: null });
    expect(f.model.interval).toBe('day');
    expect(f.candles?.period).toBe('day');
    expect(f.candles?.close).toEqual([10, 11, 10.5]);
  });
});

describe('full-screen reading', () => {
  const days = ['2025-12-01', '2025-12-02', '2025-12-03', '2025-12-08', '2025-12-09'];
  const close = [10, 11, 9, 12, 13];
  const candles = toCandles({ days, times: days.map(t), close }, 'week');
  const asCandles = { candles } as Parameters<typeof sourceRange>[0];
  const asLine = { candles: null } as Parameters<typeof sourceRange>[0];

  it('the window holds the points fully inside it', () => {
    expect(visibleRange({ from: -0.4, to: 3.6 }, 5)).toEqual([0, 3]);
    expect(visibleRange({ from: 1.2, to: 9 }, 5)).toEqual([2, 4]);
    expect(visibleRange({ from: 0, to: 1 }, 0)).toEqual([0, -1]);
  });

  it('a candle stands for its close, like the % axis', () => {
    expect(sourceRange(asLine, 3, 1)).toEqual([1, 3]);
    expect(sourceRange(asCandles, 0, 1)).toEqual([2, 4]);
    expect(sourceIndex(asCandles, 0)).toBe(2);
    expect(sourceIndex(asLine, 3)).toBe(3);
  });

  it('price span: change, highest and lowest between two days', () => {
    const span = priceSpan(close, 1, 3);
    expect(span).toMatchObject({ amount: 1, high: 12, low: 9 });
    expect(span?.ratio).toBeCloseTo(1 / 11, 12);
    expect(priceSpan(close, 3, 1)).toBeNull();
    const wicks = { high: [10.5, 11.5, 9.5, 12.8, 13.1], low: [9.5, 10.6, 8.7, 11.2, 12.4] };
    expect(priceSpan(close, 1, 3, wicks)).toMatchObject({ amount: 1, high: 12.8, low: 8.7 });
    // With candles the change starts at the first candle's close, its high and low at its start.
    expect(priceSpan(close, 1, 3, wicks, 0)).toMatchObject({ amount: 1, high: 12.8, low: 8.7 });
    expect(priceSpan(close, 3, 4, wicks, 2)).toMatchObject({ high: 13.1, low: 8.7 });
  });

  it('records of one kind inside one candle become one marker', () => {
    const item = (id: string) => ({ id }) as never;
    const moved = eventsOn({ pointOf: (i) => candleOf(candles, i) }, [
      { index: 0, kind: 'buy', items: [item('a')] },
      { index: 2, kind: 'buy', items: [item('b')] },
      { index: 2, kind: 'sell', items: [item('c')] },
      { index: 4, kind: 'buy', items: [item('d')] },
    ]);
    expect(moved.map((e) => [e.index, e.kind, e.items.length])).toEqual([
      [0, 'buy', 2],
      [0, 'sell', 1],
      [1, 'buy', 1],
    ]);
  });
});
