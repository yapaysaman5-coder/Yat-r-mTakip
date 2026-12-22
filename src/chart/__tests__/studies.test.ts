/**
 * Göstergelerin doğruluğu (docs/02-HESAPLAMA-MOTORU.md §18.11).
 *
 * `fixtures/pine-studies.json` holds 300 bars (with a flat stretch where ranges are zero) and
 * what a bar-by-bar Pine Script emulator gives for every indicator on them. The emulator
 * (`scripts/pine/emulator.py`) is a separate implementation: each indicator there is its
 * published Pine source translated statement by statement, each built-in is the Pine
 * reference's own definition. Regenerate with:
 *
 *   python3 scripts/pine/emulator.py /tmp/full.json
 *   python3 scripts/pine/fixture.py /tmp/full.json src/chart/__tests__/fixtures/pine-studies.json
 */
import { describe, expect, it } from '@jest/globals';

import {
  traceCloud,
  traceDots,
  traceHistogram,
  traceTonedLine,
  type PaneScale,
  type PathSink,
} from '../core/geometry';
import { INDICATORS } from '../core/indicators';
import * as st from '../core/studies';
import {
  atr,
  change,
  div,
  ema,
  fixnan,
  highest,
  rma,
  rsi,
  shift,
  slope,
  sma,
  stdev,
  sum,
  trueRange,
  valuewhen,
  wma,
} from '../core/ta';
import { choiceKey, fullAssetModel, type FullPalette } from '../models/full';
import fixture from './fixtures/pine-studies.json';

const bars = fixture.bars as number[][];
const p = {
  open: bars.map((b) => b[0]),
  high: bars.map((b) => b[1]),
  low: bars.map((b) => b[2]),
  close: bars.map((b) => b[3]),
};

function ours(): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  const b = st.mavwBands(p);
  Object.assign(out, { mavw: b.mavw, ubyz: b.ubyz, abyz: b.abyz });
  const a2 = st.a2mk(p);
  Object.assign(out, { a2_sr1: a2.sr1, a2_ysl: a2.ysl });
  const ts = st.trendStop(p);
  Object.assign(out, { ts_k2: ts.k2, ts_k3: ts.k3 });
  const o = st.ott(p.close);
  Object.assign(out, { ott_support: o.support, ott_ott: o.ott });
  const m = st.most(p.close);
  Object.assign(out, { most_ex: m.exMov, most_most: m.most });
  const hl = st.hottLott(p);
  Object.assign(out, { hott: hl.hott, lott: hl.lott });
  const at = st.alphaTrend(p);
  Object.assign(out, { at: at.at, at2: at.at2 });
  const su = st.superTrend(p);
  Object.assign(out, { st_up: su.up, st_down: su.down });
  Object.assign(out, {
    t3: st.t3(p),
    stop: st.stopLevel(p),
    hma: st.hma(p.close, 9),
    wma: wma(p.close, 9),
  });
  const bb = st.bollinger(p.close, 20, 2);
  Object.assign(out, { bb_mid: bb.mid, bb_upper: bb.upper, bb_lower: bb.lower });
  const kc = st.keltner(p);
  Object.assign(out, { kc_mid: kc.mid, kc_upper: kc.upper, kc_lower: kc.lower });
  const dc = st.donchian(p);
  Object.assign(out, { dc_mid: dc.mid, dc_upper: dc.upper, dc_lower: dc.lower });
  const ic = st.ichimoku(p);
  // The emulator gives the leading spans on their own bar; the chart draws them 25 ahead.
  Object.assign(out, {
    ich_tenkan: ic.tenkan,
    ich_kijun: ic.kijun,
    ich_leadA: ic.spanA.slice(25),
    ich_leadB: ic.spanB.slice(25),
  });
  const mc = st.macd(p.close);
  Object.assign(out, { macd: mc.macd, macd_signal: mc.signal, macd_hist: mc.hist });
  const sk = st.stochastic(p);
  Object.assign(out, { stoch_k: sk.k, stoch_d: sk.d });
  const sr = st.stochRsi(p.close);
  Object.assign(out, { srsi_k: sr.k, srsi_d: sr.d });
  const dm = st.dmi(p);
  Object.assign(out, { dmi_adx: dm.adx, dmi_plus: dm.plus, dmi_minus: dm.minus });
  Object.assign(out, {
    atr: atr(p.high, p.low, p.close, 14),
    cci: st.cci(p),
    willr: st.williamsR(p),
    rsi: rsi(p.close, 14),
    sar: st.sar(p),
  });
  const mt = st.matea(p.close);
  Object.assign(out, {
    matea_sm1: mt.fast,
    matea_sm2: mt.slow,
    matea_c1: mt.fastClass,
    matea_c2: mt.slowClass,
    matea_upper: mt.upper,
    matea_lower: mt.lower,
    matea_x1: mt.slowCross.map(Number),
    matea_x2: mt.fastCross.map(Number),
  });
  return out;
}

