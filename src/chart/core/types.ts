/**
 * Grafik motoru: veri modeli (docs/03-TEKNIK-MIMARI.md §6.8).
 *
 * The engine draws any number of panes that share one time axis. Every series of a chart has
 * one value per point of `times`; a missing value is `NaN` (a gap, or an indicator that has
 * not warmed up yet). Positions on the time axis are point indices, so days without trading
 * take no room (as on TradingView), and a window can start or end between two points.
 *
 * Everything in `core/` is plain TypeScript: no React, no drawing. Functions that run on the
 * UI thread while a finger moves are marked as worklets.
 */

/** Whole days (one point per day) or points inside days (minutes, hours). */
export type Interval = 'day' | 'intraday';

/** How the numbers on a value axis are written. */
export type ValueFormat =
  /** `masked`: amounts hidden (privacy mode); the shape still shows. */
  | { kind: 'money'; symbol: string; masked?: boolean }
  | { kind: 'percent' }
  | { kind: 'number'; decimals?: number }
  /** Whole steps 1…n written by name (the Ucuzluk levels): `names[v − 1]`. */
  | { kind: 'level'; names: readonly string[] };

/** Mapping of values to the pane's height. `percent`: change from the first visible point. */
export type ScaleMode = 'linear' | 'log' | 'percent';

export interface LineStyle {
  color: string;
  width?: number;
  /** Dash pattern in pixels, e.g. [4, 5]. */
  dash?: number[];
}

/** A plain line. */
export interface LineSeries extends LineStyle {
  kind: 'line';
  id: string;
  values: readonly number[];
  /** Hold the value until the next point (net invested, a target that changes). */
  step?: boolean;
  /**
   * A comparison (TradingView's "compare"): drawn from where the pane's first series is at the
   * window's left edge, so both start together and only their moves differ. Moves with the
   * window; the values themselves can be in any unit (an index, a price in another currency).
   */
  compare?: boolean;
  /**
   * A colour per point (TradingView's per-bar plot colour): the segment that ends at point i
   * takes `toneColors[0]` when `tones[i]` is 1, `[1]` when −1 and `[2]` when 0 (MavilimW's
   * blue / red / yellow by its slope).
   */
  tones?: readonly number[];
  toneColors?: readonly [string, string, string];
  /** Each point drawn as a dot, without joining them (Parabolic SAR). */
  dots?: boolean;
  /** Each point drawn as a "+" (Pine's `style_cross`), coloured by `tones` when given. */
  crosses?: boolean;
}

/** A line with a soft fill below it. */
export interface AreaSeries extends LineStyle {
  kind: 'area';
  id: string;
  values: readonly number[];
  fill: string;
}

/**
 * A line coloured by which side of a base it is on (TradingView's "Baseline"), with the area
 * between the two filled. The base can be a fixed level (0 for P/L) or a series of its own
 * (net invested), drawn as a step line.
 */
export interface BaselineSeries {
  kind: 'baseline';
  id: string;
  values: readonly number[];
  base: number | readonly number[];
  up: string;
  down: string;
  upFill: string;
  downFill: string;
  width?: number;
  /** How the base itself is drawn (omit to draw no base line). */
  baseLine?: LineStyle;
}

/** Open / high / low / close bars (candles). */
export interface CandleSeries {
  kind: 'candles';
  id: string;
  open: readonly number[];
  high: readonly number[];
  low: readonly number[];
  close: readonly number[];
  up: string;
  down: string;
}

/** Vertical bars from zero (volume, daily P/L). Colour per sign. */
export interface HistogramSeries {
  kind: 'histogram';
  id: string;
  values: readonly number[];
  up: string;
  down: string;
  /**
   * Bars shrinking toward zero in these softer colours (TradingView's MACD histogram: strong
   * while growing, pale while fading).
   */
  upSoft?: string;
  downSoft?: string;
  /** Bars coloured by class instead of by sign: bar i in `classColors[classes[i]]`. */
  classes?: readonly number[];
  classColors?: readonly string[];
  /** Bar width in pixels (thin histogram bars); wide columns when omitted. */
  barWidth?: number;
}

/**
 * The area between two series (Ichimoku's cloud, AlphaTrend's band), coloured by which one is
 * on top; colour changes exactly where they cross. Draws no lines of its own.
 */
export interface CloudSeries {
  kind: 'cloud';
  id: string;
  a: readonly number[];
  b: readonly number[];
  /** Fill where a ≥ b. */
  up: string;
  /** Fill where a < b. */
  down: string;
}

export type Series =
  LineSeries | AreaSeries | BaselineSeries | CandleSeries | HistogramSeries | CloudSeries;

/** A horizontal line across a pane (target, previous close, zero). */
export interface HorizontalLine extends LineStyle {
  id: string;
  value: number;
  /** Written on the value axis in a small box. */
  label?: string;
}

export interface Pane {
  id: string;
  /** Share of the plot height; the main pane is usually 1 and a lower pane 0.25–0.35. */
  weight: number;
  series: Series[];
  format: ValueFormat;
  scale?: ScaleMode;
  /**
   * Write values as the change from the first visible point (as the `percent` scale does), on
   * a linear or log scale. For a return index, whose own numbers mean nothing.
   */
  relative?: boolean;
  /** Levels that must stay inside the value range (0 for a P/L chart). */
  include?: number[];
  /**
   * The series whose base is kept in view only when it does not squash the line (a net
   * invested line far below the value would flatten the chart). Default: always included.
   */
  softBase?: boolean;
  lines?: HorizontalLine[];
  /** Mark the highest and lowest visible point of the first series with labels. */
  extremes?: boolean;
  /** Show the last value of the first series on the axis. */
  lastValue?: boolean;
  /** A short title written at the top left of the pane ("Zirveden düşüş"). */
  title?: string;
  /** False: the value labels stay, without their faint grid lines. */
  grid?: boolean;
}

/** Something that happened at a point (a deposit, a purchase, a dividend…). */
export interface Marker {
  id: string;
  index: number;
  /** One character drawn in the badge: "+", "−", "A", "S", "T". */
  glyph: string;
  color: string;
  /** When several markers share a spot, the highest priority one is drawn. */
  priority: number;
}

/** A purchase or sale drawn at its price on the main pane (the cost line tapped). */
export interface TradeMark {
  index: number;
  price: number;
  side: 'buy' | 'sell';
  color: string;
  /** Short words next to the point ("A 10"). */
  label: string;
}

/** Everything the engine needs to draw a chart. */
export interface ChartModel {
  /** Epoch ms of each point, ascending. */
  times: readonly number[];
  /** With candles over several points, each candle's first moment. */
  starts?: readonly number[];
  interval: Interval;
  panes: Pane[];
  markers?: Marker[];
  /** Purchases and sales at their prices on the main pane (shown on request). */
  trades?: TradeMark[];
  /** Points some series reach past the last time (Ichimoku's cloud, drawn ahead). */
  ahead?: number;
}

/** The visible window, in point indices (fractional). `to` may pass the last point. */
export interface Viewport {
  from: number;
  to: number;
}

/** A rectangle in pixels. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
