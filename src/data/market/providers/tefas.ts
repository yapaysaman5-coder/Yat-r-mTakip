import { addDays, daysBetween } from '@/domain';

import { trDay } from '../time';
import {
  MarketError,
  type DailyClose,
  type Http,
  type MarketSource,
  type SourceQuote,
} from '../types';

/**
 * TEFAS (Türkiye Elektronik Fon Alım Satım Platformu): the official prices of investment funds
 * (YAT) and pension funds (EMK, BES). The site's own JSON API, read with plain requests:
 * - fund list with category, risk value and period returns,
 * - one fund's daily prices for 1, 3, 6, 12, 36 or 60 months back (other spans are refused).
 * A fund has one price a day, set after the market closes.
 */
export const TEFAS_API = 'https://www.tefas.gov.tr/api/funds';
export const TEFAS_HOST = 'www.tefas.gov.tr';

export type FundType = 'YAT' | 'EMK';

export interface FundInfo {
  code: string;
  name: string;
  type: FundType;
  category: string;
  /** Risk value 1–7 (null when the fund has none, e.g. some hedge funds). */
  risk: number | null;
  /** Period returns as ratios (0,12 = %12); null where the fund is younger than the period. */
  returns: Record<'m1' | 'm3' | 'm6' | 'y1' | 'ytd' | 'y3' | 'y5', number | null>;
  /** Traded on TEFAS (bought and sold through any bank). */
  onTefas: boolean;
}

interface ListRow {
  fonKodu: string;
  fonUnvan: string;
  fonTurAciklama: string | null;
  riskDegeri: string | null;
  tefasDurum: boolean | null;
  getiri1a: number | null;
  getiri3a: number | null;
  getiri6a: number | null;
  getiri1y: number | null;
  getiriyb: number | null;
  getiri3y: number | null;
  getiri5y: number | null;
}

interface PriceRow {
  fonKodu: string;
  fonUnvan: string;
  tarih: string;
  fiyat: number;
  kategoriDerece?: number | null;
  kategoriFonSay?: number | null;
}

interface Envelope<T> {
  errorCode: string | null;
  errorMessage: string | null;
  resultList: T[] | null;
}

function envelope<T>(text: string, what: string): T[] {
  let body: Envelope<T>;
  try {
    body = JSON.parse(text) as Envelope<T>;
  } catch {
    throw new MarketError('format', `TEFAS ${what}: beklenmeyen yanıt`);
  }
  if (!body || typeof body !== 'object')
    throw new MarketError('format', `TEFAS ${what}: boş yanıt`);
  if (body.resultList === null || body.resultList === undefined) {
    throw new MarketError('format', `TEFAS ${what}: ${body.errorMessage ?? 'yanıt yok'}`);
  }
  return body.resultList;
}

const pct = (v: number | null | undefined) =>
  typeof v === 'number' && Number.isFinite(v) ? v / 100 : null;

/** Fund names arrive in capitals; a readable form for lists ("AGESA … Altın Emeklilik …"). */
export function fundTitle(name: string): string {
  return name
    .toLocaleLowerCase('tr')
    .split(/\s+/)
    .map((w) =>
      /^(a\.ş\.|a\.ş|ab|abd|bes|oks|tl|usd|eur|bıst|bist|kks|ii|iii|iv)$/i.test(w)
        ? w.toLocaleUpperCase('tr')
        : w.charAt(0).toLocaleUpperCase('tr') + w.slice(1),
    )
    .join(' ');
}

export function parseFundList(text: string, type: FundType): FundInfo[] {
  return envelope<ListRow>(text, 'fon listesi')
    .filter((r) => r && typeof r.fonKodu === 'string' && r.fonKodu.trim())
    .map((r) => {
      const risk = Number(r.riskDegeri);
      return {
        code: r.fonKodu.trim().toUpperCase(),
        name: fundTitle(r.fonUnvan ?? r.fonKodu),
        type,
        category: (r.fonTurAciklama ?? '').trim(),
        risk: Number.isInteger(risk) && risk >= 1 && risk <= 7 ? risk : null,
        onTefas: r.tefasDurum !== false,
        returns: {
          m1: pct(r.getiri1a),
          m3: pct(r.getiri3a),
          m6: pct(r.getiri6a),
          y1: pct(r.getiri1y),
          ytd: pct(r.getiriyb),
          y3: pct(r.getiri3y),
          y5: pct(r.getiri5y),
        },
      };
    });
}

