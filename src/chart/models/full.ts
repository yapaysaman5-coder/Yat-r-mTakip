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
import {
  closeBars,
  INDICATORS,
  paramsOf,
  type Bars,
  type Hue,
  type IndicatorDef,
  type IndicatorOutput,
} from '../core/indicators';
import { formatValue } from '../core/scale';
import type {
  ChartModel,
  LineSeries,
  Pane,
  ScaleMode,
  Series,
  TradeMark,
  ValueFormat,
} from '../core/types';
import { eventMarkers, type PortfolioPalette } from './portfolio';

export type ChartType = 'line' | 'area' | 'candles';

export type LevelDash = 'dashed' | 'dotted' | 'solid';
export type LevelColor = 'soft' | Exclude<Hue, 'auto'>;

/**
 * How a pane indicator's horizontal lines look, as the user set them (docs/02-HESAPLAMA-MOTORU.md
 * §18.9): the levels (RSI's 70 and 30), their line, and the pane's own value grid.
 */
export interface LevelLook {
  /** The levels, in place of the indicator's own (an empty list: none). */
  values?: number[];
  dash?: LevelDash;
  /** Line width in points. */
  width?: number;
  color?: LevelColor;
  /** Write each level's value on the axis. */
  labels?: boolean;
  /** The pane's value grid (the faint lines at the axis' round numbers). Default: shown. */
  grid?: boolean;
}

export const LEVEL_DASHES: Record<LevelDash, number[] | undefined> = {
  dashed: [3, 4],
  dotted: [0.1, 3.5],
  solid: undefined,
};
export const LEVEL_WIDTHS = { thin: 1, mid: 1.6, thick: 2.4 } as const;

export interface IndicatorChoice {
  id: string;
  params?: Record<string, number>;
  /** Its name is left out of the legend and the pane (only the colour and values show). */
  hideName?: boolean;
  /** Its levels and grid, when the user changed them. */
  look?: LevelLook;
}

/** The levels drawn for an indicator: the user's, or the indicator's own. */
export function levelsOf(c: IndicatorChoice): number[] {
  return c.look?.values ?? INDICATORS[c.id]?.levels ?? [];
}

