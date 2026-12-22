/**
 * Göstergelerin hesapları (docs/02-HESAPLAMA-MOTORU.md §18.11). Every function is written
 * from the indicator's published Pine Script source (or TradingView's built-in of that name),
 * line by line, so the numbers match TradingView. The returned series are the raw values;
 * what is hidden while an indicator warms up is decided by the registry (`indicators.ts`).
 */
import {
  atr,
  change,
  cross,
  dev,
  div,
  ema,
  fixnan,
  highest,
  isNum,
  lowest,
  nz,
  rma,
  rsi,
  shift,
  sma,
  stdev,
  stoch,
  sum,
  trueRange,
  valuewhen,
  wma,
  type Values,
} from './ta';

export interface Ohlc {
  open: Values;
  high: Values;
  low: Values;
  close: Values;
}

const avg2 = (a: Values, b: Values) => a.map((v, i) => (v + b[i]) / 2);

// ── MavilimW family (idea @mavilim0732, Pine by Kıvanç Özbilgiç) ────────────

/**
 * MavilimW: six weighted averages in a row, their lengths growing like Fibonacci numbers
 * (3, 5, 8, 13, 21, 34 by default).
 */
export function mavilimW(src: Values, fmal = 3, smal = 5): number[] {
  const tmal = fmal + smal;
  const Fmal = smal + tmal;
  const Ftmal = tmal + Fmal;
  const Smal = Fmal + Ftmal;
  const m1 = wma(src, fmal);
  const m2 = wma(m1, smal);
  const m3 = wma(m2, tmal);
  const m4 = wma(m3, Fmal);
  const m5 = wma(m4, Ftmal);
  return wma(m5, Smal);
}

/**
 * MavW Ortalamaları: MavilimW on the close, on the upper extreme `max(close[1], high)`
 * (UBYZ) and on the lower extreme `min(close[1], low)` (ABYZ).
 */
export function mavwBands(p: Ohlc, fmal = 3, smal = 5) {
  const prev = shift(p.close, 1);
  // Pine's max/min with a missing value is missing.
  const upper = p.high.map((h, i) => (isNum(prev[i]) ? Math.max(prev[i], h) : NaN));
  const lower = p.low.map((l, i) => (isNum(prev[i]) ? Math.min(prev[i], l) : NaN));
  return {
    mavw: mavilimW(p.close, fmal, smal),
    ubyz: mavilimW(upper, fmal, smal),
    abyz: mavilimW(lower, fmal, smal),
  };
}

/**
 * A2MK (@mavilim0732): an average of the bar's middle (`SR1`, green) and a yellow line that
 * follows its recent highest or lowest.
 */
export function a2mk(p: Ohlc, pr1 = 10, pr2 = 6) {
  const prev = shift(p.close, 1);
  const mid = p.high.map((h, i) =>
    isNum(prev[i]) ? (Math.max(prev[i], h) + Math.min(prev[i], p.low[i])) / 2 : NaN,
  );
  const sr1 = ema(mid, pr1);
  const k4 = ema(highest(sr1, 3), pr2);
  const k5 = ema(lowest(sr1, 3), pr2);
  const ysl = sr1.map((v, i) => (v > k4[i] ? k5[i] : k4[i]));
  return { sr1, ysl };
}

/**
 * Directional movement as in TrendStop's own source: the first bar's move counts as 0
 * (TradingView's built-in DMI leaves it out; see `dmi`).
 */
function trendStopDi(p: Ohlc, len: number) {
  const up = change(p.high);
  const down = change(p.low).map((v) => -v);
  const tr = rma(trueRange(p.high, p.low, p.close, false), len);
  const plusDm = up.map((u, i) => (u > down[i] && u > 0 ? u : 0));
  const minusDm = down.map((d, i) => (d > up[i] && d > 0 ? d : 0));
  const plus = fixnan(rma(plusDm, len).map((v, i) => div(100 * v, tr[i])));
  const minus = fixnan(rma(minusDm, len).map((v, i) => div(100 * v, tr[i])));
  return { plus, minus };
}

/**
 * TrendStop (@mavilim0732) in its "normal" mode: the close of the last bar where MACD was
 * above zero and +DI above −DI (green), and the stop 2.5 % below it (red). The script's VWAP
 * mode needs volume, which the app does not keep.
 */
export function trendStop(p: Ohlc, len = 14, fast = 12, slow = 26) {
  const { plus, minus } = trendStopDi(p, len);
  const ef = ema(p.close, fast);
  const es = ema(p.close, slow);
  const macd = ef.map((v, i) => v - es[i]);
  const k1 = ema(p.close, 1);
  const cond = macd.map((m, i) => m > 0 && plus[i] > minus[i]);
  const k2 = valuewhen(cond, k1, 0);
  return { k2, k3: k2.map((v) => v * 0.975) };
}

