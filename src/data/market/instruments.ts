import type { Currency, Market } from '@/domain';

import cryptoCatalog from './catalog/crypto.json';
import type { SourceId } from './types';
import { venuesFor } from './venues';

/**
 * What can be priced, and where each price comes from (docs/03-TEKNIK-MIMARI.md §6.2).
 * Sources are listed in order of preference; the router falls back down the list.
 *
 * A source reference can be scaled (ounce → gram) and multiplied by another instrument's
 * price (an index in USD × USD/TRY, a USD price → TRY).
 */
export interface SourceRef {
  source: SourceId;
  ref: string;
  scale?: number;
  times?: string;
}

export interface Instrument {
  /** Same as the asset id stored in the database (e.g. "BIST:THYAO", "FX:USDTRY"). */
  id: string;
  symbol: string;
  name: string;
  market: Market;
  /** Currency the price is in. */
  currency: Currency;
  sources: readonly SourceRef[];
  /**
   * Sources used only to reach further back when the whole history is asked for: their days
   * before the first source's are kept if their prices meet the first source's where they
   * join (a wrongly matched symbol is left out).
   */
  olderSources?: readonly SourceRef[];
  /** Days of recent history fetched again on each refresh (default 5). */
  refreshDays?: number;
}

const GRAM = 1 / 31.1034768; // troy ounce → gram

/** 22 ayar: 916.6 ‰ fine gold, the Darphane coins' fineness (ziynet and Ata alike). */
const FINE_22K = 22 / 24;

/**
 * Darphane gold coins (docs/01 §6.23): key, symbol, name, gross weight in grams. Priced from
 * fine gold by their gold content, without the jeweller's spread or workmanship.
 */
export const GOLD_COINS: readonly [key: string, symbol: string, name: string, grams: number][] = [
  ['CEYREK', 'ÇEYREK', 'Çeyrek Altın', 1.754],
  ['YARIM', 'YARIM', 'Yarım Altın', 3.508],
  ['TAM', 'TAM', 'Tam Altın (Ziynet)', 7.016],
  ['GREMSE', 'GREMSE', 'Gremse Altın', 17.54],
  ['ATA', 'ATA', 'Ata Lira (Cumhuriyet)', 7.216],
];

