/**
 * The portfolio in dollars (docs/02-HESAPLAMA-MOTORU.md §20): the same books, re-expressed
 * with each day's Dolar/TL rate, the way a dollar-minded investor keeps them.
 *
 * - A value on a day is divided by that day's rate; money in and out by the rate of its day.
 * - Every trade is re-booked in dollars on its own day: a lira asset's cost is its lira cost
 *   ÷ that day's rate, a dollar asset's cost is its dollar price. Unrealized and realized
 *   gains, dividends and fees follow from those books.
 * - Lira held as cash loses or gains against the dollar: that is the "kur etkisi" line, the
 *   part of the dollar result no position explains.
 *
 * Pure: the lira view and its Dolar/TL series in, the dollar view out.
 */
import {
  buildLedger,
  dailyChange,
  dec,
  periodReturns,
  riskLevel,
  stepReturns,
  trDay,
  trDayStart,
  unitize,
  valuePortfolio,
  volatility,
  type Quote,
  type Transaction,
} from '@/domain';

import { fxAssetId } from '../engine';
import type { HoldingMarket } from './assetKind';
import type { Holding, PortfolioView } from './portfolioView';

export interface DollarRates {
  /** TRY per USD on each day of the series (the same length as its dates). */
  daily: number[];
  /** The rate now, and at the previous close (for today's change). */
  now: number;
  prev: number;
}

/** Each day's Dolar/TL rate for the view's days, or null when some day has none. */
export function dollarRates(view: PortfolioView): DollarRates | null {
  const { dates } = view.series;
  const { data } = view;
  const n = dates.length;
  const usd = data.benchmarks.find((b) => b.key === 'usd');
  if (!usd || n === 0 || usd.prices.length !== n || !usd.prices.every((p) => p > 0)) return null;
  const daily = [...usd.prices];
  // The rate today's lira figures were valued at: the dollar held as döviz, or the rate of a
  // dollar asset's quote. The last day then agrees with the value shown.
  const held = data.quotes[fxAssetId(view.portfolio.kind, 'USD')];
  const dollarQuote = Object.entries(data.quotes).find(
    ([id]) => data.assets.get(id)?.currency === 'USD',
  )?.[1];
  const pick = (...xs: (string | number | undefined)[]) =>
    xs.map(Number).find((x) => Number.isFinite(x) && x > 0);
  const live = pick(held?.price, dollarQuote?.fx);
  if (dates[n - 1] === view.today && live) daily[n - 1] = live;
  const now = daily[n - 1];
  const prev = pick(held?.prevClose, dollarQuote?.fxPrev) ?? (n > 1 ? daily[n - 2] : now);
  return { daily, now, prev };
}

