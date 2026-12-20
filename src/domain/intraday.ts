import { dec, ONE, ZERO, type Dec } from './decimal';
import { applyTransaction, createLedger } from './ledger';
import { sortTransactions } from './order';
import type { Asset, CostMethod, Currency, Transaction } from './types';

/**
 * The portfolio's value inside a day or a week (docs/02-HESAPLAMA-MOTORU.md §18.8): at each
 * moment, the holdings and cash as of that moment, priced at that moment.
 *
 * A price path is a list of (time, price) pairs; between two of them the earlier one holds.
 * Before its first pair an asset is at its `start` price (the close the chart starts from).
 * An asset without a path stays at its `start` price; an asset without a `start` price falls
 * back to its last trade price (as the daily series does).
 */
export interface PricePath {
  /** Price at the chart's start (previous close), in the asset's currency. */
  start: number;
  /** Later prices, ascending by time. */
  path: readonly (readonly [t: number, price: number])[];
}

export interface IntradayPoint {
  /** Epoch ms. */
  t: number;
  /** Positions at market value + cash, TRY. */
  value: number;
  cash: number;
  netInvested: number;
  /** Money put in (+) or taken out (−) since the previous point. */
  flow: number;
}

class Cursor {
  private k = -1;
  constructor(private readonly p: PricePath) {}
  at(t: number): number {
    const path = this.p.path;
    while (this.k + 1 < path.length && path[this.k + 1][0] <= t) this.k++;
    return this.k >= 0 ? path[this.k][1] : this.p.start;
  }
}

export function buildIntradaySeries(
  txns: readonly Transaction[],
  assets: ReadonlyMap<string, Asset>,
  prices: Readonly<Record<string, PricePath>>,
  fx: Readonly<Partial<Record<Currency, PricePath>>>,
  times: readonly number[],
  method: CostMethod = 'average',
): IntradayPoint[] {
  const sorted = sortTransactions(txns);
  const state = createLedger(method);
  const priceAt = new Map(Object.entries(prices).map(([id, p]) => [id, new Cursor(p)]));
  const fxAt = new Map(
    (Object.entries(fx) as [Currency, PricePath][]).map(([c, p]) => [c, new Cursor(p)]),
  );
  let i = 0;
  let netInvested: Dec = ZERO;
  const out: IntradayPoint[] = [];
  times.forEach((t, k) => {
    // The first point is the start: what was held before it. Later points include the
    // records up to and including their moment.
    let flow: Dec = ZERO;
    while (i < sorted.length) {
      const at = Date.parse(sorted[i].ts);
      if (k === 0 ? at >= t : at > t) break;
      const tx = sorted[i];
      applyTransaction(state, tx);
      if (tx.type === 'DEPOSIT') flow = flow.plus(dec(tx.amount));
      if (tx.type === 'WITHDRAW') flow = flow.minus(dec(tx.amount));
      i++;
    }
    netInvested = netInvested.plus(flow);
    let positions: Dec = ZERO;
    for (const p of state.positions.values()) {
      if (!p.quantity.gt(0)) continue;
      const asset = assets.get(p.assetId);
      const cursor = priceAt.get(p.assetId);
      const price = cursor ? dec(cursor.at(t)) : p.lastTradePrice;
      const cur = asset?.currency ?? 'TRY';
      const rateCursor = cur === 'TRY' ? null : fxAt.get(cur);
      const rate = cur === 'TRY' ? ONE : rateCursor ? dec(rateCursor.at(t)) : p.lastTradeFx;
      positions = positions.plus(p.quantity.times(price).times(rate));
    }
    out.push({
      t,
      value: positions.plus(state.cash).toNumber(),
      cash: state.cash.toNumber(),
      // The first point carries no flow: it is where the chart starts.
      netInvested: netInvested.toNumber(),
      flow: k === 0 ? 0 : flow.toNumber(),
    });
  });
  return out;
}

/** Assets held at some moment of [from, to]: those open at `from` and those traded inside. */
export function assetsHeldBetween(
  txns: readonly Transaction[],
  from: number,
  to: number,
  method: CostMethod = 'average',
): string[] {
  const state = createLedger(method);
  const traded = new Set<string>();
  for (const t of sortTransactions(txns)) {
    const at = Date.parse(t.ts);
    if (at < from) applyTransaction(state, t);
    else if (at <= to && t.assetId && (t.type === 'BUY' || t.type === 'SELL'))
      traded.add(t.assetId);
  }
  const held = [...state.positions.values()].filter((p) => p.quantity.gt(0)).map((p) => p.assetId);
  return [...new Set([...held, ...traded])];
}