// ── Anıl Özekşi's trend trackers (Pine by Kıvanç Özbilgiç) ─────────────────

/** VAR (Variable Index Dynamic Average) as used in OTT: speed follows the 9-bar CMO. */
export function varMa(src: Values, length: number): number[] {
  const valpha = 2 / (length + 1);
  const vud1 = src.map((v, i) => (i > 0 && v > src[i - 1] ? v - src[i - 1] : 0));
  const vdd1 = src.map((v, i) => (i > 0 && v < src[i - 1] ? src[i - 1] - v : 0));
  const vUD = sum(vud1, 9);
  const vDD = sum(vdd1, 9);
  const out = new Array<number>(src.length);
  let prev = NaN;
  for (let i = 0; i < src.length; i++) {
    const cmo = Math.abs(nz(div(vUD[i] - vDD[i], vUD[i] + vDD[i])));
    prev = nz(valpha * cmo * src[i]) + (1 - valpha * cmo) * nz(prev);
    out[i] = prev;
  }
  return out;
}

/**
 * How much of VAR's starting value (0, from Pine's `nz`) is still in each bar: the product of
 * its (1 − α·|CMO|) steps. Used to hide VAR until it has forgotten its start.
 */
export function varSeedWeight(src: Values, length: number): number[] {
  const valpha = 2 / (length + 1);
  const vud1 = src.map((v, i) => (i > 0 && v > src[i - 1] ? v - src[i - 1] : 0));
  const vdd1 = src.map((v, i) => (i > 0 && v < src[i - 1] ? src[i - 1] - v : 0));
  const vUD = sum(vud1, 9);
  const vDD = sum(vdd1, 9);
  let w = 1;
  return src.map((_, i) => {
    w *= 1 - valpha * Math.abs(nz(div(vUD[i] - vDD[i], vUD[i] + vDD[i])));
    return w;
  });
}

/**
 * The stop that OTT and MOST share: `percent` below the average while it rises (never moving
 * down), above it while it falls (never moving up); `dir` flips when the average crosses the
 * other side's previous stop.
 */
export function trailingStops(mavg: Values, percent: number) {
  const n = mavg.length;
  const stop = new Array<number>(n);
  const dirs = new Array<number>(n);
  let longPrevFinal = NaN;
  let shortPrevFinal = NaN;
  let dir = 1;
  for (let i = 0; i < n; i++) {
    const m = mavg[i];
    const fark = m * percent * 0.01;
    let longStop = m - fark;
    const longStopPrev = nz(longPrevFinal, longStop);
    longStop = m > longStopPrev ? Math.max(longStop, longStopPrev) : longStop;
    let shortStop = m + fark;
    const shortStopPrev = nz(shortPrevFinal, shortStop);
    shortStop = m < shortStopPrev ? Math.min(shortStop, shortStopPrev) : shortStop;
    dir = dir === -1 && m > shortStopPrev ? 1 : dir === 1 && m < longStopPrev ? -1 : dir;
    stop[i] = dir === 1 ? longStop : shortStop;
    dirs[i] = dir;
    longPrevFinal = longStop;
    shortPrevFinal = shortStop;
  }
  return { stop, dir: dirs };
}

/** OTT from a moving average: the stop nudged by half the percent (before the 2-bar shift). */
function ottOf(mavg: Values, percent: number): number[] {
  const { stop } = trailingStops(mavg, percent);
  return mavg.map((m, i) =>
    m > stop[i] ? (stop[i] * (200 + percent)) / 200 : (stop[i] * (200 - percent)) / 200,
  );
}

/**
 * OTT, Optimized Trend Tracker (Anıl Özekşi), with its default VAR average. `ott` is the
 * value plotted on the chart: shifted two bars, as the original draws `OTT[2]`.
 */
export function ott(src: Values, length = 2, percent = 1.4) {
  const mavg = varMa(src, length);
  return { support: mavg, ott: shift(ottOf(mavg, percent), 2) };
}

/** MOST, Moving Stop Loss (Anıl Özekşi): the trailing stop of an EMA. */
export function most(src: Values, length = 3, percent = 2) {
  const exMov = ema(src, length);
  return { exMov, most: trailingStops(exMov, percent).stop };
}

