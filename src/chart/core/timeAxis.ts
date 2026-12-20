/**
 * The time axis. Every point gets a weight for the boundary it starts (a new year outweighs
 * a new month, a month a week, …) and a label; while the chart moves, the heaviest visible
 * boundaries are written first and lighter ones fill the room that is left, as TradingView
 * does. Times are read in Istanbul time (UTC+3, no daylight saving since 2016).
 */
import type { Interval, Rect, Viewport } from './types';
import { xOf } from './viewport';

const TR_OFFSET = 3 * 3_600_000;
const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
const WEEKDAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const WEEKDAYS_LONG = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

export const WEIGHT = {
  year: 60,
  month: 50,
  week: 40,
  day: 30,
  hour: 20,
  halfHour: 15,
  quarter: 12,
  minute: 10,
} as const;

interface Parts {
  y: number;
  m: number;
  d: number;
  wd: number;
  h: number;
  min: number;
}

function parts(t: number): Parts {
  const d = new Date(t + TR_OFFSET);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth(),
    d: d.getUTCDate(),
    wd: d.getUTCDay(),
    h: d.getUTCHours(),
    min: d.getUTCMinutes(),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');

export interface TimeMarks {
  weights: number[];
  labels: string[];
  /** What the crosshair shows on the axis: "14 Ara 2026", "14 Ara 15:35". */
  cross: string[];
  /** Next to a value on the chart: "14 Ara", "15:35". */
  short: string[];
}

/** Weights and labels of every point (computed once per data set). */
export function timeMarks(times: readonly number[], interval: Interval): TimeMarks {
  const weights: number[] = [];
  const labels: string[] = [];
  const cross: string[] = [];
  const short: string[] = [];
  // An intraday chart over several days writes the day next to the clock.
  const dayOf = (t: number) => {
    const p = parts(t);
    return `${p.y}-${p.m}-${p.d}`;
  };
  const manyDays =
    interval === 'intraday' && times.length > 1 && dayOf(times[0]) !== dayOf(times.at(-1)!);
  let prev: Parts | null = null;
  for (const t of times) {
    const p = parts(t);
    let w = 0;
    let label = '';
    if (!prev || p.y !== prev.y) {
      w = WEIGHT.year;
      label = interval === 'day' ? String(p.y) : `${p.d} ${MONTHS[p.m]}`;
    } else if (p.m !== prev.m) {
      w = WEIGHT.month;
      label = interval === 'day' ? MONTHS[p.m] : `${p.d} ${MONTHS[p.m]}`;
    } else if (p.d !== prev.d) {
      w = interval === 'day' && p.wd === 1 ? WEIGHT.week : WEIGHT.day;
      label = `${p.d} ${MONTHS[p.m]}`;
    } else if (p.h !== prev.h) {
      w = WEIGHT.hour;
      label = `${pad(p.h)}:00`;
    } else if (p.min !== prev.min) {
      w = p.min % 30 === 0 ? WEIGHT.halfHour : p.min % 15 === 0 ? WEIGHT.quarter : WEIGHT.minute;
      label = `${pad(p.h)}:${pad(p.min)}`;
    }
    // Inside a day the clock is what matters; the first point of a day still says the date.
    if (interval === 'intraday' && prev && p.d === prev.d && p.h !== prev.h && p.min !== 0) {
      label = `${pad(p.h)}:${pad(p.min)}`;
    }
    weights.push(w);
    labels.push(label);
    cross.push(
      interval === 'day'
        ? `${p.d} ${MONTHS[p.m]} ${p.y}`
        : `${p.d} ${MONTHS[p.m]} ${pad(p.h)}:${pad(p.min)}`,
    );
    short.push(
      interval === 'day'
        ? `${p.d} ${MONTHS[p.m]}`
        : manyDays
          ? `${p.d} ${MONTHS[p.m]} ${pad(p.h)}:${pad(p.min)}`
          : `${pad(p.h)}:${pad(p.min)}`,
    );
    prev = p;
  }
  return { weights, labels, cross, short };
}

/** "8 Eylül 2026 Salı" / "Bugün 14:35"-style long date for a reading panel. */
export function longDate(t: number, interval: Interval): string {
  const p = parts(t);
  const full = [
    'Ocak',
    'Şubat',
    'Mart',
    'Nisan',
    'Mayıs',
    'Haziran',
    'Temmuz',
    'Ağustos',
    'Eylül',
    'Ekim',
    'Kasım',
    'Aralık',
  ][p.m];
  const date = `${p.d} ${full} ${p.y} ${WEEKDAYS_LONG[p.wd]}`;
  return interval === 'day' ? date : `${date} ${pad(p.h)}:${pad(p.min)}`;
}

/** Short weekday ("Pzt") of a time. */
export function weekday(t: number): string {
  return WEEKDAYS[parts(t).wd];
}

const LEVELS = [
  WEIGHT.year,
  WEIGHT.month,
  WEIGHT.week,
  WEIGHT.day,
  WEIGHT.hour,
  WEIGHT.halfHour,
  WEIGHT.quarter,
  WEIGHT.minute,
];

/**
 * Indices to label on the visible window: heaviest boundaries first, each at least `minGap`
 * pixels from the others and `edge` pixels inside the plot.
 */
export function pickTicks(
  weights: readonly number[],
  vp: Viewport,
  plot: Rect,
  minGap: number,
  edge: number,
): number[] {
  'worklet';
  const n = weights.length;
  const a = Math.max(0, Math.ceil(vp.from));
  const b = Math.min(n - 1, Math.floor(vp.to));
  const chosen: number[] = [];
  const xs: number[] = [];
  const maxCount = Math.max(1, Math.floor(plot.width / minGap));
  for (const level of LEVELS) {
    if (chosen.length >= maxCount) break;
    for (let i = a; i <= b; i++) {
      if (weights[i] !== level) continue;
      const x = xOf(i, vp, plot);
      if (x < plot.x + edge || x > plot.x + plot.width - edge) continue;
      let ok = true;
      for (const c of xs) {
        if (Math.abs(c - x) < minGap) {
          ok = false;
          break;
        }
      }
      if (ok) {
        chosen.push(i);
        xs.push(x);
      }
    }
  }
  return chosen.sort((p, q) => p - q);
}
