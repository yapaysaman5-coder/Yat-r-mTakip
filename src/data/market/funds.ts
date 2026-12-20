import type { StateStorage } from 'zustand/middleware';

import { tefasFunds, type FundInfo, type FundType } from './providers/tefas';
import type { Http } from './types';

/**
 * The fund catalog (TEFAS): every investment fund and pension fund with its category, risk
 * value and returns. Downloaded once a day and kept on the phone, so search works offline.
 */
export interface FundCatalog {
  /** When it was downloaded (epoch ms). */
  at: number;
  funds: FundInfo[];
}

export const FUND_CATALOG_KEY = 'fund-catalog-v1';
const FRESH_MS = 24 * 3_600_000;

let memory: FundCatalog | null = null;

function readStored(storage: StateStorage): FundCatalog | null {
  try {
    const text = storage.getItem(FUND_CATALOG_KEY);
    if (typeof text !== 'string' || !text) return null;
    const c = JSON.parse(text) as FundCatalog;
    return Array.isArray(c?.funds) && typeof c.at === 'number' ? c : null;
  } catch {
    return null;
  }
}

/** The catalog: from memory or the phone when fresh, else downloaded (old copy if offline). */
export async function fundCatalog({
  http,
  storage,
  now = Date.now(),
  force = false,
}: {
  http: Http;
  storage: StateStorage;
  now?: number;
  force?: boolean;
}): Promise<FundCatalog> {
  memory ??= readStored(storage);
  if (!force && memory && now - memory.at < FRESH_MS) return memory;
  try {
    const [yat, emk] = await Promise.all([tefasFunds(http, 'YAT'), tefasFunds(http, 'EMK')]);
    const fresh: FundCatalog = { at: now, funds: [...yat, ...emk] };
    memory = fresh;
    try {
      storage.setItem(FUND_CATALOG_KEY, JSON.stringify(fresh));
    } catch {
      // Too big for this storage: the memory copy still serves this session.
    }
    return fresh;
  } catch (e) {
    if (memory) return memory;
    throw e;
  }
}

/** Test helper. */
export function clearFundCatalog() {
  memory = null;
}

/** Funds known from the catalog in memory (for names, categories and risk on screens). */
export function fundInfo(code: string): FundInfo | undefined {
  return memory?.funds.find((f) => f.code === code);
}

const norm = (s: string) =>
  s
    .toLocaleLowerCase('tr')
    .replace(/[ıi̇]/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

/**
 * Search by code or name: an exact code first, then codes that start with the text, then
 * names where every typed word starts a word of the name, then names that contain it.
 */
export function searchFunds(
  funds: readonly FundInfo[],
  query: string,
  { type, limit = 30 }: { type?: FundType; limit?: number } = {},
): FundInfo[] {
  const q = norm(query.trim());
  const pool = type ? funds.filter((f) => f.type === type) : funds;
  if (!q) return pool.slice(0, limit);
  const words = q.split(/\s+/).filter(Boolean);
  const scored: { f: FundInfo; s: number }[] = [];
  for (const f of pool) {
    const code = f.code.toLocaleLowerCase('tr');
    const name = norm(f.name);
    const nameWords = name.split(/[\s.,()/-]+/);
    let s = 0;
    if (code === q) s = 100;
    else if (code.startsWith(q)) s = 80;
    else if (words.every((w) => nameWords.some((n) => n.startsWith(w)))) s = 60;
    else if (name.includes(q) || norm(f.category).includes(q)) s = 40;
    if (s) scored.push({ f, s });
  }
  return scored
    .sort((a, b) => b.s - a.s || a.f.code.localeCompare(b.f.code))
    .slice(0, limit)
    .map((x) => x.f);
}

/** Fictional funds for the web preview (browsers block TEFAS with CORS). */
export const MOCK_FUNDS: FundInfo[] = (
  [
    ['OEH', 'Örnek Emeklilik Hisse Senedi Fonu', 'EMK', 'Hisse Senedi Fonu', 6, 0.42],
    ['OEA', 'Örnek Emeklilik Altın Fonu', 'EMK', 'Altın Fonu', 6, 0.31],
    ['OEB', 'Örnek Emeklilik Borçlanma Araçları Fonu', 'EMK', 'Borçlanma Araçları Fonu', 3, 0.33],
    ['OEP', 'Örnek Emeklilik Para Piyasası Fonu', 'EMK', 'Para Piyasası Fonu', 1, 0.41],
    ['OEK', 'Örnek Emeklilik Katılım Fonu', 'EMK', 'Katılım Fonu', 4, 0.27],
    ['OED', 'Örnek Emeklilik Dengeli Değişken Fon', 'EMK', 'Değişken Fon', 5, 0.36],
    ['OEO', 'Örnek OKS Dengeli Değişken Fon', 'EMK', 'OKS Standart Fon', 4, 0.34],
    ['OYH', 'Örnek Portföy Hisse Senedi Fonu', 'YAT', 'Hisse Senedi Şemsiye Fonu', 6, 0.38],
    ['OYP', 'Örnek Portföy Para Piyasası Fonu', 'YAT', 'Para Piyasası Şemsiye Fonu', 1, 0.45],
    ['OYA', 'Örnek Portföy Altın Fonu', 'YAT', 'Kıymetli Madenler Şemsiye Fonu', 6, 0.3],
    ['OYT', 'Örnek Portföy Teknoloji Değişken Fon', 'YAT', 'Değişken Şemsiye Fonu', 6, 0.52],
  ] as const
).map(([code, name, type, category, risk, y1]) => ({
  code,
  name,
  type,
  category,
  risk,
  onTefas: true,
  returns: { m1: y1 / 12, m3: y1 / 4, m6: y1 / 2, y1, ytd: y1 * 0.95, y3: null, y5: null },
}));
