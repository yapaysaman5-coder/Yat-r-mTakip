import type { Transaction } from '@/domain';

import type { SqlDriver, SqlExecutor } from '../db/driver';
import type { MarketRouter } from '../market/router';
import { upsertAssets } from '../repo/assets';
import { getPortfolio, setPortfolioBes } from '../repo/portfolios';
import { tradeTime } from '../trade';
import type { BesContract, StoredAsset } from '../types';
import { createPortfolio, removePortfolio, type PortfolioChange } from './portfolios';
import { closeOnDay } from './trade';
import { saveTransaction } from './transactions';

/**
 * BES portföyü (docs/02-HESAPLAMA-MOTORU.md §17). The pension funds are ordinary FUND assets
 * priced from TEFAS. A contribution buys units of each fund by the contract's distribution at
 * that day's price (the money comes in as an automatic deposit, so "money in" = contributions).
 * The state contribution is a separate pot whose funds are not on TEFAS: its balance, as the
 * person reads it from the company, is kept on the contract.
 */
/** Units are kept to 6 decimals, as the pension companies do. */
const units6 = (n: number) => Math.floor(n * 1e6) / 1e6;
/** Records carry no time of day: midday on an earlier day, now for today (never the future). */
const recordTime = (day: string, now: Date) => tradeTime('FUND', day, now);

export type BesError =
  | { code: 'NO_PRICE'; funds: string[] }
  | { code: 'NO_ALLOCATION' }
  | { code: 'NOT_BES' }
  | { code: 'BAD_INPUT'; detail: string }
  | { code: 'SAVE'; detail: string }
  | { code: Exclude<PortfolioChange, { ok: true }>['reason'] };

export type BesResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? object : T))
  | ({
      ok: false;
    } & { error: BesError });

const fundAsset = (code: string, name?: string): StoredAsset => ({
  id: `FUND:${code}`,
  symbol: code,
  name: name ?? code,
  market: 'FUND',
  currency: 'TRY',
  providerSymbol: code,
});

/** The day's price of each fund; null for those TEFAS (or the phone) does not have. */
async function navs(
  db: SqlDriver,
  router: MarketRouter | null,
  codes: readonly string[],
  day: string,
): Promise<Map<string, number | null>> {
  const out = new Map<string, number | null>();
  for (const code of codes) {
    const c = await closeOnDay(db, router, `FUND:${code}`, day);
    out.set(code, c && c.close > 0 ? c.close : null);
  }
  return out;
}

function normalized(allocation: Record<string, number>): [string, number][] {
  const entries = Object.entries(allocation).filter(([, w]) => w > 0);
  const sum = entries.reduce((s, [, w]) => s + w, 0);
  return sum > 0 ? entries.map(([k, w]) => [k, w / sum]) : [];
}

async function save(db: SqlDriver, portfolioId: string, t: Omit<Transaction, 'id'>, now: Date) {
  const r = await saveTransaction(db, portfolioId, { id: '', ...t } as Transaction, { now });
  if (!r.ok) throw new Error(JSON.stringify(r.rejection ?? r));
}

export interface OpeningBalance {
  /** Units held of each fund today (from the company's app or e-Devlet). */
  units: Record<string, number>;
  /** Contributions paid so far (without the state contribution). */
  paid: number;
  /** State contribution balance today. */
  stateBalance?: number;
}

/**
 * A new BES portfolio. With an opening balance the funds are recorded as bought today at a
 * cost equal to the contributions paid (split by today's value), so the gain so far shows at
 * once and every later contribution adds to it.
 */
