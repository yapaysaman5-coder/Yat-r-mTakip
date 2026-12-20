/**
 * Ana ekran grafiği (docs/02-HESAPLAMA-MOTORU.md §18): the portfolio over a range, read in
 * three ways, with what a finger on the chart reads.
 *
 * - Değer: the value, coloured against net invested (above it: in profit).
 * - K/Z: gain or loss since the start of the range; money put in or taken out never shows.
 * - Getiri: time-weighted return since the start of the range (the same figure as Analiz).
 *
 * A range starts from its base day's close (end-of-day convention); a range reaching before
 * the first record starts from before it (value 0, unit value 1), so the first day counts.
 */
import {
  annualPace,
  daysBetweenTimes,
  highLow,
  maxDrawdownIn,
  upDownSteps,
} from '@/chart/core/stats';
import { addDays, trDay, trDayStart, unitize } from '@/domain';

import type { IntradaySeries } from '../service/intraday';

import {
  rangeFromInception,
  rangeStartIndex,
  type ChartRange,
  type HistoryItem,
  type PortfolioView,
} from './portfolioView';

export type HomeRange = '1G' | ChartRange;
export type ChartMode = 'value' | 'pnl' | 'return';

const DAY_POINT_UTC_HOUR = 9; // noon in Istanbul

/** The epoch ms a daily point is drawn at. */
export function dayTime(day: string): number {
  return Date.parse(`${day}T${String(DAY_POINT_UTC_HOUR).padStart(2, '0')}:00:00Z`);
}

export interface ChartBase {
  value: number;
  netInvested: number;
  unit: number;
}

export interface HomeChart {
  interval: 'day' | 'intraday';
  times: number[];
  /** yyyy-mm-dd of each point ('' inside a day). */
  days: string[];
  values: number[];
  netInvested: number[];
  /** Money put in (+) or taken out (−) at each point. */
  flows: number[];
  /** Time-weighted return index (relative; only ratios mean anything). */
  units: number[];
  /** Highest unit value since the first record, up to each point (distance from the peak). */
  peaks: number[];
  /** What the range is measured from. */
  base: ChartBase;
  /** The range reaches back to the first record. */
  inception: boolean;
  /** The point just before the first one (that day's change); null without one. */
  prev: ChartBase | null;
  /** Time-weighted return over the range; null without data. */
  changeRatio: number | null;
  /** Gain or loss over the range with money in and out taken out. */
  changeAmount: number;
  /** "1G": the previous close, drawn as a dashed line. */
  reference?: number;
  /** Intraday charts: today in 5-minute steps or the week hourly. */
  span?: 'day' | 'week';
}

const EMPTY: HomeChart = {
  interval: 'day',
  times: [],
  days: [],
  values: [],
  netInvested: [],
  flows: [],
  units: [],
  peaks: [],
  base: { value: 0, netInvested: 0, unit: 1 },
  inception: true,
  prev: null,
  changeRatio: null,
  changeAmount: 0,
};

function runningPeaks(units: readonly number[]): number[] {
  let peak = -Infinity;
  return units.map((u) => (peak = Math.max(peak, u)));
}

/** Days a..b (inclusive) of the view's daily series as a chart. */
function dailySlice(view: PortfolioView, a: number, b: number, inception: boolean): HomeChart {
  const { dates, values, netInvested, flows, unitValues } = view.series;
  if (dates.length === 0 || b < a) return EMPTY;
  const peaks = runningPeaks(unitValues);
  const base: ChartBase = inception
    ? { value: 0, netInvested: 0, unit: 1 }
    : { value: values[a], netInvested: netInvested[a], unit: unitValues[a] };
  const prev: ChartBase | null =
    a > 0
      ? { value: values[a - 1], netInvested: netInvested[a - 1], unit: unitValues[a - 1] }
      : inception
        ? { value: 0, netInvested: 0, unit: 1 }
        : null;
  const last = b;
  return {
    interval: 'day',
    times: dates.slice(a, b + 1).map(dayTime),
    days: dates.slice(a, b + 1),
    values: values.slice(a, b + 1),
    netInvested: netInvested.slice(a, b + 1),
    flows: flows.slice(a, b + 1),
    units: unitValues.slice(a, b + 1),
    peaks: peaks.slice(a, b + 1),
    base,
    inception,
    prev,
    changeRatio: base.unit > 0 ? unitValues[last] / base.unit - 1 : null,
    changeAmount: values[last] - netInvested[last] - (base.value - base.netInvested),
  };
}

