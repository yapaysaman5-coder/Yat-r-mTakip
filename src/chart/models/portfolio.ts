/**
 * The home card's chart model: a `HomeChart` read in a mode, turned into what the engine
 * draws (docs/02-HESAPLAMA-MOTORU.md §18). Kept apart from the screen so the full-screen
 * chart and tests build exactly the same picture.
 */
import {
  modeBase,
  modeValues,
  type ChartEvent,
  type ChartMode,
  type EventKind,
  type HomeChart,
} from '@/data/view/chart';

import type { ChartModel, HorizontalLine, Marker, Pane, ValueFormat } from '../core/types';

export interface PortfolioPalette {
  up: string;
  down: string;
  upFill: string;
  downFill: string;
  /** Net invested / zero line. */
  base: string;
  /** Previous close (today's chart). */
  reference: string;
  events: Record<EventKind, string>;
}

/** One character per record kind: + yatırma, − çekme, A alış, S satış, T temettü, Ü ücret. */
export const EVENT_GLYPH: Record<EventKind, string> = {
  deposit: '+',
  withdraw: '−',
  buy: 'A',
  sell: 'S',
  dividend: 'T',
  fee: 'Ü',
};

/** Which badge wins when several records share a spot. */
const EVENT_PRIORITY: Record<EventKind, number> = {
  sell: 5,
  buy: 4,
  dividend: 3,
  withdraw: 2,
  deposit: 1,
  fee: 0,
};

export const markerId = (e: ChartEvent) => `${e.index}:${e.kind}`;

export function eventMarkers(events: readonly ChartEvent[], palette: PortfolioPalette): Marker[] {
  return events.map((e) => ({
    id: markerId(e),
    index: e.index,
    glyph: EVENT_GLYPH[e.kind],
    color: palette.events[e.kind],
    priority: EVENT_PRIORITY[e.kind],
  }));
}

export interface PortfolioModelOptions {
  mode: ChartMode;
  palette: PortfolioPalette;
  events?: readonly ChartEvent[];
  /** Currency symbol of the amounts. */
  symbol?: string;
  /** Privacy mode: amounts hidden, the shape still shows. */
  masked?: boolean;
}

export function portfolioModel(c: HomeChart, o: PortfolioModelOptions): ChartModel {
  const { mode, palette } = o;
  const values = modeValues(c, mode);
  // Today's value chart is coloured against the previous close, not net invested.
  const intradayValue = mode === 'value' && c.reference !== undefined;
  const base = intradayValue ? (c.reference as number) : modeBase(c, mode);
  const format: ValueFormat =
    mode === 'return'
      ? { kind: 'percent' }
      : { kind: 'money', symbol: o.symbol ?? '₺', masked: o.masked };
  const lines: HorizontalLine[] = [];
  if (c.reference !== undefined && mode === 'value') {
    lines.push({
      id: 'reference',
      value: c.reference,
      color: palette.reference,
      dash: [3, 4],
      label: 'Dün',
    });
  }
  const pane: Pane = {
    id: 'main',
    weight: 1,
    format,
    softBase: mode === 'value' && !intradayValue,
    include: mode === 'value' ? undefined : [0],
    extremes: values.length > 2,
    lastValue: true,
    lines,
    series: [
      {
        kind: 'baseline',
        id: mode,
        values,
        base,
        up: palette.up,
        down: palette.down,
        upFill: palette.upFill,
        downFill: palette.downFill,
        width: 2,
        baseLine: intradayValue ? undefined : { color: palette.base, width: 1.2, dash: [4, 4] },
      },
    ],
  };
  return {
    times: c.times,
    interval: c.interval,
    panes: [pane],
    markers: o.events?.length ? eventMarkers(o.events, palette) : undefined,
  };
}