export async function createBesPortfolio(
  db: SqlDriver,
  input: {
    name: string;
    contract: Omit<BesContract, 'stateBalances'>;
    fundNames?: Record<string, string>;
    opening?: OpeningBalance;
    day: string;
  },
  { router, now = new Date() }: { router: MarketRouter | null; now?: Date },
): Promise<BesResult<{ portfolioId: string }>> {
  const alloc = normalized(input.contract.allocation);
  if (alloc.length === 0) return { ok: false, error: { code: 'NO_ALLOCATION' } };
  const held = input.opening ? Object.entries(input.opening.units).filter(([, u]) => u > 0) : [];
  const codes = [...new Set([...alloc.map(([c]) => c), ...held.map(([c]) => c)])];
  await upsertAssets(
    db,
    codes.map((c) => fundAsset(c, input.fundNames?.[c])),
    now.toISOString(),
  );
  // Prices first: nothing is created if a fund cannot be priced.
  const prices = held.length
    ? await navs(
        db,
        router,
        held.map(([c]) => c),
        input.day,
      )
    : new Map();
  const missing = held.filter(([c]) => !prices.get(c)).map(([c]) => c);
  if (missing.length) return { ok: false, error: { code: 'NO_PRICE', funds: missing } };

  const created = await createPortfolio(db, input.name, { now });
  if (!created.ok) return { ok: false, error: { code: created.reason } };
  const portfolioId = created.portfolio!.id;
  const contract: BesContract = {
    ...input.contract,
    allocation: Object.fromEntries(alloc),
    stateBalances: [],
  };
  await setPortfolioBes(db, portfolioId, contract);

  try {
    if (input.opening && held.length) {
      // Recorded at that day's value: the portfolio's returns start from here, while the
      // contract remembers what had been paid in (for the lifetime gain on the BES screen).
      for (const [code, u] of held) {
        await save(
          db,
          portfolioId,
          {
            type: 'BUY',
            ts: recordTime(input.day, now),
            assetId: `FUND:${code}`,
            quantity: String(units6(u)),
            price: String(prices.get(code)),
            note: 'Açılış bakiyesi',
          },
          now,
        );
      }
      const value = held.reduce((sum, [c, u]) => sum + units6(u) * prices.get(c)!, 0);
      await setPortfolioBes(db, portfolioId, {
        ...contract,
        opening: {
          day: input.day,
          value,
          paid: input.opening.paid > 0 ? input.opening.paid : value,
        },
      });
    }
    if (input.opening?.stateBalance) {
      await setStateBalance(db, portfolioId, input.day, input.opening.stateBalance);
    }
  } catch (e) {
    // Nothing half-made stays behind: the person can simply try again.
    await db.transaction((tx) => removePortfolio(tx, portfolioId));
    return { ok: false, error: { code: 'SAVE', detail: String(e) } };
  }
  return { ok: true, portfolioId };
}

/** The contract of a BES portfolio. */
async function contractOf(db: SqlExecutor, portfolioId: string) {
  const p = await getPortfolio(db, portfolioId);
  return p?.bes ?? null;
}

export interface ContributionLine {
  code: string;
  share: number;
  amount: number;
  price: number;
  units: number;
}

/** What a contribution buys, by the contract's distribution and that day's prices. */
export async function planContribution(
  db: SqlDriver,
  portfolioId: string,
  { day, amount }: { day: string; amount: number },
  { router }: { router: MarketRouter | null },
): Promise<BesResult<{ lines: ContributionLine[] }>> {
  const contract = await contractOf(db, portfolioId);
  if (!contract) return { ok: false, error: { code: 'NOT_BES' } };
  if (!(amount > 0)) return { ok: false, error: { code: 'BAD_INPUT', detail: 'amount' } };
  const alloc = normalized(contract.allocation);
  if (alloc.length === 0) return { ok: false, error: { code: 'NO_ALLOCATION' } };
  const prices = await navs(
    db,
    router,
    alloc.map(([c]) => c),
    day,
  );
  const missing = alloc.filter(([c]) => !prices.get(c)).map(([c]) => c);
  if (missing.length) return { ok: false, error: { code: 'NO_PRICE', funds: missing } };
  return {
    ok: true,
    lines: alloc.map(([code, share]) => {
      const price = prices.get(code)!;
      const part = amount * share;
      return { code, share, amount: part, price, units: units6(part / price) };
    }),
  };
}

/** Records a contribution: one purchase per fund (the money comes in automatically). */
export async function addContribution(
  db: SqlDriver,
  portfolioId: string,
  { day, amount }: { day: string; amount: number },
  { router, now = new Date() }: { router: MarketRouter | null; now?: Date },
): Promise<BesResult<{ lines: ContributionLine[] }>> {
  const plan = await planContribution(db, portfolioId, { day, amount }, { router });
  if (!plan.ok) return plan;
  try {
    for (const l of plan.lines) {
      if (!(l.units > 0)) continue;
      await save(
        db,
        portfolioId,
        {
          type: 'BUY',
          ts: recordTime(day, now),
          assetId: `FUND:${l.code}`,
          quantity: String(l.units),
          price: String(l.price),
          note: 'Katkı payı',
        },
        now,
      );
    }
  } catch (e) {
    return { ok: false, error: { code: 'SAVE', detail: String(e) } };
  }
  return plan;
}

