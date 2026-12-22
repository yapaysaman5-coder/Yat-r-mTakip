/**
 * Göstergeler (docs/02-HESAPLAMA-MOTORU.md §18.11). Each entry turns a chart's bars (open,
 * high, low, close; a line chart gives its closes for all four) into one or more series on
 * the same points, with how they are drawn. The numbers come from `studies.ts`, written
 * from each indicator's published Pine Script source; `NaN` means no value (warming up).
 *
 * New indicators are added by writing their study and registering it here; the screens list
 * whatever is in `INDICATORS`, grouped by `group`.
 */
import { LEVEL_NAMES } from '@/science/ucuzluk/levels';
import * as st from './studies';
import { atr, ema, isNum, rsi as rsiOf, slope, sma, wma, type Values } from './ta';

export { ema, sma } from './ta';

/** Named colours an indicator asks for; the chart's palette decides the exact shade. */
export type Hue =
  | 'auto'
  | 'blue'
  | 'red'
  | 'green'
  | 'yellow'
  | 'orange'
  | 'purple'
  | 'aqua'
  | 'olive'
  | 'maroon'
  /** Pine's `color.black` lines: the chart's quiet ink, so they read on dark themes too. */
  | 'ink';

export interface IndicatorParam {
  key: string;
  label: string;
  value: number;
  min: number;
  max: number;
  /** Step of the − / + buttons (1 when omitted). */
  step?: number;
  /** An on / off switch (0 off, 1 on) instead of − / + buttons. */
  toggle?: boolean;
}

export interface IndicatorOutput {
  id: string;
  /** Name in the legend's reading ("UBYZ", "%K"). */
  name: string;
  values: number[];
  /** `auto`: the colour the chart gives this indicator. */
  color?: Hue;
  /** `histogram`: thin bars from zero; `columns`: wide ones (Pine's `style_columns`). */
  style?: 'line' | 'dots' | 'histogram' | 'columns' | 'cross';
  width?: number;
  dash?: boolean;
  /** Colour per point by slope (1 up, −1 down, 0 flat) with these three hues. */
  tones?: number[];
  toneColors?: [Hue, Hue, Hue];
  /** Bars coloured by class: bar i takes `classColors[classes[i]]` (the source's own rule). */
  classes?: number[];
  classColors?: Hue[];
}

/** A filled area between two outputs, coloured by which is on top. */
export interface IndicatorFill {
  a: string;
  b: string;
  up: 'green' | 'red';
  down: 'green' | 'red';
}

export interface Bars {
  open: Values;
  high: Values;
  low: Values;
  close: Values;
}

export type IndicatorGroup =
  'mavilim' | 'turkish' | 'average' | 'band' | 'oscillator' | 'risk' | 'research';

export const GROUPS: { key: IndicatorGroup; title: string }[] = [
  { key: 'mavilim', title: 'MavilimW ailesi' },
  { key: 'turkish', title: 'Kıvanç Özbilgiç · Anıl Özekşi' },
  { key: 'average', title: 'Hareketli ortalamalar' },
  { key: 'band', title: 'Bantlar ve bulutlar' },
  { key: 'oscillator', title: 'Osilatörler · alt panel' },
  { key: 'risk', title: 'Risk' },
  { key: 'research', title: 'Bu uygulamanın araştırması' },
];

export interface IndicatorDef {
  id: string;
  /** Turkish name shown in the menu. */
  name: string;
  /** Short name on the chart ("HO 50"). */
  short: (params: Record<string, number>) => string;
  group: IndicatorGroup;
  /** Who made it (shown under the name). */
  credit?: string;
  /** Drawn over the price (`main`) or in a pane of its own below it (`pane`). */
  place: 'main' | 'pane';
  /** What the pane's axis shows: percent, a plain number, or the price's own format. */
  format?: 'percent' | 'number' | 'same' | 'level';
  decimals?: number;
  /** `level` format: the names of steps 1…n. */
  levelNames?: readonly string[];
  /**
   * Values come from the screen, not from the bars (Ucuzluk reads a pool of past situations and
   * the asset's market): `compute` is not used.
   */
  external?: true;
  /** Levels drawn as dashed lines across the pane (70 / 30). */
  levels?: number[];
  /** Values the pane's range always holds (0–100 for RSI). */
  bounds?: number[];
  /** Reads the bars' highs and lows (a line chart gives its closes instead). */
  usesRange?: boolean;
  params: IndicatorParam[];
  compute: (bars: Bars, params: Record<string, number>) => IndicatorOutput[];
  fills?: IndicatorFill[];
  /** A few sentences for the info sheet: what it shows and how it is read. */
  about: string;
}