/** HOTT and LOTT's sources: the highest high and the lowest low of the last bars. */
export const hottInput = (p: Ohlc, hLen = 10, lLen = 10) => ({
  highs: highest(p.high, hLen),
  lows: lowest(p.low, lLen),
});

/** HOTT and LOTT: OTT on the highest high and the lowest low of the last bars. */
export function hottLott(p: Ohlc, length = 2, percent = 0.6, hLen = 10, lLen = 10) {
  const { highs, lows } = hottInput(p, hLen, lLen);
  return {
    hott: shift(ottOf(varMa(highs, length), percent), 2),
    lott: shift(ottOf(varMa(lows, length), percent), 2),
  };
}

// ── Kıvanç Özbilgiç ─────────────────────────────────────────────────────────

/**
 * AlphaTrend in its "no volume data" mode (the RSI decides the side; the default mode uses
 * MFI, which needs volume). `nz` makes the first bars 0, as in Pine.
 */
export function alphaTrend(p: Ohlc, coeff = 1, ap = 14) {
  const tr = sma(trueRange(p.high, p.low, p.close, false), ap);
  const r = rsi(p.close, ap);
  const out = new Array<number>(p.close.length);
  let prev = NaN;
  for (let i = 0; i < p.close.length; i++) {
    const upT = p.low[i] - tr[i] * coeff;
    const downT = p.high[i] + tr[i] * coeff;
    const before = nz(prev);
    const v = r[i] >= 50 ? (upT < before ? before : upT) : downT > before ? before : downT;
    out[i] = v;
    prev = v;
  }
  return { at: out, at2: shift(out, 2) };
}

/** SuperTrend (Kıvanç's version of Olivier Seban's indicator): ATR bands that only tighten. */
export function superTrend(p: Ohlc, periods = 10, multiplier = 3) {
  const a = atr(p.high, p.low, p.close, periods);
  const n = p.close.length;
  const upLine = new Array<number>(n).fill(NaN);
  const downLine = new Array<number>(n).fill(NaN);
  const trends = new Array<number>(n);
  let upPrev = NaN;
  let dnPrev = NaN;
  let trend = 1;
  for (let i = 0; i < n; i++) {
    const src = (p.high[i] + p.low[i]) / 2;
    const pc = i > 0 ? p.close[i - 1] : NaN;
    let up = src - multiplier * a[i];
    const up1 = nz(upPrev, up);
    up = pc > up1 ? Math.max(up, up1) : up;
    let dn = src + multiplier * a[i];
    const dn1 = nz(dnPrev, dn);
    dn = pc < dn1 ? Math.min(dn, dn1) : dn;
    trend = trend === -1 && p.close[i] > dn1 ? 1 : trend === 1 && p.close[i] < up1 ? -1 : trend;
    if (trend === 1) upLine[i] = up;
    else downLine[i] = dn;
    trends[i] = trend;
    upPrev = up;
    dnPrev = dn;
  }
  return { up: upLine, down: downLine, trend: trends };
}

/** Tillson T3: six EMAs of (H + L + 2C) / 4 blended with the volume factor. */
export function t3(p: Ohlc, length = 8, factor = 0.7): number[] {
  const src = p.close.map((c, i) => (p.high[i] + p.low[i] + 2 * c) / 4);
  const e1 = ema(src, length);
  const e2 = ema(e1, length);
  const e3 = ema(e2, length);
  const e4 = ema(e3, length);
  const e5 = ema(e4, length);
  const e6 = ema(e5, length);
  const s = factor;
  const c1 = -s * s * s;
  const c2 = 3 * s * s + 3 * s * s * s;
  const c3 = -6 * s * s - 3 * s - 3 * s * s * s;
  const c4 = 1 + 3 * s + s * s * s + 3 * s * s;
  return e3.map((v, i) => c1 * e6[i] + c2 * e5[i] + c3 * e4[i] + c4 * v);
}

/** Kıvanç's trailing stop: the low before the second-to-last bar whose low rose. */
export function stopLevel(p: Ohlc): number[] {
  const prevLow = shift(p.low, 1);
  return valuewhen(
    p.low.map((l, i) => l > prevLow[i]),
    prevLow,
    1,
  );
}

// ── TradingView built-ins ───────────────────────────────────────────────────

/** Hull moving average: wma(2·wma(n/2) − wma(n), √n). */
export function hma(src: Values, n: number): number[] {
  const half = wma(src, Math.max(1, Math.floor(n / 2)));
  const full = wma(src, n);
  return wma(
    half.map((v, i) => 2 * v - full[i]),
    Math.max(1, Math.floor(Math.sqrt(n))),
  );
}