describe('indicators match the Pine emulator', () => {
  const mine = ours();
  const expected = fixture.expected as Record<string, (number | null)[]>;
  const index = fixture.index as number[];

  it('covers every series the emulator computes', () => {
    expect(Object.keys(expected).sort()).toEqual(Object.keys(mine).sort());
    expect(Object.keys(expected).length).toBeGreaterThanOrEqual(57);
  });

  for (const key of Object.keys(expected)) {
    it(key, () => {
      const got = mine[key];
      const misses: string[] = [];
      index.forEach((i, k) => {
        const e = expected[key][k];
        const g = got[i];
        if (e === null) {
          if (Number.isFinite(g)) misses.push(`[${i}] expected no value, got ${g}`);
        } else if (!(Math.abs(g - e) <= 1e-9 * Math.max(1, Math.abs(e)))) {
          misses.push(`[${i}] expected ${e}, got ${g}`);
        }
      });
      expect(misses).toEqual([]);
      // Real numbers, not a series of gaps.
      expect(expected[key].filter((v) => v !== null).length).toBeGreaterThan(40);
    });
  }
});

describe('Pine built-ins', () => {
  it('follow Pine on small, hand-checked inputs', () => {
    expect(sma([1, 2, 3, 4, NaN, 6, 7], 2)).toEqual([NaN, 1.5, 2.5, 3.5, NaN, NaN, 6.5]);
    expect(sum([1, 2, 3], 2)).toEqual([NaN, 3, 5]);
    // EMA / RMA start from the first SMA.
    expect(ema([2, 4, 6, 8], 2)[1]).toBe(3);
    expect(ema([2, 4, 6, 8], 2)[2]).toBeCloseTo(6 * (2 / 3) + 3 / 3, 12);
    expect(rma([2, 4, 6, 8], 2)[2]).toBe(4.5);
    // WMA: newest weighs most.
    expect(wma([1, 2, 3], 3)[2]).toBeCloseTo((1 + 4 + 9) / 6, 12);
    expect(wma([1, NaN, 3, 4], 2)).toEqual([NaN, NaN, NaN, (3 + 8) / 3]);
    expect(highest([3, 1, 2, 5], 2)).toEqual([NaN, 3, 2, 5]);
    expect(stdev([1, 1, 1, 3], 2)[3]).toBe(1);
    expect(change([1, 4, 2])).toEqual([NaN, 3, -2]);
    expect(shift([1, 2, 3], 2)).toEqual([NaN, NaN, 1]);
    expect(fixnan([NaN, 1, NaN, 2])).toEqual([NaN, 1, 1, 2]);
    expect(valuewhen([true, false, true, false], [10, 20, 30, 40], 0)).toEqual([10, 10, 30, 30]);
    expect(valuewhen([true, false, true, false], [10, 20, 30, 40], 1)).toEqual([NaN, NaN, 10, 10]);
    // Division by zero is Pine's na, never Infinity.
    expect(div(1, 0)).toBeNaN();
    expect(slope([1, 2, 2, 1])).toEqual([0, 1, 0, -1]);
    // True range: missing on the first bar unless asked otherwise.
    expect(trueRange([5, 6], [3, 4], [4, 5], false)).toEqual([NaN, 2]);
    expect(trueRange([5, 6], [3, 4], [4, 5], true)).toEqual([2, 2]);
    expect(rsi([1, 2, 3, 4], 2)[3]).toBe(100);
    expect(rsi([4, 3, 2, 1], 2)[3]).toBe(0);
  });
});

