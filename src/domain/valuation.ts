import { dec, ONE, sum, ZERO, type Dec } from './decimal';
import { buildLedger, openPositions, type LedgerState, type PositionState } from './ledger';
import type { CostMethod, Quote, Transaction } from './types';

/**
 * Valuation of a ledger at given quotes (docs/02-HESAPLAMA-MOTORU.md §5–§6).
 * All results in TRY unless noted.
 */

export interface FxSplit {
  /** Gain from the asset's own price move, at the average purchase exchange rate. */
  priceEffect: Dec;
  /** Gain from the currency move on today's value. */
  fxEffect: Dec;
}

export interface PositionValuation {
  assetId: string;
  quantity: Dec;
  /** Average cost per unit incl. commissions, asset currency (= break-even price). */
  averageCost: Dec;
  costTRY: Dec;
  price: Dec;
  fx: Dec;
  valueTRY: Dec;
  unrealizedTRY: Dec;
  /** null when the cost is zero. */
  unrealizedRatio: Dec | null;
  /** Share of the portfolio's total value (0–1). */
  weight: Dec;
  realizedTRY: Dec;
  dividendsTRY: Dec;
  /** Only for assets priced in a foreign currency. */
  fxSplit: FxSplit | null;
  /** true when no quote was supplied and the last trade price was used instead. */
  stale: boolean;
}

export interface PortfolioValuation {
  positions: PositionValuation[];
  cash: Dec;
  positionsValue: Dec;
  totalValue: Dec;
  deposited: Dec;
  withdrawn: Dec;
  netInvested: Dec;
  /** Total value − net invested. */
  netPnl: Dec;
  /** Net P/L ÷ net invested; null when net invested ≤ 0 (shown as "—"). */
  simpleReturn: Dec | null;
  realized: Dec;
  unrealized: Dec;
  dividends: Dec;
  accountFees: Dec;
  commissions: Dec;
  /** Assets valued at their last trade price because no quote was given. */
  staleAssets: string[];
}

/**
 * Splits a foreign-currency position's TRY gain into price and currency effects (doc §5.2):
 * priceEffect = (P₁ − P₀)·Q·K₀ and fxEffect = P₁·Q·(K₁ − K₀); their sum is the whole gain.
 */
export function fxDecomposition(p: PositionState, price: Dec, fx: Dec): FxSplit | null {
  if (!p.quantity.gt(0) || !p.cost.gt(0)) return null;
  const avgPrice = p.cost.div(p.quantity); // P₀
  const avgFx = p.costTRY.div(p.cost); // K₀
  return {
    priceEffect: price.minus(avgPrice).times(p.quantity).times(avgFx),
    fxEffect: price.times(p.quantity).times(fx.minus(avgFx)),
  };
}

export function valuePortfolio(
  ledger: LedgerState,
  quotes: Readonly<Record<string, Quote | undefined>>,
  options: { foreignCurrency?: (assetId: string) => boolean } = {},
): PortfolioValuation {
  const staleAssets: string[] = [];
  const rows = openPositions(ledger).map((p) => {
    const q = quotes[p.assetId];
    const stale = !q;
    if (stale) staleAssets.push(p.assetId);
    const price = q ? dec(q.price) : p.lastTradePrice;
    const fx = q?.fx !== undefined ? dec(q.fx) : q ? ONE : p.lastTradeFx;
    const valueTRY = p.quantity.times(price).times(fx);
    const unrealizedTRY = valueTRY.minus(p.costTRY);
    const isForeign = options.foreignCurrency
      ? options.foreignCurrency(p.assetId)
      : !fx.eq(1) || !p.costTRY.eq(p.cost);
    return {
      p,
      row: {
        assetId: p.assetId,
        quantity: p.quantity,
        averageCost: p.cost.div(p.quantity),
        costTRY: p.costTRY,
        price,
        fx,
        valueTRY,
        unrealizedTRY,
        unrealizedRatio: p.costTRY.gt(0) ? unrealizedTRY.div(p.costTRY) : null,
        weight: ZERO,
        realizedTRY: p.realizedTRY,
        dividendsTRY: p.dividendsTRY,
        fxSplit: isForeign ? fxDecomposition(p, price, fx) : null,
        stale,
      } satisfies PositionValuation,
    };
  });

  const positionsValue = sum(rows.map((r) => r.row.valueTRY));
  const totalValue = positionsValue.plus(ledger.cash);
  for (const r of rows) {
    r.row.weight = totalValue.gt(0) ? r.row.valueTRY.div(totalValue) : ZERO;
  }
  const netInvested = ledger.deposited.minus(ledger.withdrawn);
  const netPnl = totalValue.minus(netInvested);

  return {
    positions: rows.map((r) => r.row).sort((a, b) => b.valueTRY.comparedTo(a.valueTRY)),
    cash: ledger.cash,
    positionsValue,
    totalValue,
    deposited: ledger.deposited,
    withdrawn: ledger.withdrawn,
    netInvested,
    netPnl,
    simpleReturn: netInvested.gt(0) ? netPnl.div(netInvested) : null,
    realized: ledger.realizedTotal,
    unrealized: sum(rows.map((r) => r.row.unrealizedTRY)),
    dividends: ledger.dividends,
    accountFees: ledger.accountFees,
    commissions: ledger.commissions,
    staleAssets,
  };
}

