import type { StateStorage } from 'zustand/middleware';

import { parseJson } from './http';
import type { Http, SourceId } from './types';

/**
 * Exchanges that list a coin Binance does not (docs/03-TEKNIK-MIMARI.md §6.9).
 *
 * CoinGecko knows which exchanges trade each coin (`/coins/{id}/tickers`). For a coin priced
 * from CoinGecko alone, the app asks it once a week which of KuCoin, Gate and MEXC trade it
 * against USDT, keeps the pairs that are live (not marked stale or anomalous, traded in the
 * last hours) and orders them by the day's volume: the busiest exchange prices the coin, the
 * others and CoinGecko stand behind it. A pair nobody trades (a frozen price) is left out,
 * because the exchange's own candles would draw a flat line.
 */
export type ExchangeId = Extract<SourceId, 'kucoin' | 'gate' | 'mexc'>;

export interface Venue {
  source: ExchangeId;
  /** The pair as that exchange writes it: LOFI-USDT, LOFI_USDT, LOFIUSDT. */
  ref: string;
  /** The day's volume in USD (CoinGecko's figure), for ordering. */
  volumeUsd: number;
}

interface Entry {
  at: number;
  venues: Venue[];
}

/** CoinGecko's names for the exchanges. */
const EXCHANGE: Record<string, ExchangeId> = { kucoin: 'kucoin', gate: 'gate', mxc: 'mexc' };
const QUOTE = 'USDT';
export const VENUES_KEY = 'market.cryptoVenues.v1';
/** How long a lookup holds (a coin rarely moves between exchanges). */
export const VENUES_TTL_MS = 7 * 86_400_000;
/** A lookup that failed is tried again after this long. */
const RETRY_MS = 6 * 3_600_000;
/** A pair whose last trade is older than this is not live. */
const STALE_MS = 12 * 3_600_000;
/** Below this the day's volume is too thin to trust a candle. */
const MIN_VOLUME_USD = 100;

function pairRef(source: ExchangeId, base: string): string {
  switch (source) {
    case 'kucoin':
      return `${base}-${QUOTE}`;
    case 'gate':
      return `${base}_${QUOTE}`;
    case 'mexc':
      return `${base}${QUOTE}`;
  }
}

interface Ticker {
  base?: string;
  target?: string;
  market?: { identifier?: string };
  is_stale?: boolean;
  is_anomaly?: boolean;
  last_traded_at?: string;
  timestamp?: string;
  converted_volume?: { usd?: number };
}

/** The live USDT pairs in a `/coins/{id}/tickers` answer, busiest first. */
export function parseTickers(text: string, now = Date.now()): Venue[] {
  const data = parseJson<{ tickers?: Ticker[] }>(text, 'CoinGecko');
  const best = new Map<ExchangeId, Venue>();
  for (const t of Array.isArray(data.tickers) ? data.tickers : []) {
    const source = EXCHANGE[t.market?.identifier ?? ''];
    if (!source || t.target !== QUOTE || !t.base || t.is_stale || t.is_anomaly) continue;
    // The base must be a plain ticker symbol (CoinGecko writes some as contract addresses).
    if (!/^[A-Z0-9]{1,20}$/.test(t.base)) continue;
    const traded = Date.parse(t.last_traded_at ?? t.timestamp ?? '');
    if (!(traded > now - STALE_MS)) continue;
    const volumeUsd = Number(t.converted_volume?.usd ?? 0);
    if (!(volumeUsd >= MIN_VOLUME_USD)) continue;
    const prev = best.get(source);
    if (!prev || volumeUsd > prev.volumeUsd) {
      best.set(source, { source, ref: pairRef(source, t.base), volumeUsd });
    }
  }
  return [...best.values()].sort((a, b) => b.volumeUsd - a.volumeUsd);
}

const memory = new Map<string, Entry>();
let loaded = false;

function load(storage: StateStorage | null) {
  if (loaded || !storage) return;
  loaded = true;
  try {
    const text = storage.getItem(VENUES_KEY);
    if (typeof text !== 'string') return;
    const data = JSON.parse(text) as Record<string, Entry>;
    for (const [id, e] of Object.entries(data)) {
      if (e && typeof e.at === 'number' && Array.isArray(e.venues)) memory.set(id, e);
    }
  } catch {
    // A damaged copy is looked up again.
  }
}

function save(storage: StateStorage) {
  try {
    storage.setItem(VENUES_KEY, JSON.stringify(Object.fromEntries(memory)));
  } catch {
    // The memory copy still serves this session.
  }
}

/** Reads the saved lookups (on open). */
export function hydrateVenues(storage: StateStorage) {
  load(storage);
}

/** The exchanges that trade a CoinGecko coin, busiest first (none until looked up). */
export function venuesFor(coingeckoId: string): readonly Venue[] {
  return memory.get(coingeckoId)?.venues ?? [];
}

/** Test helper. */
export function clearVenues() {
  memory.clear();
  loaded = false;
}

/** Test helper: sets a coin's exchanges directly. */
export function setVenues(coingeckoId: string, venues: Venue[], at = Date.now()) {
  memory.set(coingeckoId, { at, venues });
}

/**
 * Looks up the coins whose lookup is missing or older than a week, one request each and one
 * after another (CoinGecko allows only a few a minute). Returns the coins whose first
 * exchange changed: their history is downloaded again from it.
 */
export async function discoverVenues(
  coingeckoIds: Iterable<string>,
  http: Http,
  storage: StateStorage | null,
  now = Date.now(),
): Promise<string[]> {
  load(storage);
  const changed: string[] = [];
  let wrote = false;
  for (const id of new Set(coingeckoIds)) {
    const e = memory.get(id);
    if (e && now - e.at < VENUES_TTL_MS) continue;
    const before = e?.venues[0];
    try {
      const venues = parseTickers(
        await http(
          `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}/tickers?exchange_ids=kucoin,gate,mxc&depth=false&order=volume_desc`,
          { timeoutMs: 10_000 },
        ),
        now,
      );
      memory.set(id, { at: now, venues });
      wrote = true;
      const after = venues[0];
      if (after && (before?.source !== after.source || before.ref !== after.ref)) changed.push(id);
    } catch {
      // Tried again later; whatever was known still holds.
      memory.set(id, { at: now - VENUES_TTL_MS + RETRY_MS, venues: e?.venues ?? [] });
      wrote = true;
    }
  }
  if (wrote && storage) save(storage);
  return changed;
}
