/**
 * Full-screen chart models (docs/02-HESAPLAMA-MOTORU.md §18.9): the portfolio or one asset as
 * a line, an area or candles, with indicators, comparisons and a goal line. The screen only
 * chooses; everything drawn comes from here, so tests see exactly the same picture.
 */
import type { Bar, DailyClose } from '@/data/market/types';
import { trDay } from '@/domain';
import {
  dayTime,
  modeValues,
  type ChartEvent,
  type ChartMode,
  type HomeChart,
} from '@/data/view/chart';

import {
  atCandles,
  candleOf,
  isIntradayPeriod,
  toCandles,
  type CandlePeriod,
  type Candles,
} from '../core/candles';
import { defaultParams, INDICATORS } from '../core/indicators';
import type {
  ChartModel,
  HorizontalLine,
  LineSeries,
  Pane,
  ScaleMode,
  Series,
  ValueFormat,
} from '../core/types';
import { eventMarkers, type PortfolioPalette } from './portfolio';

export type ChartType = 'line' | 'area' | 'candles';

export interface IndicatorChoice {
  id: string;
  params?: Record<string, number>;
}

export interface FullPalette extends PortfolioPalette {
  /** A line without a base (a return index, a price). */
  line: string;
  lineFill: string;
  /** Indicator lines, in order. */
  overlays: readonly string[];
  /** Comparison lines, in order. */
  compare: readonly string[];
  goal: string;
  /** Cost line on an asset. */
  cost: string;
}

/** A comparison series on the chart's points (a benchmark's closes). */
export interface CompareInput {
  key: string;
  name: string;
  values: readonly number[];
}

export interface LegendItem {
  id: string;
  name: string;
  color: string;
  dash?: boolean;
}

export interface FullChart {
  model: ChartModel;
  /** What is actually drawn (candles need daily points and a flow-free line). */
  type: ChartType;
  scale: ScaleMode;
  /** Candles, when drawn as candles: model point k is candle k. */
  candles: Candles | null;
  legend: LegendItem[];
}

/** Candles of the portfolio's value would show deposits as moves: only K/Z and Getiri. */
export function candlesAllowed(c: HomeChart, mode: ChartMode): boolean {
  return mode !== 'value' && c.interval === 'day' && c.times.length > 1;
}

/** The scales a mode offers (K/Z crosses zero: no log, no percent). */
export function scalesFor(mode: ChartMode): ScaleMode[] {
  return mode === 'pnl'
    ? ['linear']
    : mode === 'return'
      ? ['linear', 'log']
      : ['linear', 'log', 'percent'];
}

interface Grid {
  times: number[];
  /** A series of the chart's points on the drawn points. */
  at: (values: readonly number[]) => number[];
  candles: Candles | null;
  /** Drawn point of a chart point. */
  pointOf: (i: number) => number;
}

function gridFor(
  days: readonly string[],
  times: readonly number[],
  close: readonly number[],
  candles: boolean,
  period: CandlePeriod,
  ohlc?: Pick<Parameters<typeof toCandles>[0], 'open' | 'high' | 'low'>,
): Grid {
  if (!candles) {
    return { times: [...times], at: (v) => [...v], candles: null, pointOf: (i) => i };
  }
  const c = toCandles({ days, times, close, ...ohlc }, period);
  return { times: c.times, at: (v) => atCandles(c, v), candles: c, pointOf: (i) => candleOf(c, i) };
}

/** Indicators over the drawn line; lower panes for those that need their own scale. */
/**
 * Events moved onto the drawn points. With candles, the same kind of event on several days of
 * one candle becomes one marker holding all their records.
 */
export function eventsOn(grid: Pick<Grid, 'pointOf'>, events: readonly ChartEvent[]): ChartEvent[] {
  const out: ChartEvent[] = [];
  const seen = new Map<string, ChartEvent>();
  for (const e of events) {
    const index = grid.pointOf(e.index);
    if (index < 0) continue;
    const key = `${index}:${e.kind}`;
    const same = seen.get(key);
    if (same) {
      same.items = [...same.items, ...e.items];
      continue;
    }
    const moved = { ...e, index };
    seen.set(key, moved);
    out.push(moved);
  }
  return out;
}

/** Drawn point of a chart point (-1 when it is not drawn). */
export const pointOf = (full: Pick<FullChart, 'candles'>, i: number) =>
  full.candles ? candleOf(full.candles, i) : i;