describe('the studies themselves', () => {
  it('MavilimW starts after its six averages (3+5+8+13+21+34 − 5 bars)', () => {
    const m = st.mavilimW(p.close);
    expect(Number.isNaN(m[77])).toBe(true);
    expect(Number.isFinite(m[78])).toBe(true);
    // Over a flat stretch the line goes flat: yellow in the original colours.
    const flat = st.mavilimW(new Array(120).fill(50));
    expect(flat[119]).toBeCloseTo(50, 12);
    expect(slope(flat)[119]).toBe(0);
  });

  it('OTT is drawn two bars late, as the original plots OTT[2]', () => {
    const o = st.ott(p.close);
    const raw = st.ott(p.close).ott;
    expect(raw[0]).toBeNaN();
    expect(raw[1]).toBeNaN();
    expect(o.support.length).toBe(p.close.length);
  });

  it('SuperTrend shows one side at a time', () => {
    const s = st.superTrend(p);
    for (let i = 0; i < s.up.length; i++) {
      expect(Number.isFinite(s.up[i]) && Number.isFinite(s.down[i])).toBe(false);
    }
    // The up line never falls while the trend holds.
    for (let i = 1; i < s.up.length; i++) {
      if (s.trend[i] === 1 && s.trend[i - 1] === 1 && Number.isFinite(s.up[i - 1]))
        expect(s.up[i]).toBeGreaterThanOrEqual(s.up[i - 1]);
    }
  });

  it('Ichimoku’s cloud reaches 25 bars past the last bar', () => {
    const ic = st.ichimoku(p);
    expect(ic.spanA).toHaveLength(p.close.length + 25);
    expect(Number.isFinite(ic.spanA[p.close.length + 24])).toBe(true);
    expect(ic.lagging[p.close.length - 25]).toBeNaN();
    expect(ic.lagging[0]).toBe(p.close[25]);
  });

  it('the registry hides warm-ups the sources fill with zero, not real values', () => {
    const at = INDICATORS.alphatrend.compute(p, { coeff: 1, ap: 14 });
    expect(at[0].values.some((v) => v === 0)).toBe(false);
    const raw = st.alphaTrend(p).at;
    const shown = at[0].values;
    const first = shown.findIndex(Number.isFinite);
    expect(shown.slice(first)).toEqual(raw.slice(first));
    const ott = INDICATORS.ott.compute(p, { length: 2, percent: 1.4 });
    const support = ott[0].values;
    const k = support.findIndex(Number.isFinite);
    expect(k).toBeGreaterThan(8);
    expect(support.slice(k)).toEqual(st.ott(p.close).support.slice(k));
  });
});

// ── Drawing the new styles ────────────────────────────────────────────────────

function recorder() {
  const ops: string[] = [];
  const sink: PathSink = {
    moveTo: (x, y) => ops.push(`M${x.toFixed(1)},${y.toFixed(1)}`),
    lineTo: (x, y) => ops.push(`L${x.toFixed(1)},${y.toFixed(1)}`),
    close: () => ops.push('Z'),
    addRect: (r) => ops.push(`R${r.x.toFixed(1)}`),
    addCircle: (x, y) => ops.push(`C${x.toFixed(1)},${y.toFixed(1)}`),
  };
  return { ops, sink };
}

const plot = { x: 0, y: 0, width: 40, height: 100 };
const scale: PaneScale = { min: 0, max: 10, top: 0, height: 100, log: false, pctBase: 0 };
const vp = { from: 0, to: 4 };

