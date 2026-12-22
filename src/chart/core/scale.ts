/**
 * Value scales: round tick values, value ↔ pixel mapping (linear and logarithmic) and the
 * text written on a value axis. All of it runs on the UI thread while the chart moves.
 */
import type { ValueFormat } from './types';

/** A round step (1, 2, 2.5, 5 × 10ⁿ) giving about `count` intervals over `span`. */
export function niceStep(span: number, count: number): number {
  'worklet';
  if (!(span > 0) || !Number.isFinite(span)) return 1;
  const raw = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const r = raw / mag;
  const nice = r > 5 ? 10 : r > 2.5 ? 5 : r > 2 ? 2.5 : r > 1 ? 2 : 1;
  return nice * mag;
}

/** Round tick values inside [min, max] (about `count` intervals). */
export function niceTicks(min: number, max: number, count: number): number[] {
  'worklet';
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [];
  const step = niceStep(max - min, count);
  const out: number[] = [];
  const first = Math.ceil(min / step - 1e-9) * step;
  for (let k = 0; k < 50; k++) {
    const v = first + k * step;
    if (v > max + step * 1e-9) break;
    // Clean floating noise (0.30000000000000004).
    out.push(Number(v.toPrecision(12)));
  }
  return out;
}

/**
 * Ticks for a logarithmic scale: powers of ten when there are at least two of them in view,
 * otherwise 1-2-5 steps; round linear ticks when the range is too narrow for either.
 */
export function logTicks(min: number, max: number, count: number): number[] {
  'worklet';
  if (!(min > 0) || !(max > min)) return [];
  const lo = Math.floor(Math.log10(min));
  const hi = Math.ceil(Math.log10(max));
  const powers: number[] = [];
  const steps: number[] = [];
  for (let e = lo; e <= hi; e++) {
    const p = Math.pow(10, e);
    for (const m of [1, 2, 5]) {
      const v = Number((m * p).toPrecision(12));
      if (v < min || v > max) continue;
      steps.push(v);
      if (m === 1) powers.push(v);
    }
  }
  if (steps.length >= 2 && steps.length <= count + 1) return steps;
  if (powers.length >= 2) {
    const every = Math.ceil(powers.length / (count + 1));
    return powers.filter((_, i) => i % every === 0);
  }
  return niceTicks(min, max, count);
}

/** Pixel y of a value inside a pane (top of the pane is the largest value). */
export function valueToY(
  v: number,
  min: number,
  max: number,
  top: number,
  height: number,
  log: boolean,
): number {
  'worklet';
  if (log && min > 0 && max > 0 && v > 0) {
    const a = Math.log(min);
    const b = Math.log(max);
    return top + (1 - (Math.log(v) - a) / (b - a || 1)) * height;
  }
  return top + (1 - (v - min) / (max - min || 1)) * height;
}

/** Inverse of `valueToY`. */
export function yToValue(
  y: number,
  min: number,
  max: number,
  top: number,
  height: number,
  log: boolean,
): number {
  'worklet';
  const f = 1 - (y - top) / (height || 1);
  if (log && min > 0 && max > 0) {
    const a = Math.log(min);
    const b = Math.log(max);
    return Math.exp(a + f * (b - a));
  }
  return min + f * (max - min);
}

// ── Text ──────────────────────────────────────────────────────────────────────

/** `1234567.8` with `d` decimals, Turkish style: `1.234.567,80`. */
export function groupNumber(v: number, d: number): string {
  'worklet';
  const neg = v < 0;
  const fixed = Math.abs(v).toFixed(Math.max(0, Math.min(8, d)));
  const dot = fixed.indexOf('.');
  const int = dot === -1 ? fixed : fixed.slice(0, dot);
  const frac = dot === -1 ? '' : fixed.slice(dot + 1);
  let grouped = '';
  for (let i = 0; i < int.length; i++) {
    if (i > 0 && (int.length - i) % 3 === 0) grouped += '.';
    grouped += int[i];
  }
  const body = frac ? `${grouped},${frac}` : grouped;
  return neg && Number(fixed) !== 0 ? `-${body}` : body;
}