/**
 * The home screen's chart for a range. Daily ranges come from the cached daily values. "1G"
 * runs from the previous close to now; until intraday prices are loaded it has the two ends
 * (the example portfolio shows an illustrative path).
 */
export function homeChart(
  view: PortfolioView,
  range: HomeRange,
  now = Date.now(),
  intraday?: IntradaySeries | null,
): HomeChart {
  if (range === '1G') {
    return intraday?.span === 'day' ? intradayChart(view, intraday) : todayChart(view, now);
  }
  if (range === '1H' && intraday?.span === 'week') return intradayChart(view, intraday);
  const { dates } = view.series;
  if (dates.length === 0) return EMPTY;
  return dailySlice(
    view,
    rangeStartIndex(dates, range),
    dates.length - 1,
    rangeFromInception(dates, range),
  );
}

/** "Özel" range: the days from `from` to `to` (inclusive). */
export function customChart(view: PortfolioView, from: string, to: string): HomeChart {
  const { dates } = view.series;
  const a = dates.findIndex((d) => d >= from);
  let b = -1;
  for (let i = dates.length - 1; i >= 0; i--) {
    if (dates[i] <= to) {
      b = i;
      break;
    }
  }
  if (a === -1 || b === -1 || b <= a) return EMPTY;
  return dailySlice(view, a, b, false);
}

/**
 * An intraday series (today in 5-minute steps, the last week hourly) as a chart measured
 * from the base day's close. The time-weighted index carries on from the daily one, so
 * returns and the distance from the peak stay comparable with the daily ranges.
 */
export function intradayChart(view: PortfolioView, s: IntradaySeries): HomeChart {
  const pts = s.points;
  if (pts.length === 0) return EMPTY;
  const { dates, unitValues } = view.series;
  let bi = -1;
  for (let i = 0; i < dates.length && dates[i] <= s.baseDay; i++) bi = i;
  const baseUnit = bi >= 0 ? unitValues[bi] : 1;
  const first = pts[0];
  const units = unitize(
    pts.map((p) => ({ date: String(p.t), value: p.value, flow: p.flow })),
    { units: first.value > 0 && baseUnit > 0 ? first.value / baseUnit : 0, unitValue: baseUnit },
  ).map((u) => u.unitValue);
  let peak = bi >= 0 ? Math.max(...unitValues.slice(0, bi + 1)) : -Infinity;
  const peaks = units.map((u) => (peak = Math.max(peak, u)));
  const base: ChartBase = { value: first.value, netInvested: first.netInvested, unit: baseUnit };
  const last = pts[pts.length - 1];
  return {
    interval: 'intraday',
    times: pts.map((p) => p.t),
    days: pts.map(() => ''),
    values: pts.map((p) => p.value),
    netInvested: pts.map((p) => p.netInvested),
    flows: pts.map((p) => p.flow),
    units,
    peaks,
    base,
    inception: bi < 0,
    prev: base,
    changeRatio: baseUnit > 0 ? units[units.length - 1] / baseUnit - 1 : null,
    changeAmount: last.value - last.netInvested - (first.value - first.netInvested),
    reference: s.span === 'day' && first.value > 0 ? first.value : undefined,
    span: s.span,
  };
}

