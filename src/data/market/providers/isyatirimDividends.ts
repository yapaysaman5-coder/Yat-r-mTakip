import { parseJson } from '../http';
import { trDay } from '../time';
import { MarketError, type Http } from '../types';

/**
 * İş Yatırım's company table "Sermaye Artırımları / Temettü" (no key; docs/03 §7.5): every
 * capital action of a BIST company, or of all companies in a year. Only cash dividends are read
 * from it; bonus issues and splits are spotted from the adjusted prices (isyatirim.ts).
 *
 * A cash dividend row gives the ex-date (hak kullanım) and the rate on the 1 TL nominal share,
 * gross and net of the company's withholding: 778.49 % is 7.7849 TL a share. The year list
 * also holds the dates already set for the coming days, which makes it the calendar. A
 * dividend proposed to a general assembly but not yet set is not in it (KAP has those).
 */
const URL =
  'https://www.isyatirim.com.tr/_layouts/15/IsYatirim.Website/StockInfo/CompanyInfoAjax.aspx/GetSermayeArttirimlari';

interface Row {
  HISSE_KODU?: string;
  HisseTanim?: string;
  SHT_KODU?: string;
  SHHE_TARIH?: number;
  SHHE_NAKIT_TM_ORAN?: number | null;
  SHHE_NAKIT_TM_ORAN_NET?: number | null;
  PRICE_TL?: number | null;
}

export interface BistDividend {
  code: string;
  name: string;
  /** Ex-date, yyyy-mm-dd (Istanbul). */
  date: string;
  /** Per share, TL. */
  gross: string;
  net: string;
  /** The share's last price when the list was read (for a rough yield). */
  price: number | null;
}

/** Percent of the 1 TL nominal → TL a share, without float noise. */
const perShare = (pct: number) => String(Math.round(pct * 1e4) / 1e6);

export function parseBistDividends(text: string): BistDividend[] {
  const outer = parseJson<{ d?: string }>(text, 'İş Yatırım');
  if (typeof outer.d !== 'string') throw new MarketError('format', 'İş Yatırım: temettü yok');
  const rows = parseJson<Row[]>(outer.d, 'İş Yatırım');
  if (!Array.isArray(rows)) throw new MarketError('format', 'İş Yatırım: temettü yok');
  const out: BistDividend[] = [];
  for (const r of rows) {
    const gross = Number(r.SHHE_NAKIT_TM_ORAN);
    if (!r.HISSE_KODU || typeof r.SHHE_TARIH !== 'number' || !(gross > 0)) continue;
    const netPct = Number(r.SHHE_NAKIT_TM_ORAN_NET);
    out.push({
      code: r.HISSE_KODU.trim().toUpperCase(),
      name: (r.HisseTanim ?? r.HISSE_KODU).trim(),
      // Midnight Istanbul or UTC, by the year the row was written: both fall on the same day.
      date: trDay(r.SHHE_TARIH),
      gross: perShare(gross),
      net: perShare(netPct >= 0 && netPct <= gross ? netPct : gross),
      price: typeof r.PRICE_TL === 'number' && r.PRICE_TL > 0 ? r.PRICE_TL : null,
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** One company's cash dividends, all years. */
export async function fetchStockDividends(code: string, http: Http): Promise<BistDividend[]> {
  const text = await http(URL, {
    json: {
      hisseKodu: code,
      hisseTanimKodu: '',
      yil: 0,
      zaman: 'HEPSI',
      endeksKodu: '09',
      sektorKodu: '',
    },
    timeoutMs: 30_000,
  });
  return parseBistDividends(text);
}

/** Every company's cash dividends with an ex-date in the year (the past and the set ones). */
export async function fetchYearDividends(year: number, http: Http): Promise<BistDividend[]> {
  const text = await http(URL, {
    json: {
      hisseKodu: '',
      hisseTanimKodu: '',
      yil: year,
      zaman: 'HEPSI',
      endeksKodu: '09',
      sektorKodu: '',
    },
    timeoutMs: 45_000,
  });
  return parseBistDividends(text);
}