/** Bollinger bands: SMA ± k standard deviations. */
export function bollinger(src: Values, n: number, k: number) {
  const mid = sma(src, n);
  const sd = stdev(src, n);
  return {
    mid,
    upper: mid.map((m, i) => m + k * sd[i]),
    lower: mid.map((m, i) => m - k * sd[i]),
  };
}

/** Keltner channels (TradingView's defaults): EMA ± k × ATR. */
export function keltner(p: Ohlc, n = 20, k = 2, atrLength = 10) {
  const mid = ema(p.close, n);
  const range = atr(p.high, p.low, p.close, atrLength);
  return {
    mid,
    upper: mid.map((m, i) => m + k * range[i]),
    lower: mid.map((m, i) => m - k * range[i]),
  };
}

/** Donchian channels: the highest high and lowest low of the last n bars, and their middle. */
export function donchian(p: Ohlc, n = 20) {
  const upper = highest(p.high, n);
  const lower = lowest(p.low, n);
  return { upper, lower, mid: avg2(upper, lower) };
}

/**
 * Ichimoku cloud (TradingView's built-in): the leading spans are drawn `displacement − 1`
 * bars ahead (past the last bar), the lagging span as many bars back.
 */
export function ichimoku(p: Ohlc, conv = 9, base = 26, span2 = 52, displacement = 26) {
  const mid = (n: number) => avg2(highest(p.high, n), lowest(p.low, n));
  const tenkan = mid(conv);
  const kijun = mid(base);
  const leadA = avg2(tenkan, kijun);
  const leadB = mid(span2);
  const ahead = displacement - 1;
  const n = p.close.length;
  const future = (x: Values) => [...new Array<number>(ahead).fill(NaN), ...x].slice(0, n + ahead);
  return {
    tenkan,
    kijun,
    spanA: future(leadA),
    spanB: future(leadB),
    lagging: p.close.map((_, i) => (i + ahead < n ? p.close[i + ahead] : NaN)),
  };
}

/** Parabolic SAR (Pine's `ta.sar`, line by line). */
export function sar(p: Ohlc, start = 0.02, inc = 0.02, max = 0.2): number[] {
  const { high, low, close } = p;
  const out = new Array<number>(close.length).fill(NaN);
  let result = NaN;
  let maxMin = NaN;
  let acc = NaN;
  let isBelow = false;
  for (let i = 1; i < close.length; i++) {
    let firstTrendBar = false;
    if (i === 1) {
      if (close[1] > close[0]) {
        isBelow = true;
        maxMin = high[1];
        result = low[0];
      } else {
        isBelow = false;
        maxMin = low[1];
        result = high[0];
      }
      firstTrendBar = true;
      acc = start;
    }
    result = result + acc * (maxMin - result);
    if (isBelow) {
      if (result > low[i]) {
        firstTrendBar = true;
        isBelow = false;
        result = Math.max(high[i], maxMin);
        maxMin = low[i];
        acc = start;
      }
    } else if (result < high[i]) {
      firstTrendBar = true;
      isBelow = true;
      result = Math.min(low[i], maxMin);
      maxMin = high[i];
      acc = start;
    }
    if (!firstTrendBar) {
      if (isBelow) {
        if (high[i] > maxMin) {
          maxMin = high[i];
          acc = Math.min(acc + inc, max);
        }
      } else if (low[i] < maxMin) {
        maxMin = low[i];
        acc = Math.min(acc + inc, max);
      }
    }
    if (isBelow) {
      result = Math.min(result, low[i - 1]);
      if (i > 1) result = Math.min(result, low[i - 2]);
    } else {
      result = Math.max(result, high[i - 1]);
      if (i > 1) result = Math.max(result, high[i - 2]);
    }
    out[i] = result;
  }
  return out;
}

/** MACD (12, 26, 9 with EMAs): the line, its signal and the histogram between them. */
export function macd(src: Values, fast = 12, slow = 26, signal = 9) {
  const ef = ema(src, fast);
  const es = ema(src, slow);
  const line = ef.map((v, i) => v - es[i]);
  const sig = ema(line, signal);
  return { macd: line, signal: sig, hist: line.map((v, i) => v - sig[i]) };
}

/** Stochastic (TradingView's built-in): %K smoothed, %D its average. */
export function stochastic(p: Ohlc, periodK = 14, smoothK = 1, periodD = 3) {
  const k = sma(stoch(p.close, p.high, p.low, periodK), smoothK);
  return { k, d: sma(k, periodD) };
}