/** "1G" until the intraday prices arrive: yesterday's close and now. */
function todayChart(view: PortfolioView, now: number): HomeChart {
  const { totalValue, dailyChange, netInvested, cash } = view.summary;
  const start = totalValue - dailyChange;
  const t0 = trDayStart(view.today);
  return intradayChart(view, {
    span: 'day',
    baseDay: addDays(view.today, -1),
    points: [
      { t: t0, value: start, cash, netInvested, flow: 0 },
      { t: Math.max(t0 + 60_000, now), value: totalValue, cash, netInvested, flow: 0 },
    ],
    missing: [],
    illustrative: false,
    at: now,
  });
}

// ── Modes ─────────────────────────────────────────────────────────────────────

/** The line drawn in a mode. */
export function modeValues(c: HomeChart, mode: ChartMode): number[] {
  switch (mode) {
    case 'value':
      return c.values;
    case 'pnl': {
      const b = c.base.value - c.base.netInvested;
      return c.values.map((v, i) => v - c.netInvested[i] - b);
    }
    case 'return':
      return c.units.map((u) => (c.base.unit > 0 ? u / c.base.unit - 1 : 0));
  }
}

/** What the mode's line is coloured against: net invested, or zero. */
export function modeBase(c: HomeChart, mode: ChartMode): number | number[] {
  return mode === 'value' ? c.netInvested : 0;
}

// ── Period summary ────────────────────────────────────────────────────────────

export interface PeriodStats {
  open: number;
  high: number;
  highIndex: number;
  low: number;
  lowIndex: number;
  close: number;
  /** Deepest fall of the time-weighted return inside the range (≤ 0). */
  maxDrawdown: number;
  /** Days (points) the portfolio rose / fell, money in and out taken out. */
  up: number;
  down: number;
}

export function periodStats(c: HomeChart, mode: ChartMode): PeriodStats | null {
  const ys = modeValues(c, mode);
  const n = ys.length;
  if (n === 0) return null;
  const { hi, lo } = highLow(ys, 0, n - 1);
  // From inception the first day's own move counts; otherwise the range starts at its close.
  const units = c.inception && c.prev ? [c.prev.unit, ...c.units] : c.units;
  const steps = upDownSteps(units, 0, units.length - 1);
  return {
    open: ys[0],
    high: ys[hi],
    highIndex: hi,
    low: ys[lo],
    lowIndex: lo,
    close: ys[n - 1],
    maxDrawdown: maxDrawdownIn(c.inception ? [1, ...c.units] : c.units, 0, n).depth,
    up: steps.up,
    down: steps.down,
  };
}

// ── Reading one point ─────────────────────────────────────────────────────────

export interface PointReading {
  index: number;
  time: number;
  value: number;
  netInvested: number;
  /** The mode's line at this point. */
  modeValue: number;
  /** Since the start of the range, money in and out taken out. */
  sinceStart: { amount: number; ratio: number | null };
  /** Against the point before (that day, or that hour in the week); null without one. */
  day: { amount: number; ratio: number | null } | null;
  /** Below the highest return-index level reached so far (≤ 0). */
  fromPeak: number;
  /** Records of that day (daily charts). */
  records: HistoryItem[];
}

export function readPoint(
  c: HomeChart,
  i: number,
  mode: ChartMode,
  history: readonly HistoryItem[],
): PointReading | null {
  if (i < 0 || i >= c.values.length) return null;
  const v = c.values[i];
  const n = c.netInvested[i];
  const prev = i > 0 ? { value: c.values[i - 1], unit: c.units[i - 1] } : c.prev;
  // Daily charts: that day; the hourly week: that hour. Today's 5-minute steps: none.
  const day =
    (c.interval === 'day' || c.span === 'week') && prev
      ? {
          amount: v - prev.value - c.flows[i],
          ratio: prev.unit > 0 ? c.units[i] / prev.unit - 1 : null,
        }
      : null;
  const records = c.days[i] ? history.filter((h) => trDay(h.ts) === c.days[i]) : [];
  return {
    index: i,
    time: c.times[i],
    value: v,
    netInvested: n,
    modeValue: modeValues(c, mode)[i],
    sinceStart: {
      amount: v - n - (c.base.value - c.base.netInvested),
      ratio: c.base.unit > 0 ? c.units[i] / c.base.unit - 1 : null,
    },
    day,
    fromPeak: c.peaks[i] > 0 ? c.units[i] / c.peaks[i] - 1 : 0,
    records,
  };
}