/**
 * Core identity (doc §6): net P/L = unrealized + realized + dividends − account fees.
 * Returns the difference (zero when the books balance).
 */
export function identityGap(v: PortfolioValuation): Dec {
  return v.netPnl.minus(v.unrealized.plus(v.realized).plus(v.dividends).minus(v.accountFees));
}

export interface DailyChange {
  /** Per asset: today's P/L in TRY. */
  byAsset: Record<string, Dec>;
  total: Dec;
  /** Value at the start of the day (positions at previous close + cash). */
  startValue: Dec;
  /** total ÷ startValue; null when the day started empty. */
  ratio: Dec | null;
}

/**
 * Yesterday's close in today's units: after a split a source may give it already adjusted or
 * still as traded; whichever is nearer today's price is what it is.
 */
function inNewUnits(prev: Dec, price: Dec, split: number): Dec {
  if (split === 1 || !prev.gt(0) || !price.gt(0)) return prev;
  const gap = Math.log(prev.div(price).toNumber());
  return Math.abs(gap - Math.log(split)) < Math.abs(gap) ? prev.div(split) : prev;
}

/**
 * Today's change (doc §5.3), per asset:
 *   (value now + today's sale proceeds) − (value at previous close + today's purchases).
 * This covers units held since yesterday, bought today, and bought and sold today.
 * Dividends and deposits are not market moves and are excluded; money added today is part of
 * what the percentage is measured against.
 */
export function dailyChange(
  txns: readonly Transaction[],
  quotes: Readonly<Record<string, Quote | undefined>>,
  dayStart: string | number,
  method: CostMethod = 'average',
): DailyChange {
  const start = buildLedger(txns, { before: dayStart, method });
  const now = buildLedger(txns, { method });
  const startMs = new Date(dayStart).getTime();

  const bought: Record<string, Dec> = {};
  const sold: Record<string, Dec> = {};
  const splitToday: Record<string, number> = {};
  let added = ZERO;
  for (const t of txns) {
    if (Date.parse(t.ts) < startMs) continue;
    if (t.type === 'DEPOSIT') added = added.plus(dec(t.amount));
    if (!t.assetId) continue;
    if (t.type === 'SPLIT' && Number(t.splitRatio) > 0) {
      splitToday[t.assetId] = (splitToday[t.assetId] ?? 1) * Number(t.splitRatio);
    }
    const fx = t.fxRate ? dec(t.fxRate) : ONE;
    const gross = dec(t.quantity).times(dec(t.price));
    if (t.type === 'BUY') {
      bought[t.assetId] = (bought[t.assetId] ?? ZERO).plus(gross.plus(dec(t.fee)).times(fx));
    } else if (t.type === 'SELL') {
      sold[t.assetId] = (sold[t.assetId] ?? ZERO).plus(gross.minus(dec(t.fee)).times(fx));
    }
  }

  const assetIds = new Set<string>([
    ...openPositions(start).map((p) => p.assetId),
    ...openPositions(now).map((p) => p.assetId),
    ...Object.keys(bought),
    ...Object.keys(sold),
  ]);

  const byAsset: Record<string, Dec> = {};
  let startPositions = ZERO;
  for (const id of assetIds) {
    const q = quotes[id];
    const qtyStart = start.positions.get(id)?.quantity ?? ZERO;
    const qtyNow = now.positions.get(id)?.quantity ?? ZERO;
    const last = now.positions.get(id) ?? start.positions.get(id);
    const price = q ? dec(q.price) : (last?.lastTradePrice ?? ZERO);
    // Without a price yet, the last trade's own price and rate (no made-up change).
    const fx = q?.fx !== undefined ? dec(q.fx) : q ? ONE : (last?.lastTradeFx ?? ONE);
    const prev = q?.prevClose !== undefined ? dec(q.prevClose) : price;
    const fxPrev = q?.fxPrev !== undefined ? dec(q.fxPrev) : fx;
    const split = splitToday[id] ?? 1;
    const valueStart = qtyStart
      .times(split)
      .times(inNewUnits(prev, price, split))
      .times(fxPrev);
    const valueNow = qtyNow.times(price).times(fx);
    startPositions = startPositions.plus(valueStart);
    byAsset[id] = valueNow
      .plus(sold[id] ?? ZERO)
      .minus(valueStart)
      .minus(bought[id] ?? ZERO);
  }

  const total = sum(Object.values(byAsset));
  const startValue = startPositions.plus(start.cash);
  const ratio = startValue.gt(0) ? total.div(startValue.plus(added)) : null;
  return { byAsset, total, startValue, ratio };
}