function addIndicators(
  main: Pane,
  panes: Pane[],
  legend: LegendItem[],
  choices: readonly IndicatorChoice[],
  source: (id: string) => number[],
  palette: FullPalette,
) {
  let colorIndex = 0;
  for (const choice of choices) {
    const def = INDICATORS[choice.id];
    if (!def) continue;
    const params = { ...defaultParams(def.id), ...choice.params };
    const outputs = def.compute(source(def.id), params);
    const name = def.short(params);
    const key = `${def.id}:${Object.values(params).join(',')}`;
    if (def.place === 'main') {
      const color = palette.overlays[colorIndex++ % palette.overlays.length];
      outputs.forEach((o, k) => {
        const edge = outputs.length === 3 && k !== 1; // bands: dashed edges
        main.series.push({
          kind: 'line',
          id: `${key}:${o.id}`,
          values: o.values,
          color,
          width: edge ? 1 : 1.4,
          dash: edge ? [4, 4] : undefined,
        });
      });
      legend.push({ id: key, name, color });
      continue;
    }
    const values = outputs[0]?.values ?? [];
    const format: ValueFormat =
      def.format === 'percent' ? { kind: 'percent' } : { kind: 'number', decimals: 0 };
    const series: Series =
      def.id === 'drawdown'
        ? {
            kind: 'baseline',
            id: key,
            values,
            base: 0,
            up: palette.down,
            down: palette.down,
            upFill: palette.downFill,
            downFill: palette.downFill,
            width: 1.4,
          }
        : {
            kind: 'line',
            id: key,
            values,
            color: palette.overlays[colorIndex++ % palette.overlays.length],
            width: 1.4,
          };
    const lines: HorizontalLine[] =
      def.id === 'rsi'
        ? [
            { id: 'rsi70', value: 70, color: palette.base, dash: [3, 4] },
            { id: 'rsi30', value: 30, color: palette.base, dash: [3, 4] },
          ]
        : [];
    panes.push({
      id: key,
      weight: 0.3,
      format,
      series: [series],
      include: def.id === 'rsi' ? [0, 100] : [0],
      lines,
      lastValue: true,
      title: name,
    });
  }
}

export interface FullPortfolioOptions {
  mode: ChartMode;
  type: ChartType;
  scale: ScaleMode;
  period: CandlePeriod;
  indicators: readonly IndicatorChoice[];
  /** Getiri mode: benchmarks on the chart's points. */
  compare?: readonly CompareInput[];
  /** Değer mode: a target value, drawn as a line. */
  goal?: number | null;
  palette: FullPalette;
  events?: readonly ChartEvent[];
  symbol?: string;
  masked?: boolean;
}

export function fullPortfolioModel(c: HomeChart, o: FullPortfolioOptions): FullChart {
  const { mode, palette } = o;
  const type: ChartType = o.type === 'candles' && !candlesAllowed(c, mode) ? 'line' : o.type;
  const scales = scalesFor(mode);
  const scale: ScaleMode = scales.includes(o.scale) ? o.scale : 'linear';
  // Getiri: the time-weighted index, written as the change from the window's start.
  const values = mode === 'return' ? c.units : modeValues(c, mode);
  const grid = gridFor(c.days, c.times, values, type === 'candles', o.period);
  const drawn = grid.candles ? grid.candles.close : grid.at(values);
  const format: ValueFormat =
    mode === 'return'
      ? { kind: 'percent' }
      : { kind: 'money', symbol: o.symbol ?? '₺', masked: o.masked };

  let first: Series;
  const extra: Series[] = [];
  const legend: LegendItem[] = [];
  if (grid.candles) {
    first = {
      kind: 'candles',
      id: mode,
      open: grid.candles.open,
      high: grid.candles.high,
      low: grid.candles.low,
      close: grid.candles.close,
      up: palette.up,
      down: palette.down,
    };
  } else if (mode === 'return') {
    first =
      type === 'area'
        ? {
            kind: 'area',
            id: mode,
            values: drawn,
            color: palette.line,
            fill: palette.lineFill,
            width: 2,
          }
        : { kind: 'line', id: mode, values: drawn, color: palette.line, width: 2 };
  } else if (mode === 'value' && type === 'area') {
    first = {
      kind: 'area',
      id: mode,
      values: drawn,
      color: palette.line,
      fill: palette.lineFill,
      width: 2,
    };
    extra.push({
      kind: 'line',
      id: 'netInvested',
      values: grid.at(c.netInvested),
      color: palette.base,
      width: 1.2,
      dash: [4, 4],
      step: true,
    });
  } else {
    first = {
      kind: 'baseline',
      id: mode,
      values: drawn,
      base: mode === 'value' ? grid.at(c.netInvested) : 0,
      up: palette.up,
      down: palette.down,
      upFill: palette.upFill,
      downFill: palette.downFill,
      width: 2,
      baseLine: { color: palette.base, width: 1.2, dash: [4, 4] },
    };
  }
  if (mode === 'value')
    legend.push({ id: 'netInvested', name: 'Net yatırılan', color: palette.base, dash: true });

  const main: Pane = {
    id: 'main',
    weight: 1,
    format,
    scale: mode === 'return' ? (scale === 'log' ? 'log' : 'linear') : scale,
    relative: mode === 'return',
    softBase: mode === 'value',
    include: mode === 'pnl' ? [0] : undefined,
    extremes: drawn.length > 2,
    lastValue: true,
    lines: [],
    series: [first, ...extra],
  };
  if (mode === 'value' && o.goal && o.goal > 0) {
    main.lines!.push({
      id: 'goal',
      value: o.goal,
      color: palette.goal,
      dash: [6, 4],
      label: 'Hedef',
    });
  }
  if (mode === 'return') {
    // Next to comparison lines the portfolio's own line needs a name too.
    if (o.compare?.length) {
      legend.push({
        id: 'portfolio',
        name: 'Portföy',
        color: type === 'candles' ? palette.up : palette.line,
      });
    }
    (o.compare ?? []).forEach((b, k) => {
      const color = palette.compare[k % palette.compare.length];
      const line: LineSeries = {
        kind: 'line',
        id: `compare:${b.key}`,
        values: grid.at(b.values),
        color,
        width: 1.5,
        compare: true,
      };
      main.series.push(line);
      legend.push({ id: line.id, name: b.name, color });
    });
  }

  const panes: Pane[] = [main];
  const units = grid.at(c.units);
  // The fall from the peak is measured on the return index: deposits are not rises.
  addIndicators(
    main,
    panes,
    legend,
    o.indicators,
    (id) => (id === 'drawdown' ? units : drawn),
    palette,
  );

  const markers = o.events?.length ? eventMarkers(eventsOn(grid, o.events), palette) : undefined;
  return {
    model: { times: grid.times, interval: c.interval, panes, markers },
    type,
    scale: main.scale ?? 'linear',
    candles: grid.candles,
    legend,
  };
}

