import {
  NEW_MONEY_NOTE,
  addDays,
  dec,
  toStr,
  trDay,
  trDayStart,
  validateTransaction,
  type Dec,
  type LedgerIssue,
  type Transaction,
} from '@/domain';

import type { SqlDriver } from '../db/driver';
import type { EngineOptions } from '../engine';
import { newId } from '../ids';
import { resolveAsset, type Resolved } from '../import/assets';
import type { ImportRow, ParsedImport, RowError } from '../import/rows';
import { instrumentFor } from '../market/instruments';
import type { MarketRouter } from '../market/router';
import { getAssets, listAssets } from '../repo/assets';
import { upsertDays } from '../repo/prices';
import { listTransactions } from '../repo/transactions';
import { tradeTime } from '../trade';
import type { StoredAsset } from '../types';
import { closeOnDay, ensureAsset } from './trade';
import { newLedgerIssues, restoreTransactions, type BatchResult } from './transactions';

/**
 * Importing records from a spreadsheet (docs/01 §6.26). `planImport` turns parsed rows into
 * records without writing any; `selectRows` leaves out what the ledger cannot take;
 * `runImport` writes the rest as one change.
 */
export interface PlannedRow {
  line: number;
  txn: Transaction;
  asset?: StoredAsset;
  /** A record like this one is already in the portfolio. */
  duplicate: boolean;
}

export interface ImportPlan {
  rows: PlannedRow[];
  errors: RowError[];
  /** The portfolio's own records when the plan was made. */
  existing: Transaction[];
  /** Template examples and the app's automatic records, left out. */
  examples: number;
  automatic: number;
  /** Tickers outside the catalogs, taken as typed. */
  unverified: string[];
}

const round = (v: Dec) => toStr(v.toDecimalPlaces(8));

/** When in its day a row without a time happens: money comes in first and leaves last. */
function timeFor(row: ImportRow, asset: StoredAsset | undefined, now: Date): string {
  if (row.type === 'SPLIT') return new Date(trDayStart(row.day)).toISOString();
  const cash = row.type === 'DEPOSIT' ? '09:00' : row.type === 'WITHDRAW' ? '23:00' : undefined;
  const today = row.day === trDay(now);
  const time =
    row.time ?? (today ? undefined : (cash ?? (row.type === 'FEE' ? '23:00' : undefined)));
  return tradeTime(asset?.market ?? 'CUSTOM', row.day, now, time);
}

/** Lira per dollar / euro on the days the rows need, fetched in one request each. */
async function fxRates(
  db: SqlDriver,
  router: MarketRouter | null,
  wanted: Map<'USD' | 'EUR', Set<string>>,
): Promise<Map<string, string>> {
  const rates = new Map<string, string>();
  for (const [currency, days] of wanted) {
    const id = `FX:${currency}TRY`;
    const inst = instrumentFor(id)!;
    // Only when it is new: ensureAsset drops stored prices when an asset's source changes.
    if (!(await getAssets(db, [id])).has(id)) {
      const { market, symbol, name, currency: priced } = inst;
      await ensureAsset(db, { id, market, symbol, name, currency: priced });
    }
    const sorted = [...days].sort();
    if (router) {
      try {
        const h = await router.history(inst, addDays(sorted[0], -10), sorted[sorted.length - 1]);
        await upsertDays(db, id, h.closes);
      } catch {
        // Offline: the rates already stored are used; the rest ask for "Kur (TL)".
      }
    }
    for (const day of sorted) {
      const close = await closeOnDay(db, null, id, day);
      // A rate from more than a week before the day is not that day's rate.
      if (close && close.date >= addDays(day, -7)) {
        rates.set(`${currency}|${day}`, String(Number(close.close.toFixed(6))));
      }
    }
  }
  return rates;
}

interface Draft {
  row: ImportRow;
  asset?: StoredAsset;
}

/** The currency whose rate a row needs and does not give. */
function rateNeeded({ row, asset }: Draft): 'USD' | 'EUR' | null {
  if (row.fx) return null;
  const currency = asset ? asset.currency : (row.currency ?? 'TRY');
  return currency === 'TRY' ? null : currency;
}

