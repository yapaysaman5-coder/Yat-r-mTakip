import { factoryReset, getDatabase } from '@/data/database';
import { clearPinnedSources } from '@/data/market/instruments';

import { useMarketStore } from './market';
import { usePortfolioStore } from './portfolio';
import { clearScienceCaches } from './science';
import { useAlerts } from './alerts';
import { resetSettings, useSettings } from './settings';

/**
 * Ayarlar › Her şeyi sıfırla: the app as on the day it was installed.
 * 1. Price updates stop, so nothing writes while the tables are rebuilt.
 * 2. The database is rebuilt from scratch: an empty Ana Portföy and the example portfolio.
 * 3. The portfolios are read again (the example one shows, as on a new phone), then every
 *    setting goes back to its default. With "welcome shown" off, FirstRun opens the welcome.
 * 4. Price updates start again with nothing remembered.
 */
export async function resetEverything(): Promise<void> {
  const market = useMarketStore.getState();
  await market.pause();
  try {
    await factoryReset(await getDatabase());
    clearPinnedSources();
    clearScienceCaches();
    useSettings.getState().setActivePortfolioId(null);
    await usePortfolioStore.getState().reload();
    resetSettings();
    await useAlerts.getState().reload();
  } finally {
    market.resume();
  }
}