export const FIXED_INSTRUMENTS: readonly Instrument[] = [
  {
    id: 'FX:USDTRY',
    symbol: 'USD/TRY',
    name: 'Dolar/TL',
    market: 'FX',
    currency: 'TRY',
    sources: [
      { source: 'yahoo', ref: 'USDTRY=X' },
      { source: 'binance', ref: 'USDTTRY' },
      { source: 'isyatirim', ref: '@USDTRY' },
      { source: 'tcmb', ref: 'USD' },
    ],
  },
  {
    id: 'FX:EURTRY',
    symbol: 'EUR/TRY',
    name: 'Euro/TL',
    market: 'FX',
    currency: 'TRY',
    sources: [
      { source: 'yahoo', ref: 'EURTRY=X' },
      { source: 'binance', ref: 'EURUSDT', times: 'FX:USDTRY' },
      { source: 'tcmb', ref: 'EUR' },
    ],
  },
  {
    id: 'INDEX:XU100',
    symbol: 'XU100',
    name: 'BIST 100',
    market: 'INDEX',
    currency: 'TRY',
    sources: [
      { source: 'yahoo', ref: 'XU100.IS' },
      { source: 'isyatirim', ref: '@XU100' },
    ],
  },
  {
    id: 'INDEX:XU030',
    symbol: 'XU030',
    name: 'BIST 30',
    market: 'INDEX',
    currency: 'TRY',
    sources: [{ source: 'yahoo', ref: 'XU030.IS' }],
  },
  {
    id: 'INDEX:SPX',
    symbol: 'SPX',
    name: 'S&P 500',
    market: 'INDEX',
    currency: 'USD',
    sources: [{ source: 'yahoo', ref: '^GSPC' }],
  },
  {
    id: 'INDEX:NDX',
    symbol: 'NDX',
    name: 'Nasdaq 100',
    market: 'INDEX',
    currency: 'USD',
    sources: [{ source: 'yahoo', ref: '^NDX' }],
  },
  {
    id: 'INDEX:RUT',
    symbol: 'RUT',
    name: 'Russell 2000',
    market: 'INDEX',
    currency: 'USD',
    sources: [{ source: 'yahoo', ref: '^RUT' }],
  },
  {
    id: 'COMMODITY:GAU',
    symbol: 'GAU',
    name: 'Gram Altın',
    market: 'COMMODITY',
    currency: 'TRY',
    sources: [
      { source: 'binance', ref: 'PAXGTRY', scale: GRAM },
      { source: 'yahoo', ref: 'GC=F', scale: GRAM, times: 'FX:USDTRY' },
    ],
  },
  ...GOLD_COINS.map(([key, symbol, name, grams]): Instrument => ({
    id: `COMMODITY:${key}`,
    symbol,
    name,
    market: 'COMMODITY',
    currency: 'TRY',
    sources: [
      { source: 'binance', ref: 'PAXGTRY', scale: GRAM * grams * FINE_22K },
      { source: 'yahoo', ref: 'GC=F', scale: GRAM * grams * FINE_22K, times: 'FX:USDTRY' },
    ],
  })),
  {
    id: 'COMMODITY:XAG',
    symbol: 'XAG',
    name: 'Gram Gümüş',
    market: 'COMMODITY',
    currency: 'TRY',
    sources: [{ source: 'yahoo', ref: 'SI=F', scale: GRAM, times: 'FX:USDTRY' }],
  },
  {
    id: 'MACRO:CPI',
    symbol: 'TÜFE',
    name: 'TÜFE (enflasyon)',
    market: 'INDEX',
    currency: 'TRY',
    sources: [{ source: 'tcmbcpi', ref: 'TUFE' }],
    // A month's change is published early the next month: the days held flat until then
    // are fetched again.
    refreshDays: 62,
  },
];

const FIXED = new Map(FIXED_INSTRUMENTS.map((i) => [i.id, i]));

type CryptoRow = [symbol: string, name: string, coingeckoId: string, binancePair: string | null];
const CRYPTO = new Map((cryptoCatalog as CryptoRow[]).map((r) => [r[0], r]));
const CATALOG_COINGECKO_IDS = new Set((cryptoCatalog as CryptoRow[]).map((r) => r[2]));

/** True when a CoinGecko coin is already in the embedded catalog. */
export const inCryptoCatalog = (coingeckoId: string) => CATALOG_COINGECKO_IDS.has(coingeckoId);

/**
 * Coins outside the catalog that the person matched to a CoinGecko coin. Stored on the asset
 * row as `provider_symbol = "coingecko:<id>"` (so backups carry it) and read into this map
 * when the database opens; such an asset is then priced from CoinGecko only.
 */
export const COINGECKO_PIN = 'coingecko:';
const pinned = new Map<string, { ref: string; name?: string }>();

export function pinnedCoingeckoId(providerSymbol: string | undefined): string | null {
  return providerSymbol?.startsWith(COINGECKO_PIN)
    ? providerSymbol.slice(COINGECKO_PIN.length) || null
    : null;
}

/** Reads the pinned sources from asset rows (on open, after a backup is restored). */
export function pinSources(
  assets: Iterable<{ id: string; name?: string; providerSymbol?: string }>,
) {
  for (const a of assets) {
    if (!a.id.startsWith('CRYPTO:') || a.providerSymbol === undefined) continue;
    const ref = pinnedCoingeckoId(a.providerSymbol);
    if (ref) pinned.set(a.id, { ref, name: a.name });
    else pinned.delete(a.id); // matched to its Binance pair again
  }
}

const EXCHANGE_SOURCES = new Set<SourceId>(['kucoin', 'gate', 'mexc']);