function toTxn(draft: Draft, rate: string | undefined, now: Date): Transaction | string {
  const { row, asset } = draft;
  const assetCcy = asset?.currency ?? 'TRY';
  const rowCcy = row.currency ?? assetCcy;
  const own = asset ? assetCcy : rowCcy;
  if (own !== 'TRY' && !(rate && dec(rate).gt(0))) {
    return `${trDayLabel(row.day)} kuru bulunamadı; Kur (TL) sütununu yaz`;
  }
  const fx = own === 'TRY' ? dec(1) : dec(rate);
  if (asset && rowCcy !== assetCcy && rowCcy !== 'TRY') {
    return `${asset.symbol} ${assetCcy} ile fiyatlanır; Para birimi ${rowCcy} olamaz`;
  }
  if (asset && assetCcy === 'TRY' && rowCcy !== 'TRY') {
    return `${asset.symbol} TL ile fiyatlanır; Para birimi ${rowCcy} olamaz`;
  }
  // A figure written in the row's currency, in the asset's (lira → dollars at the day's rate).
  const inAsset = (v: string) => (asset && rowCcy !== assetCcy ? dec(v).div(fx) : dec(v));
  const fromTry = (v: string) => (asset ? dec(v).div(fx) : dec(v));
  const txn: Transaction = {
    id: '',
    type: row.type,
    ts: timeFor(row, asset, now),
    ...(asset ? { assetId: asset.id } : {}),
    ...(row.note ? { note: row.note } : {}),
  };

  switch (row.type) {
    case 'BUY':
    case 'SELL': {
      if (!row.quantity) return 'Adet boş';
      if (!row.price) return 'Fiyat boş';
      const fee = row.feeTry ? fromTry(row.feeTry) : row.fee ? inAsset(row.fee) : dec(0);
      Object.assign(txn, {
        quantity: row.quantity,
        price: round(inAsset(row.price)),
        fee: round(fee),
        fxRate: toStr(fx),
      });
      break;
    }
    case 'DEPOSIT':
    case 'WITHDRAW':
    case 'FEE': {
      // Cash is kept in lira; a withdrawal written with a minus sign is the same withdrawal.
      const amount = row.amount
        ? dec(row.amount).times(rowCcy === 'TRY' ? 1 : fx)
        : row.cashTry
          ? dec(row.cashTry)
          : null;
      if (!amount) return 'Tutar boş';
      const signed = row.type === 'DEPOSIT' ? amount : amount.abs();
      txn.amount = toStr(signed.toDecimalPlaces(2));
      break;
    }
    case 'DIVIDEND': {
      const tax = row.taxTry ? fromTry(row.taxTry) : row.tax ? inAsset(row.tax) : dec(0);
      const gross = row.amount
        ? inAsset(row.amount)
        : row.cashTry
          ? fromTry(row.cashTry).plus(tax)
          : null;
      if (!gross) return 'Tutar boş (brüt temettü)';
      Object.assign(txn, { amount: round(gross), tax: round(tax), fxRate: toStr(fx) });
      break;
    }
    case 'SPLIT':
      if (!row.ratio) return 'Oran boş (%100 bedelsiz için 2)';
      txn.splitRatio = row.ratio;
      break;
  }
  return txn;
}

const trDayLabel = (day: string) => day.split('-').reverse().join('.');

const FIELD_NAMES: Partial<Record<keyof Transaction, string>> = {
  quantity: 'Adet',
  price: 'Fiyat',
  fee: 'Komisyon',
  fxRate: 'Kur',
  amount: 'Tutar',
  tax: 'Stopaj',
  splitRatio: 'Oran',
  ts: 'Tarih',
};

function invalidText(txn: Transaction, now: Date, asset?: StoredAsset): string | null {
  const [issue] = validateTransaction(txn, {
    now: now.getTime(),
    ...(asset ? { assets: new Map([[asset.id, asset]]) } : {}),
  });
  if (!issue) return null;
  const field = FIELD_NAMES[issue.field] ?? issue.field;
  switch (issue.code) {
    case 'FUTURE_DATE':
      return 'İleri tarihli kayıt eklenemez';
    case 'TAX_EXCEEDS_AMOUNT':
      return 'Stopaj brüt tutardan büyük';
    case 'SPLIT_RATIO_ONE':
      return 'Oran 1 olamaz';
    default:
      return `${field} geçersiz`;
  }
}

