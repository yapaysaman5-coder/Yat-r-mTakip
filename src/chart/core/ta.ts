/**
 * Teknik analiz yapı taşları (docs/02-HESAPLAMA-MOTORU.md §18.11).
 *
 * Each function works on whole series (one value per bar, `NaN` = no value) and follows the
 * TradingView Pine Script built-in of the same name, so an indicator written here from its
 * published Pine source gives the same numbers as on TradingView:
 *
 * - A window that holds a missing value gives `NaN` (`sma`, `wma`, `sum`, `highest`…).
 * - `ema` and `rma` start with the simple average of their first `n` values, as Pine does.
 * - A division by zero gives `NaN` (Pine's `na`), never Infinity.
 * - Comparisons with a missing value are false (`na > x` is false in Pine).
 *
 * The cross-check against a bar-by-bar Pine emulator lives in
 * `src/chart/__tests__/studies.test.ts`.
 */

export type Values = readonly number[];

export const isNum = (v: number) => v === v && v !== Infinity && v !== -Infinity;

/** Pine's `nz(x, y)`: `y` (default 0) when x is missing. */
export const nz = (v: number, y = 0) => (isNum(v) ? v : y);

/** Pine's division: `na` when dividing by zero or by a missing value. */
export const div = (a: number, b: number) => (b === 0 || !isNum(b) || !isNum(a) ? NaN : a / b);

const blank = (n: number) => new Array<number>(n).fill(NaN);

/** `x[k]` for every bar (k > 0: k bars back). */
export function shift(x: Values, k: number): number[] {
  const out = blank(x.length);
  for (let i = 0; i < x.length; i++) {
    const j = i - k;
    if (j >= 0 && j < x.length) out[i] = x[j];
  }
  return out;
}

/**
 * Pine `ta.cross(x, y)`: x crossed y on this bar, either way (`ta.crossover`: x > y now and
 * x[1] ≤ y[1]; `ta.crossunder`: x < y now and x[1] ≥ y[1]). A missing value is no cross.
 */
export function cross(x: Values, y: number): boolean[] {
  return x.map((v, i) => {
    const p = i > 0 ? x[i - 1] : NaN;
    return (v > y && p <= y) || (v < y && p >= y);
  });
}

/** Pine `ta.change(x)`: x − x[1]. */
export function change(x: Values): number[] {
  return x.map((v, i) => (i === 0 ? NaN : v - x[i - 1]));
}

/** Simple moving average; a missing value in the window gives `NaN`. */
export function sma(x: Values, n: number): number[] {
  const out = blank(x.length);
  let sum = 0;
  let run = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (!isNum(v)) {
      sum = 0;
      run = 0;
      continue;
    }
    sum += v;
    run++;
    if (run > n) sum -= x[i - n];
    if (run >= n) out[i] = sum / n;
  }
  return out;
}

/** Pine `math.sum(x, n)`: the sum of the last n values. */
export function sum(x: Values, n: number): number[] {
  return sma(x, n).map((v) => v * n);
}

/**
 * Smoothing with `alpha`, started from the simple average of the first `n` values (Pine
 * `ta.ema` / `ta.rma`). Missing values before the start are skipped.
 */
function smooth(x: Values, n: number, alpha: number): number[] {
  const out = blank(x.length);
  let prev = NaN;
  let seed = 0;
  let seen = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    if (!isNum(v)) continue;
    if (seen < n) {
      seed += v;
      seen++;
      if (seen === n) {
        prev = seed / n;
        out[i] = prev;
      }
      continue;
    }
    prev = alpha * v + (1 - alpha) * prev;
    out[i] = prev;
  }
  return out;
}

/** Exponential moving average, alpha = 2 / (n + 1). */
export const ema = (x: Values, n: number) => smooth(x, n, 2 / (n + 1));

/** Wilder's moving average (Pine `ta.rma`), alpha = 1 / n. */
export const rma = (x: Values, n: number) => smooth(x, n, 1 / n);

/** Weighted moving average: the newest value weighs n, the oldest 1. */
export function wma(x: Values, n: number): number[] {
  const out = blank(x.length);
  const norm = (n * (n + 1)) / 2;
  for (let i = n - 1; i < x.length; i++) {
    let s = 0;
    let ok = true;
    for (let k = 0; k < n; k++) {
      const v = x[i - k];
      if (!isNum(v)) {
        ok = false;
        break;
      }
      s += v * (n - k);
    }
    if (ok) out[i] = s / norm;
  }
  return out;
}

