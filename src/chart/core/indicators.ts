/**
 * Göstergeler. Each indicator turns a series (closes, values or a return index) into one or
 * more series on the same points; `NaN` until it has enough points. New indicators are added
 * by writing a `compute` and registering it in `INDICATORS`; the screens list what is here.
 */

export interface IndicatorParam {
  key: string;
  label: string;
  value: number;
  min: number;
  max: number;
}

export interface IndicatorOutput {
  id: string;
  values: number[];
}

export interface IndicatorDef {
  id: string;
  /** Turkish name shown in the menu. */
  name: string;
  /** Short name on the chart ("HO 50"). */
  short: (params: Record<string, number>) => string;
  /** Drawn over the price (`main`) or in a pane of its own below it (`pane`). */
  place: 'main' | 'pane';
  /** What the pane's axis shows. */
  format?: 'percent' | 'number' | 'same';
  params: IndicatorParam[];
  compute: (values: readonly number[], params: Record<string, number>) => IndicatorOutput[];
  /** One sentence for the info sheet. */
  about: string;
}

const isNum = (v: number) => Number.isFinite(v);

/** Simple moving average over `n` points. */
export function sma(values: readonly number[], n: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let sum = 0;
  let count = 0;
  const window: number[] = [];
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (!isNum(v)) {
      window.length = 0;
      sum = 0;
      count = 0;
      continue;
    }
    window.push(v);
    sum += v;
    count++;
    if (count > n) {
      sum -= window.shift()!;
      count--;
    }
    if (count === n) out[i] = sum / n;
  }
  return out;
}

/** Exponential moving average (smoothing 2 / (n + 1)), seeded with the first SMA. */
export function ema(values: readonly number[], n: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const k = 2 / (n + 1);
  let prev = NaN;
  let seed = 0;
  let seen = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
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
    prev = v * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** Fall from the highest point so far (0 at a new high, −0.12 = 12 % below the peak). */
export function drawdown(values: readonly number[]): number[] {
  let peak = -Infinity;
  return values.map((v) => {
    if (!isNum(v)) return NaN;
    if (v > peak) peak = v;
    return peak > 0 ? v / peak - 1 : 0;
  });
}

/** Bollinger bands: SMA ± k standard deviations over `n` points. */
export function bollinger(values: readonly number[], n: number, k: number) {
  const mid = sma(values, n);
  const upper = new Array<number>(values.length).fill(NaN);
  const lower = new Array<number>(values.length).fill(NaN);
  for (let i = n - 1; i < values.length; i++) {
    if (!isNum(mid[i])) continue;
    let s = 0;
    for (let j = i - n + 1; j <= i; j++) s += (values[j] - mid[i]) ** 2;
    const sd = Math.sqrt(s / n);
    upper[i] = mid[i] + k * sd;
    lower[i] = mid[i] - k * sd;
  }
  return { mid, upper, lower };
}

/** Relative strength index (Wilder's smoothing) over `n` points, 0–100. */
export function rsi(values: readonly number[], n: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let gain = 0;
  let loss = 0;
  let steps = 0;
  for (let i = 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    if (!isNum(d)) continue;
    const g = Math.max(0, d);
    const l = Math.max(0, -d);
    steps++;
    if (steps <= n) {
      gain += g / n;
      loss += l / n;
      if (steps < n) continue;
    } else {
      gain = (gain * (n - 1) + g) / n;
      loss = (loss * (n - 1) + l) / n;
    }
    out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
  }
  return out;
}

export const INDICATORS: Record<string, IndicatorDef> = {
  sma: {
    id: 'sma',
    name: 'Hareketli ortalama',
    short: (p) => `HO ${p.n}`,
    place: 'main',
    params: [{ key: 'n', label: 'Gün', value: 50, min: 2, max: 400 }],
    compute: (v, p) => [{ id: 'sma', values: sma(v, p.n) }],
    about:
      'Son n günün ortalaması. Fiyat ortalamanın üstündeyse yön yukarı, altındaysa aşağı okunur.',
  },
  ema: {
    id: 'ema',
    name: 'Üssel ortalama',
    short: (p) => `ÜO ${p.n}`,
    place: 'main',
    params: [{ key: 'n', label: 'Gün', value: 20, min: 2, max: 400 }],
    compute: (v, p) => [{ id: 'ema', values: ema(v, p.n) }],
    about: 'Yakın günlere daha çok ağırlık veren ortalama; yön değişimini daha erken gösterir.',
  },
  bollinger: {
    id: 'bollinger',
    name: 'Bollinger bantları',
    short: (p) => `BB ${p.n}`,
    place: 'main',
    params: [
      { key: 'n', label: 'Gün', value: 20, min: 5, max: 200 },
      { key: 'k', label: 'Sapma', value: 2, min: 1, max: 4 },
    ],
    compute: (v, p) => {
      const b = bollinger(v, p.n, p.k);
      return [
        { id: 'upper', values: b.upper },
        { id: 'mid', values: b.mid },
        { id: 'lower', values: b.lower },
      ];
    },
    about: 'Ortalamanın iki yanında oynaklığa göre genişleyip daralan bant.',
  },
  drawdown: {
    id: 'drawdown',
    name: 'Zirveden düşüş',
    short: () => 'Zirveden düşüş',
    place: 'pane',
    format: 'percent',
    params: [],
    compute: (v) => [{ id: 'drawdown', values: drawdown(v) }],
    about: 'Her gün, o güne kadarki en yüksek seviyenin ne kadar altında olunduğu.',
  },
  rsi: {
    id: 'rsi',
    name: 'RSI',
    short: (p) => `RSI ${p.n}`,
    place: 'pane',
    format: 'number',
    params: [{ key: 'n', label: 'Gün', value: 14, min: 2, max: 100 }],
    compute: (v, p) => [{ id: 'rsi', values: rsi(v, p.n) }],
    about:
      'Son günlerdeki yükselişlerin düşüşlere oranı (0–100). 70 üstü hızlı yükselişi, 30 altı hızlı düşüşü gösterir.',
  },
};

/** Default parameters of an indicator. */
export function defaultParams(id: string): Record<string, number> {
  const def = INDICATORS[id];
  return Object.fromEntries((def?.params ?? []).map((p) => [p.key, p.value]));
}