/** Figures that differ only by the rounding of a file are the same. */
function close(a: string | undefined, b: string | undefined): boolean {
  const x = Number(a ?? 0);
  const y = Number(b ?? 0);
  return Math.abs(x - y) <= Math.max(Math.abs(x), Math.abs(y)) * 1e-6 + 1e-9;
}

function sameRecord(a: Transaction, b: Transaction): boolean {
  if (a.type !== b.type || a.assetId !== b.assetId || trDay(a.ts) !== trDay(b.ts)) return false;
  if (a.type === 'BUY' || a.type === 'SELL') {
    return close(a.quantity, b.quantity) && close(a.price, b.price);
  }
  return a.type === 'SPLIT' || close(a.amount, b.amount);
}

export async function planImport(
  db: SqlDriver,
  router: MarketRouter | null,
  portfolioId: string,
  parsed: ParsedImport,
  now = new Date(),
): Promise<ImportPlan> {
  const recorded = await listAssets(db);
  const existing = await listTransactions(db, portfolioId);
  const errors: RowError[] = [...parsed.errors];
  const unverified = new Set<string>();
  const resolved = new Map<string, Resolved>();
  const drafts: Draft[] = [];
  const autoRows: ImportRow[] = [];

  for (const row of parsed.rows) {
    if (row.auto) {
      autoRows.push(row);
      continue;
    }
    if (row.type === 'DEPOSIT' || row.type === 'WITHDRAW' || row.type === 'FEE') {
      drafts.push({ row });
      continue;
    }
    if (!row.symbol) {
      errors.push({ line: row.line, message: 'Varlık boş' });
      continue;
    }
    const key = `${row.market ?? ''}|${row.symbol}`;
    const hit = resolved.get(key) ?? resolveAsset(row.symbol, row.market, recorded);
    resolved.set(key, hit);
    if (!hit.ok) {
      errors.push({ line: row.line, message: hit.message });
      continue;
    }
    if (hit.unverified) unverified.add(hit.asset.symbol);
    drafts.push({ row, asset: hit.asset });
  }

  const wanted = new Map<'USD' | 'EUR', Set<string>>();
  for (const d of drafts) {
    const currency = rateNeeded(d);
    if (currency) wanted.set(currency, (wanted.get(currency) ?? new Set()).add(d.row.day));
  }
  const rates = await fxRates(db, router, wanted);

  const unmatched = [...existing];
  const rows: PlannedRow[] = [];
  for (const d of drafts) {
    const currency = rateNeeded(d);
    const made = toTxn(d, currency ? rates.get(`${currency}|${d.row.day}`) : d.row.fx, now);
    const message = typeof made === 'string' ? made : invalidText(made, now, d.asset);
    if (typeof made === 'string' || message) {
      errors.push({ line: d.row.line, message: message! });
      continue;
    }
    // Each recorded one stands for one row only: two equal buys in a day stay two.
    const at = unmatched.findIndex((t) => sameRecord(t, made));
    if (at >= 0) unmatched.splice(at, 1);
    rows.push({
      line: d.row.line,
      txn: { ...made, id: newId('t') },
      ...(d.asset ? { asset: d.asset } : {}),
      duplicate: at >= 0,
    });
  }

  markWithdrawnProceeds(rows, autoRows);
  markNewMoney(rows, autoRows);
  errors.sort((a, b) => a.line - b.line);
  return {
    rows,
    errors,
    existing,
    examples: parsed.examples,
    automatic: autoRows.length,
    unverified: [...unverified],
  };
}

/**
 * The app's export writes a sale whose money was taken out as the sale plus an automatic
 * withdrawal: the sale gets its "parayı çek" mark back.
 */
function markWithdrawnProceeds(rows: PlannedRow[], autoRows: readonly ImportRow[]) {
  for (const w of autoRows) {
    if (w.type !== 'WITHDRAW' || !w.cashTry) continue;
    const taken = Math.abs(Number(w.cashTry));
    const sale = rows.find(({ txn }) => {
      if (txn.type !== 'SELL' || txn.withdrawProceeds || trDay(txn.ts) !== w.day) return false;
      const proceeds = dec(txn.quantity)
        .times(dec(txn.price))
        .minus(dec(txn.fee))
        .times(dec(txn.fxRate ?? '1'));
      return Math.abs(proceeds.toNumber() - taken) <= 0.05 + taken * 1e-6;
    });
    if (sale) sale.txn = { ...sale.txn, withdrawProceeds: true };
  }
}