/** The view in dollars, or null without a Dolar/TL rate for every day. */
export function inDollars(view: PortfolioView): PortfolioView | null {
  if (view.currency === 'USD') return view;
  const r = dollarRates(view);
  if (!r) return null;
  const { data } = view;
  const { dates } = view.series;
  const n = dates.length;

  // The rate of a record's day (the series has every day from the first record on).
  const index = new Map(dates.map((d, i) => [d, i]));
  const rateOn = (ts: string) => {
    const day = trDay(ts);
    const i = index.get(day);
    if (i !== undefined) return r.daily[i];
    return day < dates[0] ? r.daily[0] : r.now;
  };
  const isUsd = (assetId: string | undefined) =>
    !!assetId && data.assets.get(assetId)?.currency === 'USD';

  // The books re-kept in dollars: amounts at their day's rate; a dollar asset at its price.
  const txns: Transaction[] = data.txns.map((t) => {
    const rate = rateOn(t.ts);
    switch (t.type) {
      case 'DEPOSIT':
      case 'WITHDRAW':
      case 'FEE':
        return { ...t, amount: dec(t.amount).div(rate).toString() };
      case 'BUY':
      case 'SELL':
      case 'DIVIDEND':
        return {
          ...t,
          fxRate: isUsd(t.assetId)
            ? '1'
            : dec(t.fxRate ?? 1)
                .div(rate)
                .toString(),
        };
      default:
        return t;
    }
  });
  const quotes: Record<string, Quote> = {};
  for (const [id, q] of Object.entries(data.quotes)) {
    if (isUsd(id)) {
      quotes[id] = { ...q, fx: 1, fxPrev: 1 };
    } else {
      const fx = q.fx !== undefined ? Number(q.fx) : 1;
      const fxPrev = q.fxPrev !== undefined ? Number(q.fxPrev) : fx;
      quotes[id] = { ...q, fx: fx / r.now, fxPrev: fxPrev / r.prev };
    }
  }
  const ledger = buildLedger(txns, { method: data.engine.method });
  const books = valuePortfolio(ledger, quotes, { foreignCurrency: (id) => !isUsd(id) });
  const dayStart = trDayStart(view.today);
  const day = dailyChange(txns, quotes, dayStart, data.engine.method);
  const byId = new Map(books.positions.map((p) => [p.assetId, p]));

  const holdings: Holding[] = view.holdings.map((h) => {
    const p = byId.get(h.assetId);
    return {
      ...h,
      valueTRY: h.valueTRY / r.now,
      costTRY: p ? p.costTRY.toNumber() : h.costTRY / r.now,
      dailyChangeTRY: Number(day.byAsset[h.assetId] ?? 0),
      unrealizedTRY: p ? p.unrealizedTRY.toNumber() : 0,
      unrealizedRatio: p?.unrealizedRatio ? p.unrealizedRatio.toNumber() : null,
      realizedTRY: p ? p.realizedTRY.toNumber() : 0,
      dividendsTRY: p ? p.dividendsTRY.toNumber() : 0,
      fxSplit: null,
    };
  });

  const s = view.summary;
  const totalValue = s.totalValue / r.now;
  const netInvested = books.netInvested.toNumber();
  const netPnl = totalValue - netInvested;
  const realized = books.realized.toNumber();
  const unrealized = books.unrealized.toNumber();
  const dividends = books.dividends.toNumber();
  const accountFees = books.accountFees.toNumber();
  // Today: the value now against the value at the previous close, each at its own rate (lira
  // cash moves too); money that came in or went out today is not a market move.
  const lira = dailyChange(data.txns, data.quotes, dayStart, data.engine.method);
  const startTRY = lira.startValue.toNumber();
  const notMarketTRY = s.totalValue - startTRY - lira.total.toNumber();
  const startUsd = startTRY / r.prev;
  const dayUsd = totalValue - startUsd - notMarketTRY / r.now;
  const allocation = Object.fromEntries(
    Object.entries(s.allocation).map(([k, v]) => [k, v / r.now]),
  ) as Record<HoldingMarket, number>;

  // The daily series at each day's rate, and the time-weighted index of the dollar values.
  const values = view.series.values.map((v, i) => v / r.daily[i]);
  const flows = view.series.flows.map((f, i) => f / r.daily[i]);
  let running = 0;
  const netSeries = flows.map((f) => (running += f));
  const units = unitize(dates.map((date, i) => ({ date, value: values[i], flow: flows[i] })));
  const unitValues = units.map((u) => u.unitValue);

  return {
    ...view,
    currency: 'USD',
    summary: {
      ...s,
      totalValue,
      positions: s.positions / r.now,
      cash: s.cash / r.now,
      deposited: books.deposited.toNumber(),
      withdrawn: books.withdrawn.toNumber(),
      netInvested,
      netPnl,
      netPnlRatio: netInvested > 0 ? netPnl / netInvested : null,
      realized,
      unrealized,
      dividends,
      commissions: books.commissions.toNumber(),
      accountFees,
      cashFxEffect: netPnl - (unrealized + realized + dividends - accountFees),
      dailyChange: dayUsd,
      dailyChangeRatio: startUsd > 0 ? dayUsd / startUsd : null,
      allocation,
    },
    holdings,
    series: {
      dates,
      values,
      netInvested: netSeries,
      flows,
      cash: view.series.cash.map((c, i) => c / r.daily[i]),
      unitValues,
    },
    periodReturns: periodReturns(units, n ? dates[n - 1] : view.today),
    riskLevel: n >= 30 ? riskLevel(volatility(stepReturns(unitValues), 365)) : null,
    data: {
      ...data,
      // Comparisons in dollars too (BIST 100 in dollars).
      benchmarks: data.benchmarks.map((b) =>
        b.prices.length === n ? { ...b, prices: b.prices.map((p, i) => p / r.daily[i]) } : b,
      ),
    },
  };
}
