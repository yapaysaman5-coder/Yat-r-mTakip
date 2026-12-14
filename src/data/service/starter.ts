import { MAIN_PORTFOLIO_ID } from '../constants';
import type { SqlDriver } from '../db/driver';
import { migrate } from '../db/migrations';
import { seedDemo } from '../demo/seed';
import { insertPortfolio, listPortfolios } from '../repo/portfolios';

/**
 * First start: an empty "Ana Portföy" for the person's own records and the example
 * portfolio to explore the app with (removable in Ayarlar › Veri ve Yedekleme).
 */
export async function ensureStarterData(db: SqlDriver, now = new Date()): Promise<void> {
  if ((await listPortfolios(db)).length > 0) return;
  await insertPortfolio(db, {
    id: MAIN_PORTFOLIO_ID,
    name: 'Ana Portföy',
    kind: 'user',
    sortOrder: 0,
    seriesDirtyFrom: null,
    createdAt: now.toISOString(),
  });
  await seedDemo(db, { now });
}

/**
 * "Her şeyi sıfırla" (Ayarlar): the database goes back to exactly what a fresh install has.
 * Every table is dropped and the schema is built again from the first migration, so the
 * default watchlist and any future table come back as on a new phone; then the starter
 * portfolios are created. Settings live elsewhere and are reset by the caller.
 */
export async function factoryReset(db: SqlDriver, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const tables = (
      await tx.all<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      )
    ).map((t) => t.name);
    // Tables that point at others first, so no foreign key is left dangling.
    const children = new Set<string>();
    for (const t of tables) {
      const refs = await tx.all<{ table: string }>(`PRAGMA foreign_key_list("${t}")`);
      if (refs.length) children.add(t);
    }
    for (const t of [...tables].sort((a, b) => Number(children.has(b)) - Number(children.has(a)))) {
      await tx.exec(`DROP TABLE IF EXISTS "${t}"`);
    }
    await tx.exec('PRAGMA user_version = 0');
  });
  await migrate(db);
  await ensureStarterData(db, now);
  // Give the space of the deleted price history back to the phone.
  await db.exec('VACUUM').catch(() => undefined);
}
