import { Platform } from 'react-native';

import { kvStorage } from '@/lib/storage';

import { createHttp } from './http';
import { lookupCoins, mockLookup, type LookupResult } from './lookup';
import { binance } from './providers/binance';
import { coingecko } from './providers/coingecko';
import { isyatirim } from './providers/isyatirim';
import { MOCK_FUNDS, fundCatalog, type FundCatalog } from './funds';
import { mock } from './providers/mock';
import { tcmb } from './providers/tcmb';
import { tcmbCpi } from './providers/tcmbCpi';
import { tefas, tefasPrices } from './providers/tefas';
import { yahoo } from './providers/yahoo';
import { MarketRouter } from './router';

let router: MarketRouter | null = null;

/**
 * The app's market data router. On the phone it talks to the real sources; the web preview
 * uses fictional prices (browsers block these sources with CORS).
 */
export function getMarketRouter(): MarketRouter {
  router ??=
    Platform.OS === 'web'
      ? new MarketRouter(
          {
            yahoo: mock,
            binance: mock,
            coingecko: mock,
            isyatirim: mock,
            tcmb: mock,
            tcmbcpi: mock,
            tefas: mock,
          },
          createHttp(),
        )
      : new MarketRouter(
          { yahoo, binance, coingecko, isyatirim, tcmb, tcmbcpi: tcmbCpi, tefas },
          createHttp(),
        );
  return router;
}

export const usesMockPrices = () => Platform.OS === 'web';

/** Looks a coin up on Binance and CoinGecko (fictional results in the web preview). */
export function lookupCoinsOnline(query: string): Promise<LookupResult> {
  if (usesMockPrices()) {
    return new Promise((resolve) => setTimeout(() => resolve(mockLookup(query)), 400));
  }
  return lookupCoins(query, createHttp(fetch, 10_000));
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
