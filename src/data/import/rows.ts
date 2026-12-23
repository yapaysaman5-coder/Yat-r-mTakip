import { dec, toStr, type TxnType } from '@/domain';
import { parseDecimalInput } from '@/utils/format';

import type { HoldingMarket } from '../view/assetKind';
import type { Cell, Table } from './table';

/**
 * A table's rows as records (docs/01 §6.26). Columns are found by their header names, so
 * their order is free; the app's own CSV export reads back too.
 */
export type Field =
  | 'date'
  | 'time'
  | 'type'
  | 'symbol'
  | 'market'
  | 'quantity'
  | 'price'
  | 'currency'
  | 'fx'
  | 'fee'
  | 'feeTry'
  | 'amount'
  | 'cashTry'
  | 'tax'
  | 'taxTry'
  | 'ratio'
  | 'auto'
  | 'note';

export interface ImportRow {
  /** Row number as the spreadsheet shows it (1 = first row). */
  line: number;
  type: TxnType;
  day: string;
  time?: string;
  symbol?: string;
  market?: HoldingMarket;
  currency?: 'TRY' | 'USD' | 'EUR';
  quantity?: string;
  price?: string;
  fx?: string;
  /** Commission in the row's currency, or in lira. */
  fee?: string;
  feeTry?: string;
  amount?: string;
  /** Cash effect in lira (the app's own export). */
  cashTry?: string;
  tax?: string;
  taxTry?: string;
  ratio?: string;
  /** A record the app made by itself (its export marks them): not imported. */
  auto?: boolean;
  note?: string;
}

export interface RowError {
  line: number;
  message: string;
}

export interface ParsedImport {
  rows: ImportRow[];
  errors: RowError[];
  /** Rows of the template's examples, left out. */
  examples: number;
}

export type ParseResult = ({ ok: true } & ParsedImport) | { ok: false; error: 'NO_HEADER' };

/** Lower case, Turkish letters folded, punctuation as single spaces. */
export const fold = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/ı/g, 'i')
    .replace(/[çğöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ö: 'o', ş: 's', ü: 'u' })[c] ?? c)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const HEADERS: Record<Field, string[]> = {
  date: ['tarih', 'islem tarihi', 'date'],
  time: ['saat', 'time'],
  type: ['islem', 'islem turu', 'islem tipi', 'tur', 'tip', 'type'],
  symbol: ['varlik', 'sembol', 'hisse', 'kod', 'fon kodu', 'symbol', 'ticker'],
  market: ['piyasa', 'borsa', 'market'],
  quantity: ['adet', 'miktar', 'lot', 'quantity'],
  price: ['fiyat', 'birim fiyat', 'price'],
  currency: ['para birimi', 'doviz cinsi', 'currency'],
  fx: ['kur tl', 'kur', 'fx'],
  fee: ['komisyon', 'fee'],
  feeTry: ['komisyon tl'],
  amount: ['tutar', 'brut tutar', 'amount'],
  cashTry: ['nakde etkisi tl'],
  tax: ['stopaj', 'vergi', 'tax'],
  taxTry: ['stopaj tl'],
  ratio: ['oran', 'bolunme orani', 'ratio'],
  auto: ['otomatik'],
  note: ['not', 'aciklama', 'note'],
};

const FIELD_OF = new Map<string, Field>(
  (Object.entries(HEADERS) as [Field, string[]][]).flatMap(([f, names]) =>
    names.map((n) => [n, f] as [string, Field]),
  ),
);

const TYPES: Record<TxnType, string[]> = {
  BUY: ['al', 'alis', 'alim', 'buy'],
  SELL: ['sat', 'satis', 'satim', 'sell'],
  DEPOSIT: ['para yatirma', 'yatirma', 'yatir', 'para girisi', 'para yatir', 'deposit'],
  WITHDRAW: ['para cekme', 'cekme', 'cek', 'para cikisi', 'para cek', 'withdraw'],
  DIVIDEND: ['temettu', 'kar payi', 'dividend'],
  FEE: ['hesap ucreti', 'ucret', 'masraf', 'gider', 'kesinti', 'fee'],
  SPLIT: ['bolunme', 'bedelsiz', 'bolunme bedelsiz', 'split'],
};

