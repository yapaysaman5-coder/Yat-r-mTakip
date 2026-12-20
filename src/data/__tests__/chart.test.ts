import { describe, expect, it } from '@jest/globals';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { DEMO_PORTFOLIO_ID, seedDemo } from '../demo/seed';
import { loadPortfolioData } from '../service/load';
import {
  benchmarkChange,
  chartEvents,
  customChart,
  dayTime,
  homeChart,
  intradayChart,
  measure,
  modeBase,
  modeValues,
  periodStats,
  readPoint,
} from '../view/chart';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2026-11-09T13:00:00Z');

async function demoView() {
  const db = openNodeDriver();
  await migrate(db);
  await seedDemo(db, { now: NOW });
  return buildPortfolioView((await loadPortfolioData(db, DEMO_PORTFOLIO_ID, { now: NOW }))!);
}

describe('home chart', () => {
  it('slices the daily series and measures the range from its base day', async () => {
    const view = await demoView();
    const c = homeChart(view, '3A', NOW.getTime());
    const n = c.values.length;
    expect(c.times).toHaveLength(n);
    expect(c.days.at(-1)).toBe('2026-11-09');
    expect(c.times.at(-1)).toBe(dayTime('2026-11-09'));
    expect(c.inception).toBe(false);
    // The range starts at its first point: K/Z and return start at zero there.
    expect(modeValues(c, 'pnl')[0]).toBe(0);
    expect(modeValues(c, 'return')[0]).toBe(0);
    expect(modeValues(c, 'value')).toBe(c.values);
    expect(modeBase(c, 'value')).toBe(c.netInvested);
    expect(modeBase(c, 'pnl')).toBe(0);
    // The return line ends at the range's time-weighted return; K/Z at its gain.
    expect(modeValues(c, 'return').at(-1)).toBeCloseTo(c.changeRatio!, 12);
    expect(modeValues(c, 'pnl').at(-1)).toBeCloseTo(c.changeAmount, 6);
    expect(c.changeAmount).toBeCloseTo(
      c.values[n - 1] - c.values[0] - (c.netInvested[n - 1] - c.netInvested[0]),
      6,
    );
  });

  it('counts the first day from the start of the history', async () => {
    const view = await demoView();
    const all = homeChart(view, 'Tümü', NOW.getTime());
    expect(all.inception).toBe(true);
    expect(all.base).toEqual({ value: 0, netInvested: 0, unit: 1 });
    expect(all.changeRatio).toBeCloseTo(view.periodReturns['Tümü']!, 12);
    expect(all.changeAmount).toBeCloseTo(view.summary.netPnl, 4);
    // A deposit does not move the K/Z line.
    const i = view.series.flows.lastIndexOf(50_000);
    const pnl = modeValues(all, 'pnl');
    expect(all.values[i] - all.values[i - 1]).toBeGreaterThan(40_000);
    expect(Math.abs(pnl[i] - pnl[i - 1])).toBeLessThan(40_000);
  });

  it('shows a custom range of days', async () => {
    const view = await demoView();
    const c = customChart(view, '2026-06-01', '2026-06-30');
    expect(c.days[0]).toBe('2026-06-01');
    expect(c.days.at(-1)).toBe('2026-06-30');
    expect(c.values).toHaveLength(30);
    expect(c.changeRatio).not.toBeNull();
    expect(customChart(view, '2030-01-01', '2030-02-01').values).toEqual([]);
  });

  it('"1G" runs from the previous close to now', async () => {
    const view = await demoView();
    const day = homeChart(view, '1G', NOW.getTime());
    expect(day.interval).toBe('intraday');
    expect(day.times[0]).toBe(Date.parse('2026-11-08T21:00:00Z'));
    expect(day.times.at(-1)).toBe(NOW.getTime());
    expect(day.values.at(-1)).toBeCloseTo(view.summary.totalValue, 6);
    expect(day.reference).toBeCloseTo(view.summary.totalValue - view.summary.dailyChange, 6);
    expect(day.changeAmount).toBeCloseTo(view.summary.dailyChange, 6);
    expect(modeValues(day, 'return').at(-1)).toBeCloseTo(day.changeRatio!, 12);
    expect(readPoint(day, 0, 'value', view.history)!.day).toBeNull();
    expect(chartEvents(day, view.history)).toEqual([]);
    expect(
      intradayChart(view, {
        span: 'day',
        baseDay: '2026-11-08',
        points: [],
        missing: [],
        illustrative: false,
        at: 0,
      }).values,
    ).toEqual([]);
  });
});