/** Hides values while `hide(i)` holds from the start (a warm-up the source fills with 0). */
function hideStart(values: number[], hide: (i: number) => boolean): number[] {
  const out = values.slice();
  for (let i = 0; i < out.length && hide(i); i++) out[i] = NaN;
  return out;
}

/**
 * VAR starts from 0 (Pine's `nz`): the line is shown once less than 0.1 % of that start is
 * left in it. The numbers themselves are untouched.
 */
const SEED_LEFT = 0.001;

const line = (id: string, name: string, values: number[], more: Partial<IndicatorOutput> = {}) =>
  ({ id, name, values, ...more }) satisfies IndicatorOutput;

const sloped = (
  id: string,
  name: string,
  values: number[],
  colors: [Hue, Hue, Hue],
  width = 2,
): IndicatorOutput => ({ id, name, values, tones: slope(values), toneColors: colors, width });

/** A parameter as Turkish writes it: 1,4 not 1.4. */
const tr = (v: number) => String(v).replace('.', ',');

const MAVILIM_TONES: [Hue, Hue, Hue] = ['blue', 'red', 'yellow'];

export const INDICATORS: Record<string, IndicatorDef> = {
  // ── MavilimW family ────────────────────────────────────────────────────────
  mavilimw: {
    id: 'mavilimw',
    name: 'MavilimW',
    short: (p) => (p.f === 3 && p.s === 5 ? 'MavilimW' : `MavilimW ${p.f},${p.s}`),
    group: 'mavilim',
    credit: 'Fikir @mavilim0732 · Pine: Kıvanç Özbilgiç',
    place: 'main',
    params: [
      { key: 'f', label: '1. uzunluk', value: 3, min: 1, max: 20 },
      { key: 's', label: '2. uzunluk', value: 5, min: 1, max: 30 },
    ],
    compute: (b, p) => [sloped('mavw', 'MavW', st.mavilimW(b.close, p.f, p.s), MAVILIM_TONES)],
    about:
      'Altı ağırlıklı ortalamanın art arda alınmasıyla oluşan, çok yumuşak bir trend çizgisi. Uzunluklar Fibonacci gibi büyür (3, 5, 8, 13, 21, 34). Çizgi yükselirken mavi, düşerken kırmızı, yatayken sarı çizilir.',
  },
  mavw: {
    id: 'mavw',
    name: 'MavW Ortalamaları',
    short: () => 'MavW Ort',
    group: 'mavilim',
    credit: 'Fikir @mavilim0732 · Pine: Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'f', label: '1. uzunluk', value: 3, min: 1, max: 20 },
      { key: 's', label: '2. uzunluk', value: 5, min: 1, max: 30 },
    ],
    compute: (b, p) => {
      const m = st.mavwBands(b, p.f, p.s);
      return [
        sloped('ubyz', 'UBYZ', m.ubyz, MAVILIM_TONES, 1.4),
        sloped('mavw', 'MavW', m.mavw, MAVILIM_TONES),
        sloped('abyz', 'ABYZ', m.abyz, MAVILIM_TONES, 1.4),
      ];
    },
    about:
      'MavilimW üç kez: kapanışta, üst uçta (önceki kapanış ile tepenin büyüğü, UBYZ) ve alt uçta (önceki kapanış ile dibin küçüğü, ABYZ). İki uç arası fiyatın olağan salınım bandını gösterir.',
  },
  a2mk: {
    id: 'a2mk',
    name: 'A2MK',
    short: (p) => `A2MK ${p.pr1},${p.pr2}`,
    group: 'mavilim',
    credit: 'Fikir @mavilim0732 · Pine: Kıvanç Özbilgiç',
    place: 'pane',
    format: 'same',
    usesRange: true,
    params: [
      { key: 'pr1', label: 'EMA 1', value: 10, min: 2, max: 100 },
      { key: 'pr2', label: 'EMA 2', value: 6, min: 2, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.a2mk(b, p.pr1, p.pr2);
      return [
        line('sr1', 'Yeşil', r.sr1, { color: 'green', width: 2 }),
        line('ysl', 'Sarı', r.ysl, { color: 'orange', width: 2 }),
      ];
    },
    about:
      'Orijinalindeki gibi ayrı panelde: yeşil çizgi mumun ortasının üssel ortalaması, sarı çizgi onun son 3 mumdaki en yüksek ya da en düşüğünü izler. Yeşilin sarının üstüne çıkması ve altına inmesi okunur.',
  },
  trendstop: {
    id: 'trendstop',
    name: 'TrendStop',
    short: (p) => `TrendStop ${p.len}`,
    group: 'mavilim',
    credit: 'Fikir @mavilim0732 · Pine: Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [{ key: 'len', label: 'DI uzunluğu', value: 14, min: 2, max: 60 }],
    compute: (b, p) => {
      const r = st.trendStop(b, p.len);
      return [
        line('k2', 'Seviye', r.k2, { color: 'green', width: 1.6 }),
        line('k3', 'Stop', r.k3, { color: 'red', width: 2 }),
      ];
    },
    about:
      'MACD sıfırın üstünde ve +DI −DI’nin üstündeyken son kapanış yeşil seviye olur; kırmızı çizgi onun %2,5 altındaki stop seviyesidir. Orijinalin "normal" modu: VWAP modu hacim ister, uygulamada hacim verisi yok.',
  },

  // ── Kıvanç Özbilgiç · Anıl Özekşi ─────────────────────────────────────────
  ott: {
    id: 'ott',
    name: 'OTT',
    short: (p) => `OTT ${p.length} %${tr(p.percent)}`,
    group: 'turkish',
    credit: 'Anıl Özekşi · Pine: Kıvanç Özbilgiç',
    place: 'main',
    params: [
      { key: 'length', label: 'Periyot', value: 2, min: 1, max: 50 },
      { key: 'percent', label: 'Yüzde', value: 1.4, min: 0.1, max: 20, step: 0.1 },
    ],
    compute: (b, p) => {
      const r = st.ott(b.close, p.length, p.percent);
      const w = st.varSeedWeight(b.close, p.length);
      return [
        line(
          'support',
          'Destek',
          hideStart(r.support, (i) => w[i] > SEED_LEFT),
          { color: 'blue', width: 1.6 },
        ),
        line(
          'ott',
          'OTT',
          hideStart(r.ott, (i) => i < 2 || w[i - 2] > SEED_LEFT),
          { color: 'purple', width: 2 },
        ),
      ];
    },
    about:
      'Optimized Trend Tracker. Mavi destek çizgisi VAR ortalamasıdır; mor OTT çizgisi onun yüzde kadar altında (yükselişte) ya da üstünde (düşüşte) izleyen bir stoptur ve orijinalindeki gibi 2 mum sağa kaydırılmış çizilir. Destek OTT’nin üstündeyken yön yukarı okunur.',
  },
  most: {
    id: 'most',
    name: 'MOST',
    short: (p) => `MOST ${p.length} %${tr(p.percent)}`,
    group: 'turkish',
    credit: 'Anıl Özekşi · Pine: Kıvanç Özbilgiç',
    place: 'main',
    params: [
      { key: 'length', label: 'EMA', value: 3, min: 1, max: 100 },
      { key: 'percent', label: 'Yüzde', value: 2, min: 0.1, max: 20, step: 0.1 },
    ],
    compute: (b, p) => {
      const r = st.most(b.close, p.length, p.percent);
      return [
        line('ex', 'EMA', r.exMov, { color: 'blue', width: 1.4 }),
        line('most', 'MOST', r.most, { color: 'red', width: 2 }),
      ];
    },
    about:
      'Moving Stop Loss: üssel ortalamanın yüzde kadar altında (yükselişte) ya da üstünde (düşüşte) izleyen, geri gitmeyen bir stop. Ortalama MOST’un üstündeyken yön yukarı okunur.',
  },
  hottlott: {
    id: 'hottlott',
    name: 'HOTT · LOTT',
    short: (p) => `HOTT-LOTT ${p.n} %${tr(p.percent)}`,
    group: 'turkish',
    credit: 'Anıl Özekşi · Pine: Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'n', label: 'Tepe/dip mum', value: 10, min: 2, max: 100 },
      { key: 'percent', label: 'Yüzde', value: 0.6, min: 0.1, max: 10, step: 0.1 },
    ],
    compute: (b, p) => {
      const r = st.hottLott(b, 2, p.percent, p.n, p.n);
      const src = st.hottInput(b, p.n, p.n);
      const wh = st.varSeedWeight(src.highs, 2);
      const wl = st.varSeedWeight(src.lows, 2);
      return [
        line(
          'hott',
          'HOTT',
          hideStart(r.hott, (i) => i < 2 || wh[i - 2] > SEED_LEFT),
          { color: 'aqua', width: 1.4 },
        ),
        line(
          'lott',
          'LOTT',
          hideStart(r.lott, (i) => i < 2 || wl[i - 2] > SEED_LEFT),
          { color: 'purple', width: 1.4 },
        ),
      ];
    },
    about:
      'OTT’nin son mumlardaki en yüksek tepeye (HOTT) ve en düşük dibe (LOTT) uygulanmışı. Tepenin HOTT’u, dibin LOTT’u aşması kırılım olarak okunur.',
  },
  alphatrend: {
    id: 'alphatrend',
    name: 'AlphaTrend',
    short: (p) => (p.coeff === 1 ? `AlphaTrend ${p.ap}` : `AlphaTrend ${p.ap} × ${tr(p.coeff)}`),
    group: 'turkish',
    credit: 'Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'coeff', label: 'Çarpan', value: 1, min: 0.1, max: 5, step: 0.1 },
      { key: 'ap', label: 'Periyot', value: 14, min: 2, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.alphaTrend(b, p.coeff, p.ap);
      // Pine's nz() makes the first bars 0 until the RSI first says "up": not shown.
      const at = hideStart(r.at, (i) => r.at[i] === 0 || !isNum(r.at[i]));
      return [
        line('at', 'AT', at, { color: 'blue', width: 2 }),
        line(
          'at2',
          'AT[2]',
          at.map((_, i) => (i >= 2 ? at[i - 2] : NaN)),
          {
            color: 'red',
            width: 2,
          },
        ),
      ];
    },
    fills: [{ a: 'at', b: 'at2', up: 'green', down: 'red' }],
    about:
      'ATR’ye göre tepenin üstünde ya da dibin altında duran, yalnızca trend yönünde ilerleyen çizgi; iki mum öncesiyle arası yeşil (yükseliş) ya da kırmızı (düşüş) boyanır. Orijinalin "hacim verisi yok" modu: yönü RSI ≥ 50 belirler.',
  },
  supertrend: {
    id: 'supertrend',
    name: 'SuperTrend',
    short: (p) => `SuperTrend ${p.n} × ${tr(p.m)}`,
    group: 'turkish',
    credit: 'Pine: Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'n', label: 'ATR periyodu', value: 10, min: 2, max: 100 },
      { key: 'm', label: 'Çarpan', value: 3, min: 0.5, max: 10, step: 0.1 },
    ],
    compute: (b, p) => {
      const r = st.superTrend(b, p.n, p.m);
      return [
        line('up', 'Yükseliş', r.up, { color: 'green', width: 2 }),
        line('down', 'Düşüş', r.down, { color: 'red', width: 2 }),
      ];
    },
    about:
      'Mumun ortasından ATR × çarpan uzaklıkta, yalnızca daralan bir bant. Yükselişte alttaki yeşil çizgi, düşüşte üstteki kırmızı çizgi çizilir; kapanışın çizgiyi kesmesi yönü değiştirir.',
  },
  t3: {
    id: 't3',
    name: 'Tillson T3',
    short: (p) => (p.v === 0.7 ? `T3 ${p.n}` : `T3 ${p.n} × ${tr(p.v)}`),
    group: 'turkish',
    credit: 'Tim Tillson · Pine: Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'n', label: 'Uzunluk', value: 8, min: 2, max: 100 },
      { key: 'v', label: 'Hacim faktörü', value: 0.7, min: 0.1, max: 1, step: 0.05 },
    ],
    compute: (b, p) => [sloped('t3', 'T3', st.t3(b, p.n, p.v), ['green', 'red', 'yellow'])],
    about:
      'Altı üssel ortalamanın hacim faktörüyle harmanlanması: gecikmesi az, yumuşak bir ortalama. Yükselirken yeşil, düşerken kırmızı çizilir.',
  },
  stop: {
    id: 'stop',
    name: 'İzleyen stop',
    short: () => 'Stop',
    group: 'turkish',
    credit: 'Kıvanç Özbilgiç',
    place: 'main',
    usesRange: true,
    params: [],
    compute: (b) => [
      line('stop', 'Stop', st.stopLevel(b), { color: 'orange', width: 1.6, dash: true }),
    ],
    about:
      'Dibi bir önceki mumdan yüksek olan sondan ikinci mumun önceki dibi. MavilimW ile birlikte kullanılan basit izleyen stop seviyesi.',
  },

  // ── Moving averages ────────────────────────────────────────────────────────
  sma: {
    id: 'sma',
    name: 'Basit ortalama (SMA)',
    short: (p) => `HO ${p.n}`,
    group: 'average',
    place: 'main',
    params: [{ key: 'n', label: 'Mum', value: 50, min: 2, max: 400 }],
    compute: (b, p) => [line('sma', 'HO', sma(b.close, p.n))],
    about:
      'Son n mumun kapanış ortalaması. Fiyat ortalamanın üstündeyse yön yukarı, altındaysa aşağı okunur; 50 ve 200 en çok bakılanlardır.',
  },
  ema: {
    id: 'ema',
    name: 'Üssel ortalama (EMA)',
    short: (p) => `ÜO ${p.n}`,
    group: 'average',
    place: 'main',
    params: [{ key: 'n', label: 'Mum', value: 20, min: 2, max: 400 }],
    compute: (b, p) => [line('ema', 'ÜO', ema(b.close, p.n))],
    about: 'Yakın mumlara daha çok ağırlık veren ortalama; yön değişimini daha erken gösterir.',
  },
  wma: {
    id: 'wma',
    name: 'Ağırlıklı ortalama (WMA)',
    short: (p) => `AO ${p.n}`,
    group: 'average',
    place: 'main',
    params: [{ key: 'n', label: 'Mum', value: 9, min: 2, max: 400 }],
    compute: (b, p) => [line('wma', 'AO', wma(b.close, p.n))],
    about: 'En yeni mum n, en eskisi 1 ağırlıkla: fiyatı EMA’dan da yakından izler.',
  },
  hma: {
    id: 'hma',
    name: 'Hull ortalaması (HMA)',
    short: (p) => `HMA ${p.n}`,
    group: 'average',
    place: 'main',
    params: [{ key: 'n', label: 'Mum', value: 9, min: 2, max: 400 }],
    compute: (b, p) => [line('hma', 'HMA', st.hma(b.close, p.n))],
    about: 'Alan Hull’un ortalaması: ağırlıklı ortalamalarla gecikmeyi neredeyse sıfırlar.',
  },

  // ── Bands and clouds ───────────────────────────────────────────────────────
  bollinger: {
    id: 'bollinger',
    name: 'Bollinger bantları',
    short: (p) => (p.k === 2 ? `BB ${p.n}` : `BB ${p.n} × ${tr(p.k)}`),
    group: 'band',
    place: 'main',
    params: [
      { key: 'n', label: 'Mum', value: 20, min: 5, max: 200 },
      { key: 'k', label: 'Sapma', value: 2, min: 0.5, max: 5, step: 0.1 },
    ],
    compute: (b, p) => {
      const r = st.bollinger(b.close, p.n, p.k);
      return [
        line('upper', 'Üst', r.upper, { width: 1, dash: true }),
        line('mid', 'Orta', r.mid, { width: 1.4 }),
        line('lower', 'Alt', r.lower, { width: 1, dash: true }),
      ];
    },
    about: 'Ortalamanın iki yanında oynaklığa göre genişleyip daralan bant (k standart sapma).',
  },
  keltner: {
    id: 'keltner',
    name: 'Keltner kanalı',
    short: (p) => `KC ${p.n}`,
    group: 'band',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'n', label: 'EMA', value: 20, min: 2, max: 200 },
      { key: 'k', label: 'Çarpan', value: 2, min: 0.5, max: 5, step: 0.1 },
      { key: 'atr', label: 'ATR', value: 10, min: 2, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.keltner(b, p.n, p.k, p.atr);
      return [
        line('upper', 'Üst', r.upper, { width: 1, dash: true }),
        line('mid', 'Orta', r.mid, { width: 1.4 }),
        line('lower', 'Alt', r.lower, { width: 1, dash: true }),
      ];
    },
    about: 'Üssel ortalamanın iki yanında ATR × çarpan uzaklıkta kanal.',
  },
  donchian: {
    id: 'donchian',
    name: 'Donchian kanalı',
    short: (p) => `DC ${p.n}`,
    group: 'band',
    place: 'main',
    usesRange: true,
    params: [{ key: 'n', label: 'Mum', value: 20, min: 2, max: 400 }],
    compute: (b, p) => {
      const r = st.donchian(b, p.n);
      return [
        line('upper', 'Üst', r.upper, { width: 1.2 }),
        line('mid', 'Orta', r.mid, { width: 1, dash: true }),
        line('lower', 'Alt', r.lower, { width: 1.2 }),
      ];
    },
    about: 'Son n mumun en yüksek tepesi ve en düşük dibi; kırılımlar bu çizgilerle okunur.',
  },
  ichimoku: {
    id: 'ichimoku',
    name: 'Ichimoku bulutu',
    short: () => 'Ichimoku',
    group: 'band',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'conv', label: 'Tenkan', value: 9, min: 2, max: 100 },
      { key: 'base', label: 'Kijun', value: 26, min: 2, max: 200 },
      { key: 'span', label: 'Senkou B', value: 52, min: 2, max: 300 },
      { key: 'disp', label: 'Kaydırma', value: 26, min: 1, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.ichimoku(b, p.conv, p.base, p.span, p.disp);
      return [
        line('spanA', 'Senkou A', r.spanA, { color: 'green', width: 1 }),
        line('spanB', 'Senkou B', r.spanB, { color: 'red', width: 1 }),
        line('tenkan', 'Tenkan', r.tenkan, { color: 'blue', width: 1.4 }),
        line('kijun', 'Kijun', r.kijun, { color: 'red', width: 1.4 }),
        line('lagging', 'Chikou', r.lagging, { color: 'green', width: 1, dash: true }),
      ];
    },
    fills: [{ a: 'spanA', b: 'spanB', up: 'green', down: 'red' }],
    about:
      'Tenkan (9) ve Kijun (26) orta noktaları; bulut ikisinin ortasıyla 52 mumun ortasından oluşur ve 25 mum ileri çizilir (son mumun sağına taşar). Chikou kapanışı 25 mum geri gösterir.',
  },
  sar: {
    id: 'sar',
    name: 'Parabolik SAR',
    short: () => 'SAR',
    group: 'band',
    place: 'main',
    usesRange: true,
    params: [
      { key: 'start', label: 'Başlangıç', value: 0.02, min: 0.01, max: 0.2, step: 0.01 },
      { key: 'inc', label: 'Artış', value: 0.02, min: 0.01, max: 0.2, step: 0.01 },
      { key: 'max', label: 'En çok', value: 0.2, min: 0.05, max: 1, step: 0.05 },
    ],
    compute: (b, p) => [
      line('sar', 'SAR', st.sar(b, p.start, p.inc, p.max), { style: 'dots', width: 1.6 }),
    ],
    about:
      'Fiyatın altında (yükselişte) ya da üstünde (düşüşte) her mum hızlanarak yaklaşan noktalar; fiyat noktaya değince taraf değiştirir.',
  },

  // ── Oscillators ────────────────────────────────────────────────────────────
  rsi: {
    id: 'rsi',
    name: 'RSI',
    short: (p) => `RSI ${p.n}`,
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 0,
    levels: [70, 30],
    bounds: [0, 100],
    params: [{ key: 'n', label: 'Mum', value: 14, min: 2, max: 100 }],
    compute: (b, p) => [line('rsi', 'RSI', rsiOf(b.close, p.n), { color: 'purple', width: 1.4 })],
    about:
      'Son mumlardaki yükselişlerin düşüşlere oranı (0–100). 70 üstü hızlı yükselişi, 30 altı hızlı düşüşü gösterir.',
  },
  macd: {
    id: 'macd',
    name: 'MACD',
    short: (p) => `MACD ${p.fast},${p.slow},${p.signal}`,
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 2,
    bounds: [0],
    params: [
      { key: 'fast', label: 'Hızlı', value: 12, min: 2, max: 100 },
      { key: 'slow', label: 'Yavaş', value: 26, min: 3, max: 200 },
      { key: 'signal', label: 'Sinyal', value: 9, min: 2, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.macd(b.close, p.fast, p.slow, p.signal);
      return [
        line('macd', 'MACD', r.macd, { color: 'blue', width: 1.4 }),
        line('signal', 'Sinyal', r.signal, { color: 'orange', width: 1.4 }),
        line('hist', 'Histogram', r.hist, { style: 'histogram' }),
      ];
    },
    about:
      'Hızlı ve yavaş üssel ortalamanın farkı (mavi) ve onun ortalaması (turuncu); çubuklar aradaki fark. Çubuk büyürken koyu, küçülürken açık renk çizilir.',
  },
  matea: {
    id: 'matea',
    name: 'MATEA',
    short: (p) =>
      p.length2 === 24 && p.length3 === 120 && p.slength1 === 2 && p.slength2 === 24
        ? 'MATEA'
        : `MATEA ${p.length2},${p.length3}`,
    group: 'oscillator',
    credit: 'Moving Average Trend Expansion Analysis · RicardoSantos',
    place: 'pane',
    format: 'number',
    decimals: 2,
    levels: [1, 0, -1],
    bounds: [0],
    params: [
      { key: 'length1', label: '1. ortalama', value: 1, min: 1, max: 50 },
      { key: 'length2', label: '2. ortalama', value: 24, min: 2, max: 200 },
      { key: 'length3', label: '3. ortalama', value: 120, min: 2, max: 400 },
      { key: 'slength1', label: 'Hızlı yumuşatma', value: 2, min: 1, max: 50 },
      { key: 'slength2', label: 'Yavaş yumuşatma', value: 24, min: 1, max: 100 },
      { key: 'signals', label: 'Sinyal işaretleri', value: 0, min: 0, max: 1, toggle: true },
    ],
    compute: (b, p) => {
      const r = st.matea(b.close, p.length1, p.length2, p.length3, p.slength1, p.slength2);
      const colors: Hue[] = ['green', 'olive', 'maroon', 'orange', 'ink'];
      return [
        line('slow', 'Trend', r.slow, {
          style: 'columns',
          classes: r.slowClass,
          classColors: colors,
        }),
        line('fast', 'Hızlı', r.fast, {
          style: 'histogram',
          width: 2,
          classes: r.fastClass,
          classColors: colors,
        }),
        line('slowLine', 'Trend', r.slow, { color: 'ink', width: 1 }),
        line('fastLine', 'Hızlı', r.fast, { color: 'ink', width: 1 }),
        // The source's signals (hidden there by default): crosses at the caps, width 4.
        ...(p.signals === 1
          ? [
              line('signal1', 'Sinyal 1', r.signal1, {
                style: 'cross',
                width: 4,
                tones: r.signal1Tone,
                toneColors: ['green', 'maroon', 'maroon'] as [Hue, Hue, Hue],
              }),
              line('signal2', 'Sinyal 2', r.signal2, {
                style: 'cross',
                width: 4,
                tones: r.signal2Tone,
                toneColors: ['green', 'maroon', 'maroon'] as [Hue, Hue, Hue],
              }),
            ]
          : []),
      ];
    },
    about:
      'Fiyatın iki hareketli ortalamadan ne kadar uzaklaştığı, fiyatın yüzdesi olarak (1. ortalama 1 iken fiyatın kendisi). Geniş sütunlar 120 günlük ortalamaya göre uzun trendi, ince çubuklar 24 günlüğe göre trend içindeki hızlı hareketleri gösterir. Renkler kaynaktaki gibidir: sıfırın üstünde yükselen yeşil, düşen turuncu; sıfırın altında düşen bordo, yükselen zeytin yeşili. 0 ve ±1 çizgileri yön ve aşırılık için referanstır. Ayarlardan açılan sinyal işaretleri (kaynakta da varsayılan kapalı): trend sıfırı kestiğinde trendin şimdiye kadarki en yüksek değerinde, hızlı çizgi sıfırı kestiğinde trendin en düşük değerinde bir artı; kesen çizgi sıfırın üstündeyse yeşil, altındaysa bordo.',
  },
  stoch: {
    id: 'stoch',
    name: 'Stokastik',
    short: (p) => `Stoch ${p.k},${p.smooth},${p.d}`,
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 0,
    levels: [80, 20],
    bounds: [0, 100],
    usesRange: true,
    params: [
      { key: 'k', label: '%K', value: 14, min: 2, max: 100 },
      { key: 'smooth', label: 'Yumuşatma', value: 1, min: 1, max: 20 },
      { key: 'd', label: '%D', value: 3, min: 1, max: 20 },
    ],
    compute: (b, p) => {
      const r = st.stochastic(b, p.k, p.smooth, p.d);
      return [
        line('k', '%K', r.k, { color: 'blue', width: 1.4 }),
        line('d', '%D', r.d, { color: 'orange', width: 1.2 }),
      ];
    },
    about:
      'Kapanışın son n mumun tepe–dip aralığındaki yeri (0–100). 80 üstü ve 20 altı uç bölgeler.',
  },
  stochrsi: {
    id: 'stochrsi',
    name: 'Stokastik RSI',
    short: () => 'Stoch RSI',
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 0,
    levels: [80, 20],
    bounds: [0, 100],
    params: [
      { key: 'k', label: '%K', value: 3, min: 1, max: 20 },
      { key: 'd', label: '%D', value: 3, min: 1, max: 20 },
      { key: 'rsi', label: 'RSI', value: 14, min: 2, max: 100 },
      { key: 'stoch', label: 'Stokastik', value: 14, min: 2, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.stochRsi(b.close, p.k, p.d, p.rsi, p.stoch);
      return [
        line('k', '%K', r.k, { color: 'blue', width: 1.4 }),
        line('d', '%D', r.d, { color: 'orange', width: 1.2 }),
      ];
    },
    about: 'RSI’nın kendi aralığındaki yeri: RSI’dan daha hızlı ve keskin bir osilatör.',
  },
  dmi: {
    id: 'dmi',
    name: 'ADX · DMI',
    short: (p) => `ADX ${p.n}`,
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 0,
    levels: [25],
    bounds: [0],
    usesRange: true,
    params: [
      { key: 'n', label: 'DI', value: 14, min: 2, max: 100 },
      { key: 'sig', label: 'ADX', value: 14, min: 2, max: 100 },
    ],
    compute: (b, p) => {
      const r = st.dmi(b, p.n, p.sig);
      return [
        line('adx', 'ADX', r.adx, { color: 'purple', width: 1.6 }),
        line('plus', '+DI', r.plus, { color: 'green', width: 1.2 }),
        line('minus', '−DI', r.minus, { color: 'red', width: 1.2 }),
      ];
    },
    about:
      'ADX trendin gücünü (yönünü değil) ölçer; 25 üstü belirgin trend sayılır. +DI −DI’nin üstündeyse yükseliş baskın.',
  },
  cci: {
    id: 'cci',
    name: 'CCI',
    short: (p) => `CCI ${p.n}`,
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 0,
    levels: [100, -100],
    bounds: [0],
    usesRange: true,
    params: [{ key: 'n', label: 'Mum', value: 20, min: 2, max: 200 }],
    compute: (b, p) => [line('cci', 'CCI', st.cci(b, p.n), { color: 'aqua', width: 1.4 })],
    about: 'Tipik fiyatın ortalamasından sapması; ±100 dışı olağan dışı hareket sayılır.',
  },
  willr: {
    id: 'willr',
    name: 'Williams %R',
    short: (p) => `%R ${p.n}`,
    group: 'oscillator',
    place: 'pane',
    format: 'number',
    decimals: 0,
    levels: [-20, -80],
    bounds: [0, -100],
    usesRange: true,
    params: [{ key: 'n', label: 'Mum', value: 14, min: 2, max: 200 }],
    compute: (b, p) => [line('r', '%R', st.williamsR(b, p.n), { color: 'purple', width: 1.4 })],
    about:
      'Kapanışın son n mumun tepesine uzaklığı (0 ile −100). −20 üstü ve −80 altı uç bölgeler.',
  },
  atr: {
    id: 'atr',
    name: 'ATR',
    short: (p) => `ATR ${p.n}`,
    group: 'oscillator',
    place: 'pane',
    format: 'same',
    usesRange: true,
    params: [{ key: 'n', label: 'Mum', value: 14, min: 2, max: 200 }],
    compute: (b, p) => [
      line('atr', 'ATR', atr(b.high, b.low, b.close, p.n), { color: 'orange', width: 1.4 }),
    ],
    about: 'Ortalama gerçek aralık: bir mumun tipik oynaklığı, fiyat biriminde.',
  },

  // ── Risk ───────────────────────────────────────────────────────────────────
  drawdown: {
    id: 'drawdown',
    name: 'Zirveden düşüş',
    short: () => 'Zirveden düşüş',
    group: 'risk',
    place: 'pane',
    format: 'percent',
    bounds: [0],
    params: [],
    compute: (b) => [line('drawdown', 'Düşüş', drawdown(b.close))],
    about: 'Her mumda, o güne kadarki en yüksek seviyenin ne kadar altında olunduğu.',
  },
  // ── Our own research ───────────────────────────────────────────────────────
  ucuzluk: {
    id: 'ucuzluk',
    name: 'Ucuzluk',
    short: () => 'Ucuzluk',
    group: 'research',
    credit: 'Benzer geçmiş durumlar · haftalık',
    place: 'pane',
    format: 'level',
    levelNames: LEVEL_NAMES,
    bounds: [0, LEVEL_NAMES.length],
    params: [],
    external: true,
    compute: () => [],
    about:
      'Her hafta, varlığın durumunu (son bir yıldaki sırası, iki yıllık ortalamaya uzaklığı, zirveden düşüşü, bir yıllık değişimi) geçmişteki benzer 20 durumla karşılaştırır ve bunların kaçının sonradan iki yılın dibine yakın çıktığına bakar. Sonuç dört kademeyle gösterilir. Al-sat sinyali ya da yatırım tavsiyesi değildir; sınama sonuçları ve benzer durumlar Neden? sayfasında.',
  },
};

/** Fall from the highest point so far (0 at a new high, −0.12 = 12 % below the peak). */
export function drawdown(values: Values): number[] {
  let peak = -Infinity;
  return values.map((v) => {
    if (!isNum(v)) return NaN;
    if (v > peak) peak = v;
    return peak > 0 ? v / peak - 1 : 0;
  });
}

/** Bollinger bands (kept for callers of the first version). */
export const bollinger = st.bollinger;
/** RSI (kept for callers of the first version). */
export const rsi = rsiOf;

/** Default parameters of an indicator. */
export function defaultParams(id: string): Record<string, number> {
  const def = INDICATORS[id];
  return Object.fromEntries((def?.params ?? []).map((p) => [p.key, p.value]));
}

/** A choice's parameters: its own over the defaults, kept inside each parameter's limits. */
export function paramsOf(id: string, own?: Record<string, number>): Record<string, number> {
  const def = INDICATORS[id];
  const out = defaultParams(id);
  for (const p of def?.params ?? []) {
    const v = own?.[p.key];
    if (typeof v === 'number' && Number.isFinite(v))
      out[p.key] = Math.min(p.max, Math.max(p.min, v));
  }
  return out;
}

/** Bars from closes only (a line chart): high, low and open are the close. */
export const closeBars = (close: Values): Bars => ({ open: close, high: close, low: close, close });
