/**
 * The app's Ucuzluk numbers against the research's (scripts/research/ucuzluk/export.py):
 * the same closes must give the same measures, the same neighbours and the same p.
 */
import { describe, expect, it } from '@jest/globals';

import { formatTick, formatValue } from '@/chart/core/scale';

import { dayNumber, inDollars, measures } from '../features';
import { LEVEL_NAMES, levelsByDay, supportFor, US_NOTE } from '../index';
import { levelOf, walk, weekly } from '../model';
import { decodePool, fromBase64 } from '../pool';
import { CUTS, POOL_BIST, POOL_US, SCALE } from '../pools';

interface Week {
  date: string;
  raw: (number | null)[];
  vol: number | null;
  p: number | null;
  base: number | null;
  picks: number[];
}
interface Fixture {
  group: 'bist' | 'us';
  key: string;
  dates: string[];
  closes: number[];
  usdDates?: string[];
  usd?: number[];
  weeks: Week[];
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const load = (key: string): Fixture => require(`./fixtures/${key}.json`);
const pools = { bist: decodePool(POOL_BIST, SCALE), us: decodePool(POOL_US, SCALE) };

function series(f: Fixture) {
  const days = f.dates.map(dayNumber);
  if (!f.usd || !f.usdDates) return { days, closes: f.closes };
  return inDollars(days, f.closes, f.usdDates.map(dayNumber), f.usd);
}

const close = (a: number | null, b: number, tol = 1e-9) =>
  a === null ? Number.isNaN(b) : Math.abs(a - b) <= tol * Math.max(1, Math.abs(a));

describe('Ucuzluk: base64 and the pools', () => {
  it('decodes base64 as the standard alphabet', () => {
    expect(Array.from(fromBase64('AAEC/w=='))).toEqual([0, 1, 2, 255]);
    expect(Array.from(fromBase64('aGk='))).toEqual([104, 105]);
  });
  it('holds the rows the research wrote', () => {
    expect(pools.bist.day.length).toBe(POOL_BIST.rows);
    expect(pools.us.day.length).toBe(POOL_US.rows);
    expect(pools.bist.variant).toBe('ham');
    expect(pools.us.variant).toBe('olcekli4y');
    expect(Math.max(...pools.bist.y)).toBe(1);
  });
  it('maps p to the four levels at the fixed cut-offs', () => {
    expect([0, 0.0999, 0.1, 0.2999, 0.3, 0.4999, 0.5, 0.9].map((p) => levelOf(p, CUTS))).toEqual([
      0, 0, 1, 1, 2, 2, 3, 3,
    ]);
  });
});

describe.each(['XU100', 'KCHOL', 'US_Manuf'])('Ucuzluk %s matches Python', (key: string) => {
  const f = load(key);
  const s = series(f);
  const m = measures(s.days, s.closes);
  const answers = walk(pools[f.group], s.days, m);
  const byDate = new Map(answers.map((a) => [a.day, a]));
  const at = new Map(s.days.map((d, i) => [d, i]));

  it('asks the same weeks', () => {
    expect(answers.map((a) => a.day)).toEqual(f.weeks.map((w) => dayNumber(w.date)));
  });

  it('computes the same measures', () => {
    for (const w of f.weeks) {
      const i = at.get(dayNumber(w.date))!;
      for (let k = 0; k < 5; k++) {
        if (!close(w.raw[k], m.raw[k][i], 1e-9))
          throw new Error(`${w.date} raw[${k}] ${w.raw[k]} ≠ ${m.raw[k][i]}`);
      }
      if (!close(w.vol, m.vol[i], 1e-9)) throw new Error(`${w.date} vol ${w.vol} ≠ ${m.vol[i]}`);
    }
  });

  it('finds the same neighbours and p', () => {
    let answered = 0;
    for (const w of f.weeks) {
      const a = byDate.get(dayNumber(w.date))!;
      if (w.p === null) {
        expect(a.p).toBeNaN();
        continue;
      }
      answered++;
      expect(a.picks).toEqual(w.picks);
      expect(Math.abs(a.p - w.p)).toBeLessThan(1e-12);
      expect(Math.abs(a.base - w.base!)).toBeLessThan(1e-12);
    }
    expect(answered).toBeGreaterThan(300);
  });
});

describe('Ucuzluk weeks', () => {
  it('takes the last trading day of each week ending on Friday', () => {
    const days = [
      '2024-05-27',
      '2024-05-29',
      '2024-05-31',
      '2024-06-03',
      '2024-06-08',
      '2024-06-10',
    ].map(dayNumber);
    // The Saturday (06-08) belongs to the week ending on Friday 06-14, with 06-10.
    expect(weekly(days)).toEqual([2, 3, 5]);
  });
});

describe('Ucuzluk in the app', () => {
  it('applies the tested systems only where they passed', () => {
    expect(supportFor('BIST', 'BIST:THYAO')).toEqual({ ok: true, group: 'bist', dollars: true });
    expect(supportFor('INDEX', 'INDEX:XU100')).toMatchObject({ ok: true, group: 'bist' });
    expect(supportFor('INDEX', 'INDEX:SPX')).toEqual({ ok: true, group: 'us', dollars: false });
    expect(supportFor('US', 'US:AAPL')).toMatchObject({ ok: true, group: 'us', note: US_NOTE });
    for (const [market, id] of [
      ['CRYPTO', 'CRYPTO:BTC'],
      ['COMMODITY', 'COMMODITY:GAU'],
      ['FUND', 'FUND:AFT'],
      ['FX', 'FX:USDTRY'],
      ['INDEX', 'MACRO:CPI'],
    ] as const)
      expect(supportFor(market, id).ok).toBe(false);
  });

  it('holds a week’s level until the next answer, at most a week', () => {
    const d = (s: string) => dayNumber(s);
    const days = ['2024-05-31', '2024-06-03', '2024-06-07', '2024-06-10', '2024-06-28'].map(d);
    const answers = [
      { index: 0, day: d('2024-05-31'), p: 0.05, base: 0.1, picks: [] },
      { index: 2, day: d('2024-06-07'), p: 0.55, base: 0.1, picks: [] },
      { index: 4, day: d('2024-06-28'), p: NaN, base: NaN, picks: [] },
    ];
    expect(levelsByDay(days, answers)).toEqual([1, 1, 4, 4, NaN]);
  });

  it('writes levels by name on the axis and in the legend', () => {
    const f = { kind: 'level' as const, names: LEVEL_NAMES };
    expect(formatValue(2, f)).toBe('Orta');
    expect(formatValue(Number.NaN, f)).toBe('—');
    expect(formatTick(0, 1, f)).toBe('');
    expect(formatTick(4, 1, f)).toBe('Çok yüksek');
    expect(formatTick(2.5, 0.5, f)).toBe('');
  });

  it('a series with dollar rates only from a later day starts there', () => {
    const r = inDollars([1, 2, 3], [10, 20, 30], [2], [4]);
    expect(r).toEqual({ days: [2, 3], closes: [5, 7.5] });
  });
});