/** Stochastic RSI (TradingView's built-in). */
export function stochRsi(src: Values, smoothK = 3, smoothD = 3, lengthRsi = 14, lengthStoch = 14) {
  const r = rsi(src, lengthRsi);
  const k = sma(stoch(r, r, r, lengthStoch), smoothK);
  return { k, d: sma(k, smoothD) };
}

/** DMI with ADX (TradingView's built-in). */
export function dmi(p: Ohlc, len = 14, lensig = 14) {
  const up = change(p.high);
  const down = change(p.low).map((v) => -v);
  const plusDm = up.map((u, i) => (!isNum(u) ? NaN : u > down[i] && u > 0 ? u : 0));
  const minusDm = down.map((d, i) => (!isNum(d) ? NaN : d > up[i] && d > 0 ? d : 0));
  const trur = rma(trueRange(p.high, p.low, p.close, false), len);
  const plus = fixnan(rma(plusDm, len).map((v, i) => div(100 * v, trur[i])));
  const minus = fixnan(rma(minusDm, len).map((v, i) => div(100 * v, trur[i])));
  const adx = rma(
    plus.map((v, i) => {
      const s = v + minus[i];
      return Math.abs(v - minus[i]) / (s === 0 ? 1 : s);
    }),
    lensig,
  ).map((v) => 100 * v);
  return { adx, plus, minus };
}

/** Commodity Channel Index on (H + L + C) / 3. */
export function cci(p: Ohlc, n = 20): number[] {
  const src = p.close.map((c, i) => (p.high[i] + p.low[i] + c) / 3);
  const ma = sma(src, n);
  const d = dev(src, n);
  return src.map((v, i) => div(v - ma[i], 0.015 * d[i]));
}

/** Williams %R: where the close sits under the last n bars' high, 0 to −100. */
export function williamsR(p: Ohlc, n = 14): number[] {
  const hh = highest(p.high, n);
  const ll = lowest(p.low, n);
  return p.close.map((c, i) => div(100 * (c - hh[i]), hh[i] - ll[i]));
}

/**
 * MATEA, Moving Average Trend Expansion Analysis (RicardoSantos, Pine v5, MPL-2.0): how far
 * the price has moved from two moving averages, as a percent of the price, each smoothed.
 * `slow` (vs the long average) is the trend, `fast` (vs the short one) the moves inside it.
 * The colour class follows the source's `switch`: 0 rising above zero (green), 1 rising below
 * (olive), 2 falling below (maroon), 3 falling above (orange), 4 otherwise (black).
 */
export function matea(
  src: Values,
  length1 = 1,
  length2 = 24,
  length3 = 120,
  slength1 = 2,
  slength2 = 24,
) {
  const ma1 = sma(src, length1);
  const ma2 = sma(src, length2);
  const ma3 = sma(src, length3);
  const osc1 = ma1.map((v, i) => div(v - ma2[i], src[i]) * 100);
  const osc2 = ma1.map((v, i) => div(v - ma3[i], src[i]) * 100);
  const fast = sma(osc1, slength1);
  const slow = sma(osc2, slength2);
  // Caps analysis: the trend's highest and lowest value so far (from 0, Pine's `nz`), written
  // where the trend (`signal1`) or the fast line (`signal2`) crosses zero.
  const upper: number[] = [];
  const lower: number[] = [];
  for (let i = 0; i < slow.length; i++) {
    const up = i > 0 ? upper[i - 1] : 0;
    const lo = i > 0 ? lower[i - 1] : 0;
    upper.push(slow[i] >= up ? slow[i] : up);
    lower.push(slow[i] <= lo ? slow[i] : lo);
  }
  const slowCross = cross(slow, 0);
  const fastCross = cross(fast, 0);
  return {
    fast,
    slow,
    fastClass: mateaClass(fast),
    slowClass: mateaClass(slow),
    upper,
    lower,
    slowCross,
    fastCross,
    signal1: upper.map((v, i) => (slowCross[i] ? v : NaN)),
    signal2: lower.map((v, i) => (fastCross[i] ? v : NaN)),
    /** The signals' colours: 1 green (its line above zero), −1 maroon. */
    signal1Tone: slow.map((v) => (v > 0 ? 1 : -1)),
    signal2Tone: fast.map((v) => (v > 0 ? 1 : -1)),
  };
}

function mateaClass(x: number[]): number[] {
  return x.map((v, i) => {
    const p = i > 0 ? x[i - 1] : NaN;
    // A comparison with no value is false in Pine, so it falls through to the last case.
    if (v > p && v > 0) return 0;
    if (v > p && v < 0) return 1;
    if (v < p && v < 0) return 2;
    if (v < p && v > 0) return 3;
    return 4;
  });
}