/** Likewise a purchase paid with new money and its automatic deposit. */
function markNewMoney(rows: PlannedRow[], autoRows: readonly ImportRow[]) {
  for (const d of autoRows) {
    if (d.type !== 'DEPOSIT' || d.note !== NEW_MONEY_NOTE || !d.cashTry) continue;
    const paid = Math.abs(Number(d.cashTry));
    const purchase = rows.find(({ txn }) => {
      if (txn.type !== 'BUY' || txn.newMoney || trDay(txn.ts) !== d.day) return false;
      const cost = dec(txn.quantity)
        .times(dec(txn.price))
        .plus(dec(txn.fee))
        .times(dec(txn.fxRate ?? '1'));
      return Math.abs(cost.toNumber() - paid) <= 0.05 + paid * 1e-6;
    });
    if (purchase) purchase.txn = { ...purchase.txn, newMoney: true };
  }
}

const serious = (i: LedgerIssue) => i.code === 'OVERSELL' || i.code === 'NEGATIVE_CASH';

/**
 * The rows that can be written together: a sale of more than is held, or cash taken that is
 * not there, is left out with the reason (and whatever then no longer fits).
 */
export function selectRows(
  plan: ImportPlan,
  { includeDuplicates, engine }: { includeDuplicates: boolean; engine: EngineOptions },
): { accepted: PlannedRow[]; errors: RowError[] } {
  let accepted = plan.rows.filter((r) => includeDuplicates || !r.duplicate);
  const errors: RowError[] = [];
  for (;;) {
    const next = [...plan.existing, ...accepted.map((r) => r.txn)];
    const issues = newLedgerIssues(plan.existing, next, engine).filter(serious);
    if (!issues.length) break;
    const culprit = culpritOf(issues[0], accepted, next);
    if (!culprit) {
      errors.push({ line: 0, message: 'Dosya, portföydeki kayıtlarla çelişiyor; eklenmedi' });
      accepted = [];
      break;
    }
    errors.push({
      line: culprit.line,
      message:
        issues[0].code === 'OVERSELL'
          ? `${culprit.asset?.symbol ?? ''}: eldekinden fazla satış (önceki alışlar eksik olabilir)`
          : 'Yeterli nakit yok (önceki para girişi eksik olabilir)',
    });
    accepted = accepted.filter((r) => r !== culprit);
  }
  errors.sort((a, b) => a.line - b.line);
  return { accepted, errors };
}

/** The new row behind a ledger problem: its own record, or the latest one that can cause it. */
function culpritOf(
  issue: LedgerIssue,
  accepted: readonly PlannedRow[],
  next: readonly Transaction[],
): PlannedRow | undefined {
  const own = accepted.find((r) => r.txn.id === issue.txnId);
  if (own) return own;
  // The problem sits on an older record: an imported sale or withdrawal before it took too much.
  const at = next.find((t) => t.id === issue.txnId);
  const causes = accepted.filter(
    (r) =>
      (issue.code === 'OVERSELL'
        ? r.txn.type === 'SELL' && r.txn.assetId === at?.assetId
        : r.txn.type === 'WITHDRAW' || r.txn.type === 'FEE' || r.txn.type === 'BUY') &&
      (!at || Date.parse(r.txn.ts) <= Date.parse(at.ts)),
  );
  return causes.sort((a, b) => Date.parse(a.txn.ts) - Date.parse(b.txn.ts)).pop();
}

/** Writes the rows: the assets they need first, then every record as one change. */
export async function runImport(
  db: SqlDriver,
  portfolioId: string,
  rows: readonly PlannedRow[],
  engine: EngineOptions,
): Promise<BatchResult> {
  const assets = new Map<string, StoredAsset>();
  for (const r of rows) if (r.asset) assets.set(r.asset.id, r.asset);
  const known = await getAssets(db, [...assets.keys()]);
  for (const [id, asset] of assets) if (!known.has(id)) await ensureAsset(db, asset);
  return restoreTransactions(
    db,
    portfolioId,
    rows.map((r) => r.txn),
    { engine },
  );
}
