import { trDay } from '@/domain/order';
import { formatMoney, formatPercent } from '@/utils/format';

import type { PortfolioView } from './portfolioView';

/**
 * What the home screen widget shows (docs/01 §6.28), as ready-made text: the portfolio's value,
 * today's change and its biggest holdings. With amounts hidden only percentages are left — the
 * money is not in the object at all, so it cannot reach the home screen.
 */
export type Tone = 'up' | 'down' | 'flat';

export interface WidgetRow {
  symbol: string;
  /** null when amounts are hidden. */
  value: string | null;
  change: string;
  tone: Tone;
}

export interface WidgetSnapshot {
  portfolio: string;
  /** No records yet. */
  empty: boolean;
  total: string | null;
  change: string | null;
  changePct: string;
  tone: Tone;
  rows: WidgetRow[];
  /** The newest price's time: "14:32" today, else "06.11 18:10"; null without market prices. */
  priceTime: string | null;
}

/** The wide widget lists this many. */
export const WIDGET_ROWS = 4;

const percent = (ratio: number) => formatPercent(ratio, { sign: 'always' });

/** The tone follows what is shown: a change that rounds to %0,00 is flat. */
function toneOf(ratio: number | null): Tone {
  if (ratio === null || Math.abs(ratio) < 0.00005) return 'flat';
  return ratio > 0 ? 'up' : 'down';
}

function timeLabel(time: number, now: number): string {
  // Türkiye is UTC+3 all year.
  const iso = new Date(time + 3 * 3_600_000).toISOString();
  const clock = iso.slice(11, 16);
  return trDay(time) === trDay(now) ? clock : `${iso.slice(8, 10)}.${iso.slice(5, 7)} ${clock}`;
}

/** Longer than a weekend and a holiday: a price that stopped updating. */
const OLD_PRICE_MS = 5 * 86_400_000;

/** The newest price's time, marked when some holding's price has not moved for days. */
const priceTime = (times: number[], now: number) =>
  timeLabel(Math.max(...times), now) + (now - Math.min(...times) > OLD_PRICE_MS ? ' · eski' : '');

/** The same figures with every amount taken out. */
export function hideAmounts(snap: WidgetSnapshot): WidgetSnapshot {
  return {
    ...snap,
    total: null,
    change: null,
    rows: snap.rows.map((r) => ({ ...r, value: null })),
  };
}

export function widgetSnapshot(
  view: PortfolioView,
  opts: { hidden: boolean; now: number },
): WidgetSnapshot {
  const money = (value: number, sign: 'auto' | 'always' = 'auto') =>
    opts.hidden ? null : formatMoney(value, { currency: view.currency, decimals: 0, sign });
  const held = view.holdings.filter((h) => h.quantity > 0);
  const ratio = view.summary.dailyChangeRatio;
  const times = held.flatMap((h) => (h.quote ? [h.quote.time] : []));
  return {
    portfolio: view.portfolio.name,
    empty: view.empty,
    total: money(view.summary.totalValue),
    change: money(view.summary.dailyChange, 'always'),
    changePct: ratio === null ? '—' : percent(ratio),
    tone: toneOf(ratio),
    rows: [...held]
      .sort((a, b) => b.valueTRY - a.valueTRY)
      .slice(0, WIDGET_ROWS)
      .map((h) => {
        // As on the Portföy screen: the price against the previous close.
        const move = h.prevClose > 0 ? h.price / h.prevClose - 1 : 0;
        return {
          symbol: h.symbol,
          value: money(h.valueTRY),
          change: percent(move),
          tone: toneOf(move),
        };
      }),
    priceTime: times.length ? priceTime(times, opts.now) : null,
  };
}