/** One key per indicator and parameters ("sma:50", "mavilimw:3,5"). */
export function choiceKey(c: IndicatorChoice): string {
  const values = Object.values(paramsOf(c.id, c.params));
  return values.length ? `${c.id}:${values.join(',')}` : c.id;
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
  /** The named colours indicators ask for (MavilimW's blue, red and yellow…). */
  signal: Record<Exclude<Hue, 'auto'>, string>;
  /** Fills between two indicator lines (Ichimoku's cloud, AlphaTrend's band). */
  cloudUp: string;
  cloudDown: string;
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
  /** An indicator's lines, read at the crosshair (or the last point) in the legend. */
  read?: { name: string; color: string; values: readonly number[] }[];
  /** How those values are written. */
  format?: ValueFormat;
  /** The indicator this item stands for (the screen edits or removes it from here). */
  choice?: IndicatorChoice;
  /** Show only the colour and values, not the name. */
  nameHidden?: boolean;
  /** Said where the reading has no value (Ucuzluk: "yeterli bilgi yok", "hesaplanıyor"). */
  note?: string;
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
  /** Each candle's first moment. */
  starts?: number[];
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
  return {
    times: c.times,
    starts: c.first.map((i) => times[i]),
    at: (v) => atCandles(c, v),
    candles: c,
    pointOf: (i) => candleOf(c, i),
  };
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

/** How many points the longest series reaches past the last time. */
function aheadOf(panes: readonly Pane[], count: number): number {
  let most = 0;
  for (const p of panes)
    for (const s of p.series) {
      const n =
        s.kind === 'candles' ? s.close.length : s.kind === 'cloud' ? s.a.length : s.values.length;
      most = Math.max(most, n - count);
    }
  return most;
}

/** Drawn point of a chart point (-1 when it is not drawn). */
export const pointOf = (full: Pick<FullChart, 'candles'>, i: number) =>
  full.candles ? candleOf(full.candles, i) : i;

/**
 * Values the screen computed for `external` indicators, one per drawn point, and what the
 * legend says where there is none.
 */
export type ExternalIndicators = Record<
  string,
  { values?: readonly number[]; note?: string } | undefined
>;

/** An external indicator as single-colour columns (NaN: nothing drawn). */
function externalOutputs(
  def: IndicatorDef,
  count: number,
  external?: ExternalIndicators,
): IndicatorOutput[] {
  const given = external?.[def.id]?.values;
  const values = given && given.length === count ? [...given] : new Array<number>(count).fill(NaN);
  return [
    {
      id: 'value',
      name: def.name,
      values,
      style: 'columns',
      classes: values.map(() => 0),
      classColors: ['blue'],
    },
  ];
}

const isBars = (o: IndicatorOutput) => o.style === 'histogram' || o.style === 'columns';

/** Legend items of indicators the history is too short for say so, not an empty line. */
function noteEmpty(legend: LegendItem[]) {
  for (const item of legend) {
    if (!item.choice || item.note || !item.read?.length) continue;
    if (item.read.every((r) => r.values.every((v) => !Number.isFinite(v)))) {
      item.note = 'Veri yetersiz';
    }
  }
}

/**
 * Indicators over the drawn bars: lines (and fills) over the price, or panes of their own
 * below it. `bars(def)` gives each indicator its input.
 */
function addIndicators(
  main: Pane,
  panes: Pane[],
  legend: LegendItem[],
  choices: readonly IndicatorChoice[],
  bars: (def: IndicatorDef) => Bars,
  palette: FullPalette,
  external?: ExternalIndicators,
) {
  let colorIndex = 0;
  const seen = new Set<string>();
  for (const choice of choices) {
    const def = INDICATORS[choice.id];
    if (!def) continue;
    const key = choiceKey(choice);
    if (seen.has(key)) continue;
    seen.add(key);
    const params = paramsOf(def.id, choice.params);
    const outputs = def.external
      ? externalOutputs(def, bars(def).close.length, external)
      : def.compute(bars(def), params);
    const name = def.short(params);
    const usesAuto = outputs.some(
      (o) => (!o.color || o.color === 'auto') && !o.tones && !isBars(o),
    );
    const auto = usesAuto ? palette.overlays[colorIndex++ % palette.overlays.length] : palette.line;
    const hue = (h?: Hue) => (!h || h === 'auto' ? auto : palette.signal[h]);
    const colorOf = (o: (typeof outputs)[number]) =>
      isBars(o) ? palette.up : o.toneColors ? hue(o.toneColors[0]) : hue(o.color);

    const lines: Series[] = [];
    const back: Series[] = [];
    for (const o of outputs) {
      const id = `${key}:${o.id}`;
      if (isBars(o) && o.classes && o.classColors) {
        back.push({
          kind: 'histogram',
          id,
          values: o.values,
          up: palette.up,
          down: palette.down,
          classes: o.classes,
          classColors: o.classColors.map(hue),
          barWidth: o.style === 'histogram' ? (o.width ?? 2) : undefined,
        });
        continue;
      }
      if (isBars(o)) {
        back.push({
          kind: 'histogram',
          id,
          values: o.values,
          up: palette.up,
          down: palette.down,
          upSoft: palette.upFill,
          downSoft: palette.downFill,
        });
        continue;
      }
      lines.push({
        kind: 'line',
        id,
        values: o.values,
        color: hue(o.color),
        width: o.width ?? 1.4,
        dash: o.dash ? [4, 4] : undefined,
        dots: o.style === 'dots' || undefined,
        crosses: o.style === 'cross' || undefined,
        tones: o.tones,
        toneColors: o.toneColors
          ? [hue(o.toneColors[0]), hue(o.toneColors[1]), hue(o.toneColors[2])]
          : undefined,
      });
    }
    for (const f of def.fills ?? []) {
      const a = outputs.find((o) => o.id === f.a);
      const b = outputs.find((o) => o.id === f.b);
      if (!a || !b) continue;
      const fillOf = (c: 'green' | 'red') => (c === 'green' ? palette.cloudUp : palette.cloudDown);
      back.push({
        kind: 'cloud',
        id: `${key}:fill:${f.a}:${f.b}`,
        a: a.values,
        b: b.values,
        up: fillOf(f.up),
        down: fillOf(f.down),
      });
    }
    const format: ValueFormat =
      def.place === 'main' || def.format === 'same'
        ? main.format
        : def.format === 'percent'
          ? { kind: 'percent' }
          : def.format === 'level'
            ? { kind: 'level', names: def.levelNames ?? [] }
            : { kind: 'number', decimals: def.decimals ?? 2 };
    const read = outputs
      .filter((o) => !isBars(o) || outputs.length === 1)
      .map((o) => ({ name: o.name, color: colorOf(o), values: o.values }));

    if (def.place === 'main') {
      main.series.push(...back, ...lines);
      legend.push({
        id: key,
        name,
        color: colorOf(outputs[0]),
        read,
        format,
        choice,
        nameHidden: choice.hideName || undefined,
      });
      continue;
    }
    // The fall from the peak: a red area under zero.
    const series: Series[] =
      def.id === 'drawdown'
        ? [
            {
              kind: 'baseline',
              id: key,
              values: outputs[0]?.values ?? [],
              base: 0,
              up: palette.down,
              down: palette.down,
              upFill: palette.downFill,
              downFill: palette.downFill,
              width: 1.4,
            },
          ]
        : [...lines, ...back];
    const color = def.id === 'drawdown' ? palette.down : colorOf(outputs[0]);
    const look = choice.look ?? {};
    panes.push({
      id: key,
      weight: 0.3,
      format,
      series,
      // Levels the user set stay in view (a 30 on a pane that only reaches 20).
      include: [...(def.bounds ?? []), ...(look.values ?? [])],
      lines: levelsOf(choice).map((v) => ({
        id: `${key}:level:${v}`,
        value: v,
        color: !look.color || look.color === 'soft' ? palette.base : palette.signal[look.color],
        dash: LEVEL_DASHES[look.dash ?? 'dashed'] ?? [],
        width: look.width ?? LEVEL_WIDTHS.thin,
        label: look.labels ? formatValue(v, format) : undefined,
      })),
      grid: look.grid === false ? false : undefined,
      lastValue: true,
      title: choice.hideName ? undefined : name,
    });
    legend.push({
      id: key,
      name,
      color,
      read: def.id === 'drawdown' ? [{ name: 'Düşüş', color, values: read[0].values }] : read,
      format,
      choice,
      nameHidden: choice.hideName || undefined,
      note: def.external ? external?.[def.id]?.note : undefined,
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
  const priceBars: Bars = grid.candles ?? closeBars(drawn);
  addIndicators(
    main,
    panes,
    legend,
    o.indicators,
    (def) => (def.id === 'drawdown' ? closeBars(units) : priceBars),
    palette,
  );
  noteEmpty(legend);

  const markers = o.events?.length ? eventMarkers(eventsOn(grid, o.events), palette) : undefined;
  return {
    model: {
      times: grid.times,
      starts: grid.starts,
      interval: c.interval,
      panes,
      markers,
      ahead: aheadOf(panes, grid.times.length),
    },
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
   * Purchases and sales drawn at their prices (the cost line tapped); `index` as in `events`.
   */
  trades?: readonly TradeInput[];
  /**
   * Hourly bars (the last weeks): with an hourly period (1 sa / 4 sa) and candles, these are
   * drawn instead of the days.
   */
  bars?: readonly Bar[] | null;
  /**
   * Indicators the screen computes (Ucuzluk): a value per day, by date, and what the legend says
   * where there is none.
   */
  external?: Record<string, { byDate?: ReadonlyMap<string, number>; note?: string } | undefined>;
}

export interface TradeInput {
  index: number;
  price: number;
  side: 'buy' | 'sell';
  label: string;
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
  // A line chart reads the days' own highs and lows where they are stored.
  const priceBars: Bars = grid.candles ?? {
    open: days.map((d) => d.open ?? d.close),
    high: days.map((d) => d.high ?? d.close),
    low: days.map((d) => d.low ?? d.close),
    close: drawn,
  };
  // Per-day values onto the drawn points (a candle reads its last day; an hourly bar its day).
  const pointDays = bars ? bars.map((b) => trDay(b.t)) : days.map((d) => d.date);
  const external: ExternalIndicators = {};
  for (const [key, e] of Object.entries(o.external ?? {})) {
    if (!e) continue;
    const byDate = e.byDate;
    external[key] = {
      note: e.note,
      values: byDate ? grid.at(pointDays.map((d) => byDate.get(d) ?? NaN)) : undefined,
    };
  }
  addIndicators(main, panes, legend, o.indicators, () => priceBars, palette, external);
  noteEmpty(legend);
  const markers = o.events?.length ? eventMarkers(eventsOn(grid, o.events), palette) : undefined;
  const trades: TradeMark[] = [];
  for (const t of o.trades ?? []) {
    const index = grid.pointOf(t.index);
    if (index < 0 || !(t.price > 0)) continue;
    trades.push({
      index,
      price: t.price,
      side: t.side,
      label: t.label,
      color: t.side === 'buy' ? palette.events.buy : palette.events.sell,
    });
  }
  return {
    model: {
      times: grid.times,
      starts: grid.starts,
      interval: bars ? 'intraday' : 'day',
      panes,
      markers,
      trades: trades.length ? trades : undefined,
      ahead: aheadOf(panes, grid.times.length),
    },
    type,
    scale: o.scale,
    candles: grid.candles,
    legend,
  };
}