// ── Measuring between two points ──────────────────────────────────────────────

export interface Measurement {
  from: number;
  to: number;
  /** Calendar days between the two points. */
  days: number;
  /** Time-weighted change between them. */
  ratio: number | null;
  /** Gain or loss between them, money in and out taken out. */
  amount: number;
  /** The mode's line: highest and lowest in between (inclusive). */
  high: number;
  low: number;
  maxDrawdown: number;
  /** Yearly pace of the change (from 90 days on). */
  annual: number | null;
}

export function measure(c: HomeChart, a: number, b: number, mode: ChartMode): Measurement | null {
  const n = c.values.length;
  if (n === 0) return null;
  const from = Math.max(0, Math.min(a, b));
  const to = Math.min(n - 1, Math.max(a, b));
  const ys = modeValues(c, mode);
  const { hi, lo } = highLow(ys, from, to);
  const ratio = c.units[from] > 0 ? c.units[to] / c.units[from] - 1 : null;
  const days = daysBetweenTimes(c.times[from], c.times[to]);
  return {
    from,
    to,
    days,
    ratio,
    amount: c.values[to] - c.netInvested[to] - (c.values[from] - c.netInvested[from]),
    high: ys[hi],
    low: ys[lo],
    maxDrawdown: maxDrawdownIn(c.units, from, to).depth,
    annual: ratio === null ? null : annualPace(ratio, days),
  };
}

// ── Records on the chart ──────────────────────────────────────────────────────

export type EventKind = 'deposit' | 'withdraw' | 'buy' | 'sell' | 'dividend' | 'fee';

export interface ChartEvent {
  index: number;
  kind: EventKind;
  items: HistoryItem[];
}

const KIND: Partial<Record<HistoryItem['type'], EventKind>> = {
  DEPOSIT: 'deposit',
  WITHDRAW: 'withdraw',
  BUY: 'buy',
  SELL: 'sell',
  DIVIDEND: 'dividend',
  FEE: 'fee',
};

/**
 * The records drawn under a daily chart, one event per day and kind (automatic deposits made
 * for a purchase are part of the purchase).
 */
export function chartEvents(c: HomeChart, history: readonly HistoryItem[]): ChartEvent[] {
  if (c.interval !== 'day' || c.days.length === 0) return [];
  const index = new Map(c.days.map((d, i) => [d, i]));
  const byKey = new Map<string, ChartEvent>();
  for (const h of history) {
    const kind = KIND[h.type];
    if (!kind || h.isAuto) continue;
    const i = index.get(trDay(h.ts));
    if (i === undefined) continue;
    const key = `${i}:${kind}`;
    const e = byKey.get(key);
    if (e) e.items.push(h);
    else byKey.set(key, { index: i, kind, items: [h] });
  }
  return [...byKey.values()].sort((p, q) => p.index - q.index);
}

// ── Against a benchmark ───────────────────────────────────────────────────────

/**
 * A comparison series' change over the same days as the chart (BIST 100 next to the
 * return). Null inside a day or without the series.
 */
export function benchmarkChange(
  c: HomeChart,
  view: PortfolioView,
  key: string,
): { name: string; ratio: number } | null {
  if (c.interval !== 'day' || c.days.length === 0) return null;
  const b = view.data.benchmarks.find((s) => s.key === key);
  const { dates } = view.series;
  if (!b || b.prices.length !== dates.length) return null;
  const first = dates.indexOf(c.days[0]);
  const last = dates.indexOf(c.days[c.days.length - 1]);
  if (first < 0 || last < 0) return null;
  // From inception the first day's own move counts (the range starts before it).
  const from = c.inception ? Math.max(0, first - 1) : first;
  const p0 = b.prices[from];
  const p1 = b.prices[last];
  return p0 > 0 && p1 > 0 ? { name: b.name, ratio: p1 / p0 - 1 } : null;
}
