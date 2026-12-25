import type { StateStorage } from 'zustand/middleware';

import { addDays, type Transaction } from '@/domain';

import type { SqlExecutor } from '../db/driver';
import { parsePpiPage, PPI_PAGE } from '../market/providers/tcmbCpi';
import { MarketError, type Http } from '../market/types';
import { listAssets } from '../repo/assets';
import { listPortfolios } from '../repo/portfolios';
import { listTransactions } from '../repo/transactions';
import type { StoredAsset } from '../types';

/**
 * What the yearly tax report needs from outside the records (docs/02-HESAPLAMA-MOTORU.md §22):
 * the Central Bank's buying rate of each transaction day and newer producer price months.
 * The rate stored with a record came from a market source, so it is not used for tax.
 */

export interface OfficialRate {
  /** The day the Central Bank published these rates. */
  date: string;
  USD: number;
  EUR: number;
}

export function tcmbArchiveUrl(day: string): string {
  const [y, m, d] = day.split('-');
  return `https://www.tcmb.gov.tr/kurlar/${y}${m}/${d}${m}${y}.xml`;
}

function buyingRate(xml: string, code: string): number {
  const block = new RegExp(`<Currency[^>]*Kod="${code}"[\\s\\S]*?</Currency>`).exec(xml)?.[0];
  const rate = Number(/<ForexBuying>([\d.]+)<\/ForexBuying>/.exec(block ?? '')?.[1]);
  if (!(rate > 0)) throw new MarketError('format', `TCMB: ${code} döviz alış yok`);
  return rate;
}

/** A holiday without a file takes the last published day before it. */
const MAX_DAYS_BACK = 10;

export async function officialRate(day: string, http: Http): Promise<OfficialRate> {
  for (let back = 0; ; back++) {
    const at = addDays(day, -back);
    try {
      const xml = await http(tcmbArchiveUrl(at));
      return { date: at, USD: buyingRate(xml, 'USD'), EUR: buyingRate(xml, 'EUR') };
    } catch (e) {
      const missing = e instanceof MarketError && e.kind === 'not_found';
      if (!missing || back >= MAX_DAYS_BACK) throw e;
    }
  }
}

const CACHE_KEY = 'tax.tcmbRates.v1';
/** The Central Bank is asked one day at a time, this far apart. */
const REQUEST_GAP_MS = 1000;

export interface LoadRatesOptions {
  http: Http;
  storage: StateStorage;
  /** yyyy-mm-dd (Istanbul): rates of earlier days never change and are kept. */
  today: string;
  wait?: (ms: number) => Promise<void>;
  onProgress?: (done: number, total: number) => void;
}

export interface LoadedRates {
  rates: Map<string, OfficialRate>;
  /** Days still without a rate (no connection, or the source answered oddly). */
  failed: string[];
}

export async function loadOfficialRates(
  days: readonly string[],
  { http, storage, today, wait = pause, onProgress }: LoadRatesOptions,
): Promise<LoadedRates> {
  const stored = await storage.getItem(CACHE_KEY);
  const cache: Record<string, OfficialRate> = stored ? JSON.parse(stored) : {};
  let asked = false;
  const spaced: Http = async (url, init) => {
    if (asked) await wait(REQUEST_GAP_MS);
    asked = true;
    return http(url, init);
  };

  const rates = new Map<string, OfficialRate>();
  const failed: string[] = [];
  let offline = false;
  for (const [i, day] of days.entries()) {
    const known = cache[day];
    if (known) {
      rates.set(day, known);
    } else if (offline) {
      failed.push(day);
    } else {
      try {
        const rate = await officialRate(day, spaced);
        rates.set(day, rate);
        if (day < today) {
          cache[day] = rate;
          await storage.setItem(CACHE_KEY, JSON.stringify(cache));
        }
      } catch (e) {
        failed.push(day);
        offline = e instanceof MarketError && (e.kind === 'network' || e.kind === 'timeout');
      }
    }
    onProgress?.(i + 1, days.length);
  }
  return { rates, failed };
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Monthly Yİ-ÜFE changes in percent by yyyy-mm, as the Central Bank lists them. */
export async function loadNewerPpi(http: Http): Promise<Record<string, number>> {
  const months = parsePpiPage(await http(PPI_PAGE, { timeoutMs: 20_000 }));
  return Object.fromEntries(months.map((m) => [m.month, Math.round(m.monthly * 10_000) / 100]));
}

export interface TaxRecords {
  /** One list per own portfolio (the demo and pension portfolios are left out). */
  portfolios: Transaction[][];
  assets: Map<string, StoredAsset>;
}

export async function loadTaxRecords(db: SqlExecutor): Promise<TaxRecords> {
  const own = (await listPortfolios(db)).filter((p) => p.kind === 'user' && !p.bes);
  const portfolios: Transaction[][] = [];
  for (const p of own) portfolios.push(await listTransactions(db, p.id));
  const assets = new Map((await listAssets(db)).map((a) => [a.id, a]));
  return { portfolios, assets };
}