const TYPE_OF = new Map<string, TxnType>(
  (Object.entries(TYPES) as [TxnType, string[]][]).flatMap(([t, names]) =>
    names.map((n) => [n, t] as [string, TxnType]),
  ),
);

const MARKETS: Record<HoldingMarket, string[]> = {
  bist: ['bist', 'borsa istanbul', 'tr hisse'],
  us: ['abd', 'abd hisse', 'us', 'usa'],
  crypto: ['kripto', 'crypto'],
  fund: ['fon', 'tefas'],
  fx: ['doviz', 'fx'],
  gold: ['altin', 'gumus', 'emtia'],
  fixed: ['sabit getiri'],
};

const MARKET_OF = new Map<string, HoldingMarket>(
  (Object.entries(MARKETS) as [HoldingMarket, string[]][]).flatMap(([m, names]) =>
    names.map((n) => [n, m] as [string, HoldingMarket]),
  ),
);

const CURRENCY_OF: Record<string, 'TRY' | 'USD' | 'EUR'> = {
  tl: 'TRY',
  try: 'TRY',
  '₺': 'TRY',
  usd: 'USD',
  dolar: 'USD',
  $: 'USD',
  eur: 'EUR',
  euro: 'EUR',
  '€': 'EUR',
};

const NUMERIC: Field[] = [
  'quantity',
  'price',
  'fx',
  'fee',
  'feeTry',
  'amount',
  'cashTry',
  'tax',
  'taxTry',
  'ratio',
];

interface Header {
  table: Table;
  at: number;
  columns: Map<Field, number>;
}

/** The first row (of the first sheet that has one) naming at least a date and a type column. */
function findHeader(sheets: readonly Table[]): Header | null {
  for (const table of sheets) {
    for (let at = 0; at < Math.min(table.rows.length, 15); at++) {
      const columns = new Map<Field, number>();
      table.rows[at].forEach((cell, i) => {
        const f = FIELD_OF.get(fold(String(cell)));
        if (f && !columns.has(f)) columns.set(f, i);
      });
      if (columns.has('date') && columns.has('type')) return { table, at, columns };
    }
  }
  return null;
}

type DecimalStyle = 'comma' | 'dot';

/**
 * How a text file writes decimals. A "," file cannot use commas; otherwise a comma between
 * digits means Turkish, a lone dot not followed by three digits means English, and figures
 * like "1.234" alone are read as Turkish thousands.
 */
function decimalStyle(h: Header): DecimalStyle {
  if (h.table.delimiter === ',') return 'dot';
  let dot = false;
  const columns = NUMERIC.flatMap((f) => h.columns.get(f) ?? []);
  for (const row of h.table.rows.slice(h.at + 1)) {
    for (const i of columns) {
      const s = row[i];
      if (typeof s !== 'string') continue;
      if (/\d,\d/.test(s)) return 'comma';
      if (/^[^.,]*\.(\d{1,2}|\d{4,})\D*$/.test(s)) dot = true;
    }
  }
  return dot ? 'dot' : 'comma';
}

/** A cell as a plain decimal string; null when it is not a number. */
function number(cell: Cell, style: DecimalStyle): string | null {
  if (typeof cell === 'number') {
    // Excel's floating point noise (0.1 + 0.2) is cut at 15 digits.
    return toStr(dec(cell.toPrecision(15)));
  }
  const s = cell.trim().replace(/\s*(tl|try|usd|eur)$/i, '');
  if (style === 'comma') return parseDecimalInput(s);
  // English: commas group thousands, the dot is the decimal mark.
  const plain = s.replace(/[\s₺$€]/g, '').replace(/,(?=\d{3}(\D|$))/g, '');
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(plain) ? toStr(dec(plain.replace(/\.$/, ''))) : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

function validDay(y: number, m: number, d: number): string | null {
  const t = new Date(Date.UTC(y, m - 1, d));
  const ok = t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  return ok && y >= 1980 ? `${y}-${pad(m)}-${pad(d)}` : null;
}

function timeOfMinutes(total: number): string {
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** A date cell (text or Excel day number), with the time written in it, if any. */
function dateOf(cell: Cell, date1904: boolean): { day: string; time?: string } | null {
  if (typeof cell === 'number') {
    // Excel counts days from 30.12.1899 (or 1.1.1904).
    if (cell < 20_000 || cell > 80_000) return null;
    const minutes = Math.round(cell * 1440) + (date1904 ? 1462 * 1440 : 0);
    const day = new Date(Date.UTC(1899, 11, 30) + minutes * 60_000).toISOString().slice(0, 10);
    const rest = minutes % 1440;
    return { day, ...(rest ? { time: timeOfMinutes(rest) } : {}) };
  }
  const s = cell.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}:\d{2}).*)?$/.exec(s);
  const tr = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?:\s+(\d{1,2}:\d{2}).*)?$/.exec(s);
  const day = iso
    ? validDay(Number(iso[1]), Number(iso[2]), Number(iso[3]))
    : tr
      ? validDay(tr[3].length === 2 ? 2000 + Number(tr[3]) : Number(tr[3]), +tr[2], +tr[1])
      : null;
  if (!day) return null;
  const time = (iso ?? tr)?.[4];
  return { day, ...(time ? { time } : {}) };
}