/** KuCoin, Gate or MEXC pairs of a CoinGecko coin, busiest first (see venues.ts). */
const exchangeRefs = (coingeckoId: string): SourceRef[] =>
  venuesFor(coingeckoId).map((v) => ({ source: v.source, ref: v.ref }));

/**
 * The CoinGecko coin behind a crypto asset priced without Binance (pinned, or a catalog coin
 * Binance does not list): the coins whose exchanges are looked up.
 */
export function coingeckoIdWithoutBinance(assetId: string): string | null {
  if (!assetId.startsWith('CRYPTO:')) return null;
  const pin = pinned.get(assetId);
  if (pin) return pin.ref;
  const row = CRYPTO.get(assetId.slice('CRYPTO:'.length));
  return row && !row[3] ? row[2] : null;
}

/** Test helper. */
export function clearPinnedSources() {
  pinned.clear();
}

/** What to store as the asset's provider symbol (keeps a pinned source). */
export function providerSymbolOf(inst: Instrument): string | undefined {
  if (pinned.has(inst.id)) return `${COINGECKO_PIN}${pinned.get(inst.id)!.ref}`;
  // Exchange pairs are looked up again on each device; the stored symbol stays the coin's own.
  return inst.sources.find((s) => !EXCHANGE_SOURCES.has(s.source))?.ref ?? inst.sources[0]?.ref;
}

/** The instrument behind an asset id; null for ids no source covers (demo:, custom…). */
export function instrumentFor(assetId: string, name?: string): Instrument | null {
  const fixed = FIXED.get(assetId);
  if (fixed) return fixed;
  const [market, symbol] = assetId.split(':');
  if (!symbol) return null;
  switch (market) {
    case 'BIST':
      return {
        id: assetId,
        symbol,
        name: name ?? symbol,
        market: 'BIST',
        currency: 'TRY',
        sources: [
          { source: 'yahoo', ref: `${symbol}.IS` },
          { source: 'isyatirim', ref: symbol },
        ],
      };
    case 'US':
      return {
        id: assetId,
        symbol,
        name: name ?? symbol,
        market: 'US',
        currency: 'USD',
        sources: [{ source: 'yahoo', ref: symbol }],
      };
    case 'CRYPTO': {
      const pin = pinned.get(assetId);
      if (pin) {
        return {
          id: assetId,
          symbol,
          name: name ?? pin.name ?? symbol,
          market: 'CRYPTO',
          currency: 'USD',
          sources: [...exchangeRefs(pin.ref), { source: 'coingecko', ref: pin.ref }],
          olderSources: [{ source: 'yahoo', ref: `${symbol}-USD` }],
        };
      }
      const row = CRYPTO.get(symbol);
      const sources: SourceRef[] = [];
      // Unknown coins still get a try on Binance; a stablecoin without a USDT pair is ~1 USD.
      if (row?.[3] ?? !row) sources.push({ source: 'binance', ref: row?.[3] ?? `${symbol}USDT` });
      if (row) {
        // Without a Binance pair, the exchanges that trade the coin come before CoinGecko.
        if (!row[3]) sources.push(...exchangeRefs(row[2]));
        sources.push({ source: 'coingecko', ref: row[2] });
      }
      return {
        id: assetId,
        symbol,
        name: name ?? row?.[1] ?? symbol,
        market: 'CRYPTO',
        currency: 'USD',
        sources,
        // Yahoo's coin prices start years before most exchange listings (BTC: 2014).
        olderSources: [{ source: 'yahoo', ref: `${symbol}-USD` }],
      };
    }
    case 'FUND':
      // TEFAS investment and pension funds: one price a day, in lira.
      return {
        id: assetId,
        symbol,
        name: name ?? symbol,
        market: 'FUND',
        currency: 'TRY',
        sources: [{ source: 'tefas', ref: symbol }],
        refreshDays: 7,
      };
    default:
      return null;
  }
}

/** The instrument that converts a currency to TRY. */
export const fxInstrumentId = (currency: Currency) => `FX:${currency}TRY`;