describe('trace helpers', () => {
  it('colours a line segment by segment, keeping runs of one colour together', () => {
    const up = recorder();
    const down = recorder();
    const flat = recorder();
    traceTonedLine(
      [up.sink, down.sink, flat.sink],
      [1, 2, 3, 2, 2],
      [0, 1, 1, -1, 0],
      vp,
      plot,
      scale,
    );
    expect(up.ops).toEqual(['M0.0,90.0', 'L10.0,80.0', 'L20.0,70.0']);
    expect(down.ops).toEqual(['M20.0,70.0', 'L30.0,80.0']);
    expect(flat.ops).toEqual(['M30.0,80.0', 'L40.0,80.0']);
  });

  it('splits a cloud exactly where the two lines cross', () => {
    const up = recorder();
    const down = recorder();
    traceCloud(
      up.sink,
      down.sink,
      [2, 4, 4],
      [4, 2, 2],
      { from: 0, to: 2 },
      { ...plot, width: 20 },
      scale,
    );
    // a < b first (down), crossing halfway between points 0 and 1, then a > b (up).
    expect(down.ops[0]).toBe('M0.0,80.0');
    expect(down.ops).toContain('L5.0,70.0');
    expect(up.ops[0]).toBe('M5.0,70.0');
    expect(up.ops.at(-1)).toBe('Z');
  });

  it('draws dots and pale shrinking bars', () => {
    const d = recorder();
    traceDots(d.sink, [1, NaN, 3], { from: 0, to: 2 }, plot, scale, 2);
    expect(d.ops).toEqual(['C0.0,90.0', 'C40.0,70.0']);
    const up = recorder();
    const down = recorder();
    const upSoft = recorder();
    const downSoft = recorder();
    traceHistogram(
      up.sink,
      down.sink,
      [1, 2, 1, -1, -2, -1],
      { from: 0, to: 5 },
      plot,
      scale,
      upSoft.sink,
      downSoft.sink,
    );
    expect(up.ops).toHaveLength(2); // 1, 2 grow
    expect(upSoft.ops).toHaveLength(1); // 1 after 2 fades
    expect(down.ops).toHaveLength(2); // −1, −2
    expect(downSoft.ops).toHaveLength(1); // −1 after −2
  });
});