/** Decimals needed to write multiples of `step` exactly (0.25 → 2, 2.5 → 1, 50 → 0; max 6). */
function decimalsFor(step: number): number {
  'worklet';
  if (!(step > 0) || !Number.isFinite(step)) return 0;
  for (let d = 0; d < 6; d++) {
    const scaled = step * Math.pow(10, d);
    if (Math.abs(scaled - Math.round(scaled)) < 1e-6 * Math.max(1, scaled)) return d;
  }
  return 6;
}

const UNITS: [number, string][] = [
  [1e12, 'Tn'],
  [1e9, 'Mr'],
  [1e6, 'Mn'],
  [1e3, 'B'],
];

/**
 * A money amount written for an axis whose ticks are `step` apart: the largest unit (chosen
 * by `ref`, the largest amount on the axis, so every tick uses the same one) that still tells
 * neighbouring ticks apart with at most two decimals (`₺1,25 Mn`, `₺850 B`, `₺1.740.500`).
 */
export function formatMoneyTick(v: number, step: number, symbol: string, ref?: number): string {
  'worklet';
  const abs = Math.abs(v);
  const big = Math.max(abs, Math.abs(ref ?? 0));
  if (abs <= step * 1e-6) return `${symbol}0`;
  const sign = v < 0 ? '-' : '';
  for (const [unit, suffix] of UNITS) {
    if (big < unit) continue;
    const d = decimalsFor(step / unit);
    if (d <= 2) return `${sign}${symbol}${groupNumber(abs / unit, d)} ${suffix}`;
  }
  return `${sign}${symbol}${groupNumber(abs, decimalsFor(step))}`;
}

/** A ratio written for an axis whose ticks are `step` apart: `%12`, `-%2,5`. */
export function formatPercentTick(r: number, step: number): string {
  'worklet';
  const pct = r * 100;
  const d = Math.min(2, decimalsFor(step * 100));
  const body = groupNumber(Math.abs(pct), d);
  const zero = Number(Math.abs(pct).toFixed(d)) === 0;
  return `${pct < 0 && !zero ? '-' : pct > 0 && !zero ? '+' : ''}%${body}`;
}

/** A whole step's name; '' between steps and outside them. */
export function levelName(v: number, names: readonly string[]): string {
  'worklet';
  const k = Math.round(v);
  return Math.abs(v - k) < 1e-9 && k >= 1 && k <= names.length ? names[k - 1] : '';
}

/** A tick label in the pane's format (`ref`: the largest amount on the axis). */
export function formatTick(v: number, step: number, format: ValueFormat, ref?: number): string {
  'worklet';
  if (format.kind === 'money')
    return format.masked ? '' : formatMoneyTick(v, step, format.symbol, ref);
  if (format.kind === 'percent') return formatPercentTick(v, step);
  if (format.kind === 'level') return levelName(v, format.names);
  return groupNumber(v, format.decimals ?? decimalsFor(step));
}

/**
 * A single value written precisely (crosshair, last value): money in full up to 10 million
 * and with three significant digits above (`₺1.763.521`, `₺12,4 Mn`); prices with the
 * decimals they need.
 */
export function formatValue(v: number, format: ValueFormat): string {
  'worklet';
  if (!Number.isFinite(v)) return '—';
  if (format.kind === 'percent') {
    const pct = v * 100;
    const d = Math.abs(pct) >= 1000 ? 0 : Math.abs(pct) >= 100 ? 1 : 2;
    const zero = Number(Math.abs(pct).toFixed(d)) === 0;
    return `${pct < 0 && !zero ? '-' : pct > 0 && !zero ? '+' : ''}%${groupNumber(Math.abs(pct), d)}`;
  }
  if (format.kind === 'level') return levelName(v, format.names) || '—';
  const abs = Math.abs(v);
  if (format.kind === 'number') {
    return groupNumber(v, format.decimals ?? (abs >= 100 ? 2 : abs >= 1 ? 2 : 4));
  }
  if (format.masked) return `${format.symbol}•••••`;
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e7) {
    for (const [unit, suffix] of UNITS) {
      if (abs >= unit) {
        const scaled = abs / unit;
        const d = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
        return `${sign}${format.symbol}${groupNumber(scaled, d)} ${suffix}`;
      }
    }
  }
  const d = abs >= 1000 ? 0 : abs >= 1 ? 2 : abs >= 0.01 ? 4 : 6;
  return `${sign}${format.symbol}${groupNumber(abs, d)}`;
}
