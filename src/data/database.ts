import type { SqlDriver } from './db/driver';
import { openExpoDriver } from './db/expoDriver';
import { migrate } from './db/migrations';
import { pinSources } from './market/instruments';
import { listAssets } from './repo/assets';

import { DATABASE_NAME, MAIN_PORTFOLIO_ID } from './constants';

export { DATABASE_NAME, MAIN_PORTFOLIO_ID };

let opening: Promise<SqlDriver> | null = null;

/** The app database, opened and migrated once. */
export function getDatabase(): Promise<SqlDriver> {
  opening ??= (async () => {
    const db = await openExpoDriver(DATABASE_NAME);
    await migrate(db);
    pinSources(await listAssets(db));
    return db;
  })().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

export { ensureStarterData, factoryReset } from './service/starter';