/**
 * The state contribution balance on a day, as read from the company. It is a separate pot,
 * not the person's money: kept on the contract and shown with its vesting, outside the
 * portfolio's value and returns.
 */
export async function setStateBalance(
  db: SqlDriver,
  portfolioId: string,
  day: string,
  balance: number,
): Promise<BesResult> {
  const contract = await contractOf(db, portfolioId);
  if (!contract) return { ok: false, error: { code: 'NOT_BES' } };
  if (!(balance >= 0)) return { ok: false, error: { code: 'BAD_INPUT', detail: 'balance' } };
  const balances = [
    ...contract.stateBalances.filter((b) => b.date !== day),
    { date: day, balance },
  ].sort((a, b) => (a.date < b.date ? -1 : 1));
  await setPortfolioBes(db, portfolioId, { ...contract, stateBalances: balances });
  return { ok: true };
}

/**
 * Fon dağılımı değişikliği: units of one fund sold at that day's price and the money put into
 * another. Counts against the yearly limit.
 */
export async function switchFund(
  db: SqlDriver,
  portfolioId: string,
  { day, from, to, units }: { day: string; from: string; to: string; units: number },
  { router, now = new Date() }: { router: MarketRouter | null; now?: Date },
): Promise<BesResult<{ amount: number; boughtUnits: number }>> {
  if (from === to || !(units > 0))
    return { ok: false, error: { code: 'BAD_INPUT', detail: 'units' } };
  const contract = await contractOf(db, portfolioId);
  if (!contract) return { ok: false, error: { code: 'NOT_BES' } };
  await upsertAssets(db, [fundAsset(to)], now.toISOString());
  const prices = await navs(db, router, [from, to], day);
  const missing = [from, to].filter((c) => !prices.get(c));
  if (missing.length) return { ok: false, error: { code: 'NO_PRICE', funds: missing } };
  const amount = units * prices.get(from)!;
  const boughtUnits = units6(amount / prices.get(to)!);
  // The sale first: at one moment the ledger would take the purchase first and, finding no
  // cash for it, add a deposit that never happened.
  const ts = recordTime(day, now);
  const after = new Date(Date.parse(ts) + 1000).toISOString();
  try {
    await save(
      db,
      portfolioId,
      {
        type: 'SELL',
        ts,
        assetId: `FUND:${from}`,
        quantity: String(units6(units)),
        price: String(prices.get(from)),
        note: 'Fon değişimi',
      },
      now,
    );
    await save(
      db,
      portfolioId,
      {
        type: 'BUY',
        ts: after,
        assetId: `FUND:${to}`,
        quantity: String(boughtUnits),
        price: String(prices.get(to)),
        note: 'Fon değişimi',
      },
      now,
    );
  } catch (e) {
    return { ok: false, error: { code: 'SAVE', detail: String(e) } };
  }
  return { ok: true, amount, boughtUnits };
}

/** Updates the contract (distribution, dates, monthly amount); balances stay. */
export async function updateBesContract(
  db: SqlDriver,
  portfolioId: string,
  patch: Partial<Omit<BesContract, 'stateBalances'>>,
): Promise<BesResult> {
  const contract = await contractOf(db, portfolioId);
  if (!contract) return { ok: false, error: { code: 'NOT_BES' } };
  const next: BesContract = { ...contract, ...patch };
  if (patch.allocation) next.allocation = Object.fromEntries(normalized(patch.allocation));
  await setPortfolioBes(db, portfolioId, next);
  return { ok: true };
}

export const BES_ERROR: Record<BesError['code'], string> = {
  NO_PRICE: 'TEFAS’tan fiyat alınamadı',
  NO_ALLOCATION: 'Fon dağılımı boş',
  NOT_BES: 'Bu bir BES portföyü değil',
  BAD_INPUT: 'Değerleri kontrol et',
  SAVE: 'Kayıt yapılamadı',
  EMPTY_NAME: 'Bir ad yaz.',
  NAME_TAKEN: 'Bu adla bir portföy zaten var.',
  LAST_PORTFOLIO: 'Son kendi portföyün silinemez.',
  NOT_FOUND: 'Portföy bulunamadı.',
};