function timeOf(cell: Cell): string | null {
  if (typeof cell === 'number') {
    // A time cell is a fraction of a day.
    const minutes = Math.round((cell % 1) * 1440) % 1440;
    return timeOfMinutes(minutes);
  }
  const m = /^(\d{1,2})[:.](\d{2})(?::\d{2})?$/.exec(cell.trim());
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${pad(+m[1])}:${m[2]}` : null;
}

const LABEL: Partial<Record<Field, string>> = {
  quantity: 'Adet',
  price: 'Fiyat',
  fx: 'Kur',
  fee: 'Komisyon',
  feeTry: 'Komisyon (TL)',
  amount: 'Tutar',
  cashTry: 'Nakde etkisi',
  tax: 'Stopaj',
  taxTry: 'Stopaj (TL)',
  ratio: 'Oran',
};

export function parseImportTable(sheets: readonly Table[]): ParseResult {
  const h = findHeader(sheets);
  if (!h) return { ok: false, error: 'NO_HEADER' };
  const style = decimalStyle(h);
  const rows: ImportRow[] = [];
  const errors: RowError[] = [];
  let examples = 0;

  h.table.rows.slice(h.at + 1).forEach((cells, i) => {
    const line = h.at + 2 + i;
    if (cells.every((c) => String(c).trim() === '')) return;
    const cell = (f: Field): Cell => {
      const at = h.columns.get(f);
      const v = at === undefined ? '' : (cells[at] ?? '');
      return typeof v === 'string' ? v.trim() : v;
    };
    const textOf = (f: Field) => String(cell(f));
    const fail = (message: string) => errors.push({ line, message });

    if (fold(textOf('note')).startsWith('ornek satir')) {
      examples += 1;
      return;
    }
    const type = TYPE_OF.get(fold(textOf('type')));
    if (!type) return fail(`İşlem türü tanınmadı: “${textOf('type')}”`);
    const date = dateOf(cell('date'), !!h.table.date1904);
    if (!date) return fail(`Tarih okunamadı: “${textOf('date')}” (GG.AA.YYYY yaz)`);
    const row: ImportRow = { line, type, day: date.day };

    if (textOf('time')) {
      const time = timeOf(cell('time'));
      if (!time) return fail(`Saat okunamadı: “${textOf('time')}”`);
      row.time = time;
    } else if (date.time) row.time = date.time;

    for (const f of NUMERIC) {
      if (textOf(f) === '') continue;
      const v = number(cell(f), style);
      if (v === null) return fail(`${LABEL[f]} sayı değil: “${textOf(f)}”`);
      (row as unknown as Record<string, string>)[f] = v;
    }

    if (textOf('market')) {
      const market = MARKET_OF.get(fold(textOf('market')));
      if (!market) return fail(`Piyasa tanınmadı: “${textOf('market')}”`);
      row.market = market;
    }
    if (textOf('currency')) {
      const raw = textOf('currency');
      const currency = CURRENCY_OF[raw.toLocaleLowerCase('tr')] ?? CURRENCY_OF[fold(raw)];
      if (!currency) return fail(`Para birimi tanınmadı: “${raw}” (TL, USD ya da EUR)`);
      row.currency = currency;
    }
    if (textOf('symbol')) row.symbol = textOf('symbol');
    if (fold(textOf('auto')) === 'evet') row.auto = true;
    if (textOf('note')) row.note = textOf('note').slice(0, 500);
    rows.push(row);
  });

  return { ok: true, rows, errors, examples };
}