describe('indicators on the full-screen chart', () => {
  const palette = {
    up: 'up',
    down: 'down',
    upFill: 'upFill',
    downFill: 'downFill',
    base: 'base',
    reference: 'ref',
    events: { deposit: 'd', withdraw: 'w', buy: 'b', sell: 's', dividend: 'v', fee: 'f' },
    line: 'line',
    lineFill: 'lineFill',
    overlays: ['o1', 'o2'],
    compare: ['c1'],
    goal: 'goal',
    cost: 'cost',
    signal: {
      blue: 'blue',
      red: 'red',
      green: 'green',
      yellow: 'yellow',
      orange: 'orange',
      purple: 'purple',
      aqua: 'aqua',
      olive: 'olive',
      maroon: 'maroon',
      ink: 'ink',
    },
    cloudUp: 'cloudUp',
    cloudDown: 'cloudDown',
  } satisfies FullPalette;
  const days = bars.map((b, i) => ({
    date: new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10),
    open: b[0],
    high: b[1],
    low: b[2],
    close: b[3],
  }));

  it('draws MATEA as the source does: coloured columns and bars, two lines, 0 and ±1', () => {
    const f = fullAssetModel(days, {
      type: 'candles',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'matea' }],
      palette,
      symbol: '₺',
    });
    const pane = f.model.panes[1];
    expect(pane.lines?.map((l) => l.value)).toEqual([1, 0, -1]);
    const [slowLine, fastLine, columns, bars] = pane.series;
    expect([slowLine.kind, fastLine.kind, columns.kind, bars.kind]).toEqual([
      'line',
      'line',
      'histogram',
      'histogram',
    ]);
    if (columns.kind !== 'histogram' || bars.kind !== 'histogram') throw new Error('bars');
    expect(columns.classColors).toEqual(['green', 'olive', 'maroon', 'orange', 'ink']);
    expect(columns.barWidth).toBeUndefined();
    expect(bars.barWidth).toBe(2);
    const m = st.matea(p.close);
    expect(columns.classes).toEqual(m.slowClass);
    expect(bars.values).toEqual(m.fast);
    // The legend reads the two lines.
    expect(f.legend[0].read?.map((r) => r.name)).toEqual(['Trend', 'Hızlı']);
  });

  it("adds MATEA's signal crosses only when they are turned on", () => {
    const model = (signals: number) =>
      fullAssetModel(days, {
        type: 'candles',
        scale: 'linear',
        period: 'day',
        indicators: [{ id: 'matea', params: { signals } }],
        palette,
        symbol: '₺',
      }).model.panes[1].series;
    expect(model(0)).toHaveLength(4);
    const withSignals = model(1);
    const crosses = withSignals.filter((x) => x.kind === 'line' && x.crosses);
    expect(crosses).toHaveLength(2);
    const m = st.matea(p.close);
    // A signal sits on the cap exactly where its line crossed zero, and nowhere else.
    m.signal1.forEach((v, i) => expect(Number.isFinite(v)).toBe(m.slowCross[i]));
    m.signal2.forEach((v, i) => expect(Number.isFinite(v)).toBe(m.fastCross[i]));
    m.slowCross.forEach((c, i) => c && expect(m.signal1[i]).toBe(m.upper[i]));
    expect(m.signal2.filter(Number.isFinite).length).toBeGreaterThan(5);
    const first = crosses[0];
    if (first.kind !== 'line') throw new Error('line');
    expect(first.toneColors).toEqual(['green', 'maroon', 'maroon']);
  });

  it('draws MavilimW in its own colours, AlphaTrend with its band, MACD in a pane', () => {
    const f = fullAssetModel(days, {
      type: 'candles',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'mavilimw' }, { id: 'alphatrend' }, { id: 'macd' }, { id: 'sma' }],
      palette,
      symbol: '₺',
    });
    const main = f.model.panes[0];
    const mav = main.series.find((s) => s.id === 'mavilimw:3,5:mavw');
    expect(mav?.kind).toBe('line');
    if (mav?.kind === 'line') {
      expect(mav.toneColors).toEqual(['blue', 'red', 'yellow']);
      expect(mav.values).toEqual(st.mavilimW(p.close));
    }
    const cloud = main.series.find((s) => s.kind === 'cloud');
    expect(cloud?.kind === 'cloud' && cloud.up).toBe('cloudUp');
    // The plain average takes the first free overlay colour.
    const ho = main.series.find((s) => s.id === 'sma:50:sma');
    expect(ho?.kind === 'line' && ho.color).toBe('o1');
    const pane = f.model.panes[1];
    expect(pane.title).toBe('MACD 12,26,9');
    expect(pane.series[0].kind).toBe('line'); // the MACD line is read first
    expect(pane.series.some((s) => s.kind === 'histogram' && s.upSoft === 'upFill')).toBe(true);
    // The legend reads every line of every indicator.
    const legend = f.legend.find((l) => l.id === 'alphatrend:1,14');
    expect(legend?.read?.map((r) => r.name)).toEqual(['AT', 'AT[2]']);
    expect(legend?.choice).toEqual({ id: 'alphatrend' });
  });

  it('leaves room to scroll to Ichimoku’s cloud ahead of the last bar', () => {
    const f = fullAssetModel(days, {
      type: 'candles',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'ichimoku' }],
      palette,
      symbol: '₺',
    });
    expect(f.model.ahead).toBe(25);
    const plain = fullAssetModel(days, {
      type: 'candles',
      scale: 'linear',
      period: 'day',
      indicators: [],
      palette,
      symbol: '₺',
    });
    expect(plain.model.ahead).toBe(0);
  });

  it('keeps one copy of the same indicator and parameters', () => {
    expect(choiceKey({ id: 'sma', params: { n: 50 } })).toBe(choiceKey({ id: 'sma' }));
    expect(choiceKey({ id: 'sma', params: { n: 9999 } })).toBe('sma:400');
    const f = fullAssetModel(days, {
      type: 'line',
      scale: 'linear',
      period: 'day',
      indicators: [{ id: 'sma' }, { id: 'sma', params: { n: 50 } }, { id: 'nope' }],
      palette,
      symbol: '₺',
    });
    expect(f.legend.filter((l) => l.choice)).toHaveLength(1);
  });
});