function windowed(x: Values, n: number, pick: (w: number[]) => number): number[] {
  const out = blank(x.length);
  for (let i = n - 1; i < x.length; i++) {
    const w = x.slice(i - n + 1, i + 1) as number[];
    if (w.every(isNum)) out[i] = pick(w);
  }
  return out;
}

/**
 * The most extreme value of the last n bars (NaN while one is missing). A plain loop: on years
 * of hourly bars, copying each window cost more than the rest of the chart together.
 */
function extreme(x: Values, n: number, better: (a: number, b: number) => boolean): number[] {
  const out = blank(x.length);
  for (let i = n - 1; i < x.length; i++) {
    let best = x[i];
    let whole = true;
    for (let k = i - n + 1; k <= i; k++) {
      const v = x[k];
      if (!isNum(v)) {
        whole = false;
        break;
      }
      if (better(v, best)) best = v;
    }
    if (whole) out[i] = best;
  }
  return out;
}

/** Highest value of the last n bars. */
export const highest = (x: Values, n: number) => extreme(x, n, (a, b) => a > b);
/** Lowest value of the last n bars. */
export const lowest = (x: Values, n: number) => extreme(x, n, (a, b) => a < b);

/** Standard deviation of the last n bars (population, as Pine's `ta.stdev`). */
export function stdev(x: Values, n: number): number[] {
  const mean = sma(x, n);
  return windowed(x, n, (w) => {
    const m = w.reduce((a, b) => a + b, 0) / n;
    return Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / n);
  }).map((v, i) => (isNum(mean[i]) ? v : NaN));
}

/** Mean absolute deviation from the average (Pine `ta.dev`). */
export function dev(x: Values, n: number): number[] {
  return windowed(x, n, (w) => {
    const m = w.reduce((a, b) => a + b, 0) / n;
    return w.reduce((a, b) => a + Math.abs(b - m), 0) / n;
  });
}

/**
 * True range. `handleNa` false (Pine's `ta.tr` variable): missing on the first bar; true
 * (inside `ta.atr`): high − low there.
 */
export function trueRange(high: Values, low: Values, close: Values, handleNa: boolean): number[] {
  return high.map((h, i) => {
    const pc = i > 0 ? close[i - 1] : NaN;
    if (!isNum(pc)) return handleNa ? h - low[i] : NaN;
    return Math.max(h - low[i], Math.abs(h - pc), Math.abs(low[i] - pc));
  });
}

/** Average true range (Pine `ta.atr`): Wilder's average of the true range. */
export const atr = (high: Values, low: Values, close: Values, n: number) =>
  rma(trueRange(high, low, close, true), n);

/** Pine `ta.valuewhen(cond, src, occurrence)`: src at the occurrence-th latest bar where cond held. */
export function valuewhen(cond: readonly boolean[], src: Values, occurrence: number): number[] {
  const hits: number[] = [];
  return cond.map((c, i) => {
    if (c) hits.push(i);
    const k = hits.length - 1 - occurrence;
    return k >= 0 ? src[hits[k]] : NaN;
  });
}

/** Pine `fixnan`: a missing value takes the last value that was there. */
export function fixnan(x: Values): number[] {
  let last = NaN;
  return x.map((v) => {
    if (isNum(v)) last = v;
    return last;
  });
}

/** Pine `ta.rsi`: Wilder's relative strength, 0–100. */
export function rsi(x: Values, n: number): number[] {
  const ch = change(x);
  const up = rma(
    ch.map((d) => (isNum(d) ? Math.max(d, 0) : NaN)),
    n,
  );
  const down = rma(
    ch.map((d) => (isNum(d) ? -Math.min(d, 0) : NaN)),
    n,
  );
  return up.map((u, i) => {
    const d = down[i];
    if (!isNum(u) || !isNum(d)) return NaN;
    return d === 0 ? 100 : u === 0 ? 0 : 100 - 100 / (1 + u / d);
  });
}

/** Pine `ta.stoch(src, high, low, n)`: where src sits in the last n bars' range, 0–100. */
export function stoch(src: Values, high: Values, low: Values, n: number): number[] {
  const hh = highest(high, n);
  const ll = lowest(low, n);
  return src.map((v, i) => div(100 * (v - ll[i]), hh[i] - ll[i]));
}

/** Slope of a series as a tone per bar: 1 rising, −1 falling, 0 flat or unknown. */
export function slope(x: Values): number[] {
  return x.map((v, i) => (i > 0 && v > x[i - 1] ? 1 : i > 0 && v < x[i - 1] ? -1 : 0));
}
