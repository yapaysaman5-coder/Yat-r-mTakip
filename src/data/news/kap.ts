import { parseJson } from '../market/http';
import type { Http } from '../market/types';
import type { RawNews } from './types';

/**
 * KAP (Kamuyu Aydınlatma Platformu): the official disclosures of listed companies and funds.
 * The site's own list query gives a day's disclosures with the stock or fund codes they are
 * about, so a disclosure is matched to a holding by its code, exactly. One request a day
 * covers every company (about 450 rows, 240 kB), another every fund.
 */
const BASE = 'https://www.kap.org.tr/tr';

interface KapRow {
  publishDate?: string;
  kapTitle?: string;
  summary?: string | null;
  subject?: string | null;
  stockCodes?: string | null;
  fundCode?: string | null;
  disclosureIndex?: number;
  disclosureCategory?: string | null;
}

/**
 * Filings that come every day or week and say little about the company itself. They are kept
 * but hidden unless the person asks for them (Ayarlar › Haberler).
 */
const ROUTINE = [
  'pay dışında sermaye piyasası aracı',
  'haftalık rapor',
  'likidite sağlayıcılık',
  'varant',
  'ihraç tavanı',
  'şirket genel bilgi formu',
  'sürdürülebilirlik',
  'kurumsal yönetim',
  'portföy dağılım raporu',
  'repo',
  'vaad sözleşmesi',
  'sürekli bilgilendirme formu',
  'aylık bülten',
  'fon fiyat',
  'performans sunum',
];

const lower = (s: string) => s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();

export function isRoutine(subject: string): boolean {
  const s = lower(subject);
  return ROUTINE.some((r) => s.includes(r));
}

/** "21.12.2026 22:20:10" in Istanbul (UTC+3 all year) as epoch ms. */
export function parseKapDate(text: string | undefined): number {
  const m = /^(\d{2})\.(\d{2})\.(\d{4})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/.exec((text ?? '').trim());
  if (!m) return NaN;
  return (
    Date.UTC(
      Number(m[3]),
      Number(m[2]) - 1,
      Number(m[1]),
      Number(m[4]),
      Number(m[5]),
      Number(m[6] ?? 0),
    ) -
    3 * 3_600_000
  );
}

/** A subject like "01285 - Borsa Dışı Vaad Sözleşmesi" without its code. */
const cleanSubject = (s: string) => s.replace(/^\s*\d+\s*-\s*/, '').trim();

export function parseKap(text: string, kind: 'company' | 'fund'): RawNews[] {
  const rows = parseJson<KapRow[]>(text, 'KAP');
  if (!Array.isArray(rows)) return [];
  const out: RawNews[] = [];
  for (const r of rows) {
    const publishedAt = parseKapDate(r.publishDate);
    if (!Number.isFinite(publishedAt) || !r.disclosureIndex) continue;
    const codes =
      kind === 'fund'
        ? r.fundCode
          ? [r.fundCode.trim()]
          : []
        : (r.stockCodes ?? '')
            .split(',')
            .map((c) => c.trim())
            .filter(Boolean);
    if (codes.length === 0) continue; // a member with nothing listed (a broker, an issuer of bonds)
    const subject = cleanSubject(r.subject ?? '');
    const summary = (r.summary ?? '').trim();
    const company = (r.kapTitle ?? '').trim();
    // The summary is the headline; the subject (the kind of filing) goes under it when it says
    // something more. The holding's badge says whose it is.
    const title = summary || subject;
    if (!title) continue;
    out.push({
      source: kind === 'fund' ? 'kapfund' : 'kap',
      title,
      link: `${BASE}/Bildirim/${r.disclosureIndex}`,
      publishedAt,
      summary: company,
      assetIds: codes.map((c) => `${kind === 'fund' ? 'FUND' : 'BIST'}:${c}`),
      disclosure: true,
      routine: isRoutine(subject || summary),
      label: subject && lower(subject) !== lower(title) ? subject : undefined,
    });
  }
  return out;
}

/** Company or fund disclosures over a range of Istanbul days (yyyy-mm-dd, inclusive). */
export async function fetchKap(
  http: Http,
  kind: 'company' | 'fund',
  fromDay: string,
  toDay: string,
): Promise<RawNews[]> {
  const body =
    kind === 'fund'
      ? {
          fromDate: fromDay,
          toDate: toDay,
          disclosureTypes: null,
          fundTypes: [],
          mkkMemberOid: null,
        }
      : {
          fromDate: fromDay,
          toDate: toDay,
          disclosureTypes: null,
          memberTypes: ['IGS'],
          mkkMemberOid: null,
        };
  const path = kind === 'fund' ? 'funds' : 'members';
  return parseKap(
    await http(`${BASE}/api/disclosure/${path}/byCriteria`, { json: body, timeoutMs: 25_000 }),
    kind,
  );
}