export interface FullAssetOptions {
  type: ChartType;
  scale: ScaleMode;
  period: CandlePeriod;
  indicators: readonly IndicatorChoice[];
  palette: FullPalette;
  /** Currency symbol of the prices. */
  symbol: string;
  /** Average cost per unit: the line is coloured against it. */
  cost?: number | null;
  /** Records on the asset's points (index into `days`, or into `bars` when those are drawn). */
  events?: readonly ChartEvent[];
  /**
   * Hourly bars (the last weeks): with an hourly period (1 sa / 4 sa) and candles, these are
   * drawn instead of the days.
   */
  bars?: readonly Bar[] | null;
}

/** Whether the asset chart draws hourly bars with these choices. */
export const drawsBars = (o: Pick<FullAssetOptions, 'type' | 'period' | 'bars'>) =>
  o.type === 'candles' && isIntradayPeriod(o.period) && !!o.bars && o.bars.length > 1;

/** One asset's daily prices; candles use the days' own open, high and low where stored. */
export function fullAssetModel(days: readonly DailyClose[], o: FullAssetOptions): FullChart {
  const { palette } = o;
  const bars = drawsBars(o) ? o.bars! : null;
  const close = bars ? bars.map((b) => b.close) : days.map((d) => d.close);
  const type = o.type === 'candles' && close.length < 2 ? 'line' : o.type;
  // Without hourly bars an hourly choice falls back to day candles.
  const period = bars ? o.period : isIntradayPeriod(o.period) ? 'day' : o.period;
  const grid = bars
    ? gridFor(
        bars.map((b) => trDay(b.t)),
        bars.map((b) => b.t),
        close,
        true,
        period,
        {
          open: bars.map((b) => b.open),
          high: bars.map((b) => b.high),
          low: bars.map((b) => b.low),
        },
      )
    : gridFor(
        days.map((d) => d.date),
        days.map((d) => dayTime(d.date)),
        close,
        type === 'candles',
        period,
        {
          open: days.map((d) => d.open),
          high: days.map((d) => d.high),
          low: days.map((d) => d.low),
        },
      );
  const drawn = grid.candles ? grid.candles.close : close;
  const format: ValueFormat = { kind: 'money', symbol: o.symbol };
  const cost = o.cost && o.cost > 0 ? o.cost : null;
  let first: Series;
  if (grid.candles) {
    first = {
      kind: 'candles',
      id: 'price',
      open: grid.candles.open,
      high: grid.candles.high,
      low: grid.candles.low,
      close: grid.candles.close,
      up: palette.up,
      down: palette.down,
    };
  } else if (type === 'area') {
    first = {
      kind: 'area',
      id: 'price',
      values: drawn,
      color: palette.line,
      fill: palette.lineFill,
      width: 2,
    };
  } else if (cost !== null) {
    first = {
      kind: 'baseline',
      id: 'price',
      values: drawn,
      base: cost,
      up: palette.up,
      down: palette.down,
      upFill: palette.upFill,
      downFill: palette.downFill,
      width: 2,
    };
  } else {
    first = { kind: 'line', id: 'price', values: drawn, color: palette.line, width: 2 };
  }
  const legend: LegendItem[] = [];
  const main: Pane = {
    id: 'main',
    weight: 1,
    format,
    scale: o.scale,
    extremes: drawn.length > 2,
    lastValue: true,
    lines:
      cost !== null
        ? [{ id: 'cost', value: cost, color: palette.cost, dash: [6, 4], label: 'Maliyet' }]
        : [],
    series: [first],
  };
  if (cost !== null)
    legend.push({ id: 'cost', name: 'Ortalama maliyet', color: palette.cost, dash: true });
  const panes: Pane[] = [main];
  addIndicators(main, panes, legend, o.indicators, () => drawn, palette);
  const markers = o.events?.length ? eventMarkers(eventsOn(grid, o.events), palette) : undefined;
  return {
    model: { times: grid.times, interval: bars ? 'intraday' : 'day', panes, markers },
    type,
    scale: o.scale,
    candles: grid.candles,
    legend,
  };
}