describe('reading the chart', () => {
  it('summarises the range in the chosen mode', async () => {
    const view = await demoView();
    const c = homeChart(view, '1Y', NOW.getTime());
    const s = periodStats(c, 'value')!;
    expect(s.open).toBe(c.values[0]);
    expect(s.close).toBe(c.values.at(-1));
    expect(s.high).toBe(Math.max(...c.values));
    expect(s.low).toBe(Math.min(...c.values));
    expect(c.values[s.highIndex]).toBe(s.high);
    expect(s.maxDrawdown).toBeLessThanOrEqual(0);
    expect(s.up + s.down).toBeGreaterThan(c.values.length / 2);
    expect(s.up + s.down).toBeLessThanOrEqual(c.values.length - 1);
    const r = periodStats(c, 'return')!;
    expect(r.open).toBe(0);
    expect(r.close).toBeCloseTo(c.changeRatio!, 12);
    expect(periodStats(homeChart(view, 'Tümü'), 'pnl')!.open).toBeGreaterThan(-1e9);
  });

  it('reads one point: value, money in, since the start, that day, distance from the peak', async () => {
    const view = await demoView();
    const c = homeChart(view, '3A', NOW.getTime());
    const last = c.values.length - 1;
    const p = readPoint(c, last, 'return', view.history)!;
    expect(p.value).toBe(c.values[last]);
    expect(p.modeValue).toBeCloseTo(c.changeRatio!, 12);
    expect(p.sinceStart.ratio).toBeCloseTo(c.changeRatio!, 12);
    expect(p.sinceStart.amount).toBeCloseTo(c.changeAmount, 6);
    expect(p.day!.amount).toBeCloseTo(c.values[last] - c.values[last - 1] - c.flows[last], 6);
    expect(p.fromPeak).toBeLessThanOrEqual(0);
    // The first point's day change looks at the day before the range.
    const first = readPoint(c, 0, 'value', view.history)!;
    expect(first.day).not.toBeNull();
    expect(readPoint(c, -1, 'value', view.history)).toBeNull();
    // A day with a record lists it.
    const events = chartEvents(c, view.history);
    if (events.length) {
      const e = events[0];
      expect(readPoint(c, e.index, 'value', view.history)!.records).toEqual(
        expect.arrayContaining(e.items),
      );
    }
  });

  it('measures between two points in either order', async () => {
    const view = await demoView();
    const c = homeChart(view, '1Y', NOW.getTime());
    const n = c.values.length;
    const m = measure(c, n - 1, 0, 'value')!;
    expect(m.from).toBe(0);
    expect(m.to).toBe(n - 1);
    expect(m.days).toBe(Math.round((c.times[n - 1] - c.times[0]) / 86_400_000));
    expect(m.ratio).toBeCloseTo(c.changeRatio!, 12);
    expect(m.amount).toBeCloseTo(c.changeAmount, 6);
    expect(m.high).toBe(Math.max(...c.values));
    expect(m.annual).not.toBeNull();
    const short = measure(c, 10, 20, 'pnl')!;
    expect(short.annual).toBeNull();
    expect(short.high).toBeGreaterThanOrEqual(short.low);
    expect(measure(homeChart(view, '1A'), 0, 0, 'value')!.days).toBe(0);
  });

  it('places the records on the days they happened, one event per kind', async () => {
    const view = await demoView();
    const c = homeChart(view, 'Tümü', NOW.getTime());
    const events = chartEvents(c, view.history);
    expect(events.length).toBeGreaterThan(3);
    for (const e of events) {
      for (const item of e.items) expect(item.ts.slice(0, 10) <= c.days[e.index]).toBe(true);
      expect(e.items.some((h) => h.isAuto)).toBe(false);
    }
    expect(events.map((e) => e.index)).toEqual(
      [...events.map((e) => e.index)].sort((a, b) => a - b),
    );
    expect(new Set(events.map((e) => e.kind)).has('buy')).toBe(true);
  });
});

describe('benchmark next to the return', () => {
  it('changes over the same days as the chart', async () => {
    const view = await demoView();
    const c = homeChart(view, '3A', NOW.getTime());
    const b = benchmarkChange(c, view, 'xu100');
    const series = view.data.benchmarks.find((x) => x.key === 'xu100')!;
    const { dates } = view.series;
    const first = dates.indexOf(c.days[0]);
    expect(b).toEqual({
      name: 'BIST 100',
      ratio: series.prices[dates.length - 1] / series.prices[first] - 1,
    });
    expect(benchmarkChange(c, view, 'nope')).toBeNull();
    expect(benchmarkChange(homeChart(view, '1G', NOW.getTime()), view, 'xu100')).toBeNull();
    const all = homeChart(view, 'Tümü', NOW.getTime());
    expect(benchmarkChange(all, view, 'xu100')?.ratio).toBeCloseTo(
      series.prices[dates.length - 1] / series.prices[0] - 1,
      12,
    );
  });
});