export interface FundPrices {
  code: string;
  name: string;
  closes: DailyClose[];
  /** Rank in its category by return, and the category size (latest day). */
  rank: { place: number; of: number } | null;
}

export function parseFundPrices(text: string, code: string): FundPrices {
  const rows = envelope<PriceRow>(text, 'fon fiyatı');
  if (rows.length === 0) throw new MarketError('not_found', `TEFAS: ${code} bulunamadı`);
  const byDay = new Map<string, number>();
  for (const r of rows) {
    const day = typeof r.tarih === 'string' ? r.tarih.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !(r.fiyat > 0)) continue;
    byDay.set(day, r.fiyat);
  }
  const closes = [...byDay]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, close]) => ({
      date,
      close,
    }));
  if (closes.length === 0) throw new MarketError('format', `TEFAS: ${code} fiyatı yok`);
  const last = rows[rows.length - 1];
  return {
    code,
    name: fundTitle(last.fonUnvan ?? code),
    closes,
    rank:
      last.kategoriDerece && last.kategoriFonSay
        ? { place: last.kategoriDerece, of: last.kategoriFonSay }
        : null,
  };
}

/** The look-back TEFAS accepts, in months: the smallest that reaches `from`. */
export const TEFAS_PERIODS = [1, 3, 6, 12, 36, 60] as const;
export function periodFor(from: string, today: string): (typeof TEFAS_PERIODS)[number] {
  const days = daysBetween(from, today).length;
  // A month back is at least 28 days, three at least 89, a year 365: 30 a month, less 2.
  return TEFAS_PERIODS.find((p) => p * 30 - 2 >= days) ?? 60;
}

const LIST_BODY = (type: FundType) => ({
  dil: 'TR',
  fonTipi: type,
  kurucuKodu: null,
  sfonTurKod: null,
  fonTurAciklama: null,
  islem: 1,
  fonTurKod: null,
  fonGrubu: null,
  donemGetiri1a: '1',
  donemGetiri3a: '1',
  donemGetiri6a: '1',
  donemGetiri1y: '1',
  donemGetiriyb: '1',
  donemGetiri3y: '1',
  donemGetiri5y: '1',
  basTarih: null,
  bitTarih: null,
  calismaTipi: 2,
  getiriOrani: '1',
});

/** Every fund of a type (≈1.100 investment funds, ≈300 pension funds). */
export async function tefasFunds(http: Http, type: FundType): Promise<FundInfo[]> {
  const text = await http(`${TEFAS_API}/fonGetiriBazliBilgiGetir`, {
    json: LIST_BODY(type),
    timeoutMs: 25_000,
  });
  return parseFundList(text, type);
}

export async function tefasPrices(
  http: Http,
  code: string,
  months: (typeof TEFAS_PERIODS)[number],
): Promise<FundPrices> {
  const text = await http(`${TEFAS_API}/fonFiyatBilgiGetir`, {
    json: { fonKodu: code, dil: 'TR', periyod: months },
  });
  return parseFundPrices(text, code);
}

export const tefas: MarketSource = {
  id: 'tefas',

  async quotes(refs, http) {
    const out = new Map<string, SourceQuote>();
    for (const ref of refs) {
      try {
        const { closes } = await tefasPrices(http, ref, 1);
        const last = closes[closes.length - 1];
        const prev = closes[closes.length - 2];
        out.set(ref, {
          price: last.close,
          prevClose: prev?.close ?? null,
          // The day's price is set at the close; time it at 18:00 Istanbul.
          time: Date.parse(`${last.date}T15:00:00Z`),
          delayMinutes: 0,
          endOfDay: true,
        });
      } catch (e) {
        if (refs.length === 1) throw e;
      }
    }
    return out;
  },

  earliest: (today) => tefasEarliest(today),

  async history(ref, from, to, http) {
    const today = trDay(new Date());
    const months = periodFor(from, today);
    const { closes } = await tefasPrices(http, ref, months);
    return {
      closes: closes.filter((c) => c.date >= from && c.date <= to),
      splits: [],
      dividends: [],
    };
  },
};

/** The first price day TEFAS can still give (5 years back). */
export const tefasEarliest = (today: string) => addDays(today, -60 * 30 + 1);
