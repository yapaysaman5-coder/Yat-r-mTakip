import { describe, expect, it } from '@jest/globals';

import { formatMoneyTick, formatTick, formatValue } from '../core/scale';
import type { BaselineSeries } from '../core/types';
import {
  EVENT_GLYPH,
  eventMarkers,
  markerId,
  portfolioModel,
  type PortfolioPalette,
} from '../models/portfolio';
import { axisWidthFor } from '../render/layout';
import type { HomeChart } from '@/data/view/chart';

const palette: PortfolioPalette = {
  up: '#00AA00',
  down: '#AA0000',
  upFill: 'rgba(0,170,0,0.2)',
  downFill: 'rgba(170,0,0,0.2)',
  base: '#888888',
  reference: '#777777',
  events: {
    deposit: '#0000FF',
    withdraw: '#FFAA00',
    buy: '#00AA00',
    sell: '#AA0000',
    dividend: '#AA00AA',
    fee: '#555555',
  },
};

const daily: HomeChart = {
  interval: 'day',
  times: [1, 2, 3],
  days: ['2026-01-01', '2026-01-02', '2026-01-03'],
  values: [100, 120, 110],
  netInvested: [100, 100, 100],
  flows: [0, 0, 0],
  units: [1, 1.2, 1.1],
  peaks: [1, 1.2, 1.2],
  base: { value: 100, netInvested: 100, unit: 1 },
  inception: false,
  prev: null,
  changeRatio: 0.1,
  changeAmount: 10,
};

describe('portfolioModel', () => {
  it('Değer: the value against net invested, kept in view only when it does not squash', () => {
    const m = portfolioModel(daily, { mode: 'value', palette });
    const pane = m.panes[0];
    const s = pane.series[0] as BaselineSeries;
    expect(s.values).toEqual([100, 120, 110]);
    expect(s.base).toEqual([100, 100, 100]);
    expect(s.baseLine).toBeDefined();
    expect(pane.softBase).toBe(true);
    expect(pane.format).toEqual({ kind: 'money', symbol: '₺', masked: undefined });
    expect(pane.extremes).toBe(true);
    expect(m.markers).toBeUndefined();
  });

  it('K/Z and Getiri: measured from the start, zero always in view', () => {
    const pnl = portfolioModel(daily, { mode: 'pnl', palette });
    expect((pnl.panes[0].series[0] as BaselineSeries).values).toEqual([0, 20, 10]);
    expect(pnl.panes[0].include).toEqual([0]);
    const ret = portfolioModel(daily, { mode: 'return', palette });
    const values = (ret.panes[0].series[0] as BaselineSeries).values;
    expect(values[1]).toBeCloseTo(0.2);
    expect(ret.panes[0].format).toEqual({ kind: 'percent' });
  });

  it('today: coloured against the previous close, which is drawn and labelled', () => {
    const intraday: HomeChart = { ...daily, interval: 'intraday', reference: 105 };
    const m = portfolioModel(intraday, { mode: 'value', palette });
    const s = m.panes[0].series[0] as BaselineSeries;
    expect(s.base).toBe(105);
    expect(s.baseLine).toBeUndefined();
    expect(m.panes[0].softBase).toBe(false);
    expect(m.panes[0].lines).toEqual([
      expect.objectContaining({ id: 'reference', value: 105, label: 'Dün' }),
    ]);
  });

  it('privacy mode hides the amounts but keeps the shape', () => {
    const m = portfolioModel(daily, { mode: 'value', palette, masked: true });
    const f = m.panes[0].format;
    expect(formatValue(123456, f)).toBe('₺•••••');
    expect(formatTick(100000, 10000, f)).toBe('');
  });

  it('records become badges with a glyph, a colour and a priority', () => {
    const events = [
      { index: 1, kind: 'buy' as const, items: [] },
      { index: 1, kind: 'deposit' as const, items: [] },
    ];
    const markers = eventMarkers(events, palette);
    expect(markers.map((x) => x.glyph)).toEqual([EVENT_GLYPH.buy, EVENT_GLYPH.deposit]);
    expect(markers[0].priority).toBeGreaterThan(markers[1].priority);
    expect(markers[0].id).toBe(markerId(events[0]));
    expect(portfolioModel(daily, { mode: 'value', palette, events }).markers).toHaveLength(2);
  });
});

describe('axis labels', () => {
  it('zero is written plainly', () => {
    expect(formatMoneyTick(0, 50000, '₺', 250000)).toBe('₺0');
    expect(formatMoneyTick(-1e-9, 50000, '₺', 250000)).toBe('₺0');
    expect(formatMoneyTick(-50000, 50000, '₺', 250000)).toBe('-₺50 B');
  });

  it('the value axis is as wide as its widest label', () => {
    const measure = (t: string) => t.length * 6;
    const small = portfolioModel({ ...daily, values: [1, 2, 3] }, { mode: 'value', palette });
    const big = portfolioModel(
      { ...daily, values: [1_435_285, 1_400_000, 1_300_000] },
      { mode: 'value', palette },
    );
    expect(axisWidthFor(small, measure)).toBe('₺3,00'.length * 6 + 18);
    expect(axisWidthFor(small, () => 10)).toBe(44);
    expect(axisWidthFor(big, measure)).toBe(Math.ceil('₺1.435.285'.length * 6 + 18));
    expect(axisWidthFor(big, () => 500)).toBe(112);
  });
});
