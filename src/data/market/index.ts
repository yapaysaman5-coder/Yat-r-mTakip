import { Platform } from 'react-native';

import { kvStorage } from '@/lib/storage';

import { createHttp } from './http';
import { lookupCoins, mockLookup, type LookupResult } from './lookup';
import { binance } from './providers/binance';
import { coingecko } from './providers/coingecko';
import { gate } from './providers/gate';
import { isyatirim } from './providers/isyatirim';
import { kucoin } from './providers/kucoin';
import { mexc } from './providers/mexc';
import { MOCK_FUNDS, fundCatalog, type FundCatalog } from './funds';
import { mock } from './providers/mock';
import { tcmb } from './providers/tcmb';
import { tcmbCpi } from './providers/tcmbCpi';
import { tefas, tefasPrices } from './providers/tefas';
import { yahoo } from './providers/yahoo';
import { MarketRouter } from './router';
import { hydrateVenues } from './venues';
import type { SqlDriver, SqlExecutor } from '../db/driver';
import { refreshCryptoVenues } from '../service/cryptoVenues';
import { syncDividends, type DividendSyncReport } from '../service/dividends';

let router: MarketRouter | null = null;

/**
 * The app's market data router. On the phone it talks to the real sources; the web preview
 * uses fictional prices (browsers block these sources with CORS).
 */
export function getMarketRouter(): MarketRouter {
  if (!router && Platform.OS !== 'web') hydrateVenues(kvStorage);
  router ??=
    Platform.OS === 'web'
      ? new MarketRouter(
          {
            yahoo: mock,
            binance: mock,
            coingecko: mock,
            kucoin: mock,
            gate: mock,
            mexc: mock,
            isyatirim: mock,
            tcmb: mock,
            tcmbcpi: mock,
            tefas: mock,
          },
          createHttp(),
        )
      : new MarketRouter(
          {
            yahoo,
            binance,
            coingecko,
            kucoin,
            gate,
            mexc,
            isyatirim,
            tcmb,
            tcmbcpi: tcmbCpi,
            tefas,
          },
          createHttp(),
        );
  return router;
}

export const usesMockPrices = () => Platform.OS === 'web';

/**
 * Looks up which of KuCoin, Gate and MEXC trade the coins Binance does not list (weekly, see
 * venues.ts). True when a coin's sources changed. Nothing to look up in the web preview.
 */
export function findCryptoVenues(db: SqlExecutor, assetIds: Iterable<string>): Promise<boolean> {
  if (usesMockPrices()) return Promise.resolve(false);
  return refreshCryptoVenues(db, assetIds, createHttp(fetch, 10_000), kvStorage);
}

/** Looks a coin up on Binance and CoinGecko (fictional results in the web preview). */
export function lookupCoinsOnline(query: string): Promise<LookupResult> {
  if (usesMockPrices()) {
    return new Promise((resolve) => setTimeout(() => resolve(mockLookup(query)), 400));
  }
  return lookupCoins(query, createHttp(fetch, 10_000));
}

/**
 * BIST cash dividends: the year calendar and the held shares' history (service/dividends.ts).
 * Nothing in the web preview.
 */
export function refreshDividends(db: SqlDriver, now: Date): Promise<DividendSyncReport | null> {
  if (usesMockPrices()) return Promise.resolve(null);
  return syncDividends(db, createHttp(fetch, 45_000), { now });
}

/** TEFAS fund catalog (fictional funds in the web preview). */
export function loadFundCatalog(force = false): Promise<FundCatalog> {
  if (usesMockPrices()) return Promise.resolve({ at: Date.now(), funds: MOCK_FUNDS });
  return fundCatalog({ http: createHttp(fetch, 25_000), storage: kvStorage, force });
}

/** A fund's rank in its category (null in the web preview or when TEFAS gives none). */
export async function loadFundRank(code: string): Promise<{ place: number; of: number } | null> {
  if (usesMockPrices()) return null;
  return (await tefasPrices(createHttp(fetch, 15_000), code, 1)).rank;
}
