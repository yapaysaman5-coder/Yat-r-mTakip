import type { SqlDriver } from './driver';

/**
 * Numbered schema migrations (docs/03-TEKNIK-MIMARI.md §5). The database records the last
 * one applied in `PRAGMA user_version`; on start, every newer migration runs once, each in
 * its own transaction. Never edit a released migration: add a new one.
 *
 * Money the user typed (quantity, price, fee, rate, amount, tax) is TEXT with full decimal
 * precision. Price history and the daily value cache are derived data and use REAL.
 */
export interface Migration {
  version: number;
  description: string;
  sql: string;
}

/**
 * Records written wrongly before schema 11 (also run on a restored older backup):
 * - a BES fund switch stored both sides at one moment, so the purchase was taken first and
 *   brought in money that did not exist: it moves a second after its sale;
 * - a backdated withdrawal or fee was stored at 00:00 of the following day.
 */
export const REPAIR_RECORDS_SQL = `
  UPDATE portfolio SET series_dirty_from = (
    SELECT MIN(date(t.ts, '-1 day')) FROM txn t WHERE t.portfolio_id = portfolio.id
  )
  WHERE id IN (
    SELECT portfolio_id FROM txn
    WHERE note = 'Fon değişimi' OR (type IN ('WITHDRAW','FEE') AND ts LIKE '%T21:00:00.000Z')
  );
  UPDATE txn SET ts = strftime('%Y-%m-%dT%H:%M:%fZ', ts, '+1 seconds')
    WHERE type = 'BUY' AND note = 'Fon değişimi' AND EXISTS (
      SELECT 1 FROM txn s WHERE s.portfolio_id = txn.portfolio_id AND s.type = 'SELL'
        AND s.note = 'Fon değişimi' AND s.ts = txn.ts
    );
  UPDATE txn SET ts = strftime('%Y-%m-%dT%H:%M:%fZ', ts, '-1 seconds')
    WHERE type IN ('WITHDRAW','FEE') AND ts LIKE '%T21:00:00.000Z';
`;

/**
 * Before schema 13 "paid with new money" wrote a deposit of its own beside the purchase, which
 * stayed behind when the purchase was deleted. A deposit that still matches its purchase (same
 * moment, note and sum) becomes the purchase's mark; equal ones pair off one for one.
 */
export const LINK_NEW_MONEY_SQL = `
  CREATE TEMP TABLE new_money_pair AS
  SELECT b.id AS buy_id, d.id AS dep_id FROM (
    SELECT t.id, t.portfolio_id, t.ts, a.symbol || ' alışı için' AS note, a.name || ' için' AS named,
      (t.quantity * t.price + COALESCE(t.fee, 0)) * COALESCE(t.fx_rate, 1) AS cost,
      ROW_NUMBER() OVER (
        PARTITION BY t.portfolio_id, t.ts, t.asset_id, t.quantity, t.price, t.fee, t.fx_rate
        ORDER BY t.id) AS n
    FROM txn t JOIN asset a ON a.id = t.asset_id WHERE t.type = 'BUY'
  ) b JOIN (
    SELECT id, portfolio_id, ts, note, amount,
      ROW_NUMBER() OVER (PARTITION BY portfolio_id, ts, note, amount ORDER BY id) AS n
    FROM txn WHERE type = 'DEPOSIT'
  ) d ON d.portfolio_id = b.portfolio_id AND d.ts = b.ts AND (d.note = b.note OR d.note = b.named) AND d.n = b.n
    AND d.amount - b.cost > -0.001 AND d.amount - b.cost < 0.011;
  UPDATE txn SET new_money = 1 WHERE id IN (SELECT buy_id FROM new_money_pair);
  DELETE FROM txn WHERE id IN (SELECT dep_id FROM new_money_pair);
  DROP TABLE new_money_pair;
`;

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: 'Portfolios, assets, transactions, daily prices and the daily value cache',
    sql: `
      CREATE TABLE portfolio (
        id                TEXT PRIMARY KEY,
        name              TEXT NOT NULL,
        kind              TEXT NOT NULL DEFAULT 'user' CHECK (kind IN ('user', 'demo')),
        color             TEXT,
        sort_order        INTEGER NOT NULL DEFAULT 0,
        meta_json         TEXT,
        series_dirty_from TEXT,
        created_at        TEXT NOT NULL
      );

      CREATE TABLE asset (
        id              TEXT PRIMARY KEY,
        market          TEXT NOT NULL,
        symbol          TEXT NOT NULL,
        provider_symbol TEXT,
        name            TEXT,
        currency        TEXT NOT NULL,
        meta_json       TEXT,
        created_at      TEXT NOT NULL
      );

      CREATE TABLE txn (
        id                TEXT PRIMARY KEY,
        portfolio_id      TEXT NOT NULL REFERENCES portfolio(id) ON DELETE CASCADE,
        asset_id          TEXT REFERENCES asset(id),
        type              TEXT NOT NULL
                          CHECK (type IN ('BUY','SELL','DEPOSIT','WITHDRAW','DIVIDEND','FEE','SPLIT')),
        ts                TEXT NOT NULL,
        quantity          TEXT,
        price             TEXT,
        fee               TEXT,
        fx_rate           TEXT,
        amount            TEXT,
        tax               TEXT,
        split_ratio       TEXT,
        withdraw_proceeds INTEGER NOT NULL DEFAULT 0,
        note              TEXT,
        created_at        TEXT NOT NULL,
        updated_at        TEXT NOT NULL
      );
      CREATE INDEX txn_portfolio_ts ON txn (portfolio_id, ts);
      CREATE INDEX txn_asset_ts ON txn (asset_id, ts);

      CREATE TABLE price_daily (
        asset_id TEXT NOT NULL,
        date     TEXT NOT NULL,
        close    REAL NOT NULL,
        PRIMARY KEY (asset_id, date)
      ) WITHOUT ROWID;

      CREATE TABLE portfolio_snapshot (
        portfolio_id TEXT NOT NULL REFERENCES portfolio(id) ON DELETE CASCADE,
        date         TEXT NOT NULL,
        value        REAL NOT NULL,
        cash         REAL NOT NULL,
        net_invested REAL NOT NULL,
        flow         REAL NOT NULL,
        PRIMARY KEY (portfolio_id, date)
      ) WITHOUT ROWID;
    `,
  },
  {
    version: 2,
    description: 'Live quotes, price download state, corporate actions and the watchlist',
    sql: `
      CREATE TABLE quote (
        asset_id      TEXT PRIMARY KEY,
        price         REAL NOT NULL,
        prev_close    REAL,
        time          INTEGER NOT NULL,
        source        TEXT NOT NULL,
        delay_minutes INTEGER NOT NULL DEFAULT 0,
        end_of_day    INTEGER NOT NULL DEFAULT 0,
        fetched_at    INTEGER NOT NULL
      ) WITHOUT ROWID;

      CREATE TABLE price_sync (
        asset_id   TEXT PRIMARY KEY,
        first_date TEXT,
        last_date  TEXT,
        source     TEXT,
        synced_at  INTEGER NOT NULL,
        error      TEXT
      ) WITHOUT ROWID;

      CREATE TABLE corporate_action (
        asset_id TEXT NOT NULL,
        date     TEXT NOT NULL,
        type     TEXT NOT NULL CHECK (type IN ('SPLIT', 'DIVIDEND')),
        value    TEXT NOT NULL,
        source   TEXT,
        PRIMARY KEY (asset_id, date, type)
      ) WITHOUT ROWID;

      CREATE TABLE watchlist (
        asset_id   TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL
      ) WITHOUT ROWID;

      INSERT INTO watchlist (asset_id, sort_order) VALUES
        ('INDEX:XU100', 0), ('FX:USDTRY', 1), ('FX:EURTRY', 2), ('COMMODITY:GAU', 3),
        ('CRYPTO:BTC', 4), ('INDEX:SPX', 5), ('INDEX:NDX', 6), ('COMMODITY:XAG', 7),
        ('INDEX:XU030', 8), ('CRYPTO:ETH', 9);
    `,
  },
  {
    version: 3,
    description: "A day's open, high and low next to its close, where the source gives them",
    sql: `
      ALTER TABLE price_daily ADD COLUMN open REAL;
      ALTER TABLE price_daily ADD COLUMN high REAL;
      ALTER TABLE price_daily ADD COLUMN low  REAL;
    `,
  },
  {
    version: 4,
    description:
      'Download again the days stored before version 3, so their candles get open, high and low',
    // Only the last days are refreshed on each sync; older days kept no high or low (no wicks).
    // Clearing the stored range makes the next sync read the whole history once.
    sql: `
      UPDATE price_sync SET first_date = NULL, last_date = NULL
      WHERE asset_id IN (
        SELECT asset_id FROM price_daily WHERE high IS NULL GROUP BY asset_id HAVING COUNT(*) > 3
      );
    `,
  },
  {
    version: 5,
    description: 'Download again the coins that only CoinGecko lists: their days get a range now',
    // CoinGecko gave closes only; its last 90 days now take their range from hourly prices.
    sql: `
      UPDATE price_sync SET first_date = NULL, last_date = NULL
      WHERE source = 'coingecko' AND asset_id IN (
        SELECT asset_id FROM price_daily WHERE high IS NULL GROUP BY asset_id HAVING COUNT(*) > 3
      );
    `,
  },
  {
    version: 6,
    description: 'Headlines about the holdings (news and KAP disclosures)',
    // Only titles, sources, times and links: the text of an article is never stored.
    sql: `
      CREATE TABLE news (
        id           TEXT PRIMARY KEY,
        source       TEXT NOT NULL,
        title        TEXT NOT NULL,
        link         TEXT NOT NULL,
        published_at INTEGER NOT NULL,
        label        TEXT,
        disclosure   INTEGER NOT NULL DEFAULT 0,
        routine      INTEGER NOT NULL DEFAULT 0,
        also_in      TEXT,
        read         INTEGER NOT NULL DEFAULT 0,
        fetched_at   INTEGER NOT NULL
      ) WITHOUT ROWID;
      CREATE INDEX news_published ON news (published_at);

      CREATE TABLE news_asset (
        news_id  TEXT NOT NULL,
        asset_id TEXT NOT NULL,
        strength TEXT NOT NULL,
        PRIMARY KEY (news_id, asset_id)
      ) WITHOUT ROWID;
      CREATE INDEX news_asset_asset ON news_asset (asset_id);
    `,
  },
  {
    version: 7,
    description:
      'Watchlist groups, when and at what price each instrument was put on it; instruments added to the comparisons',
    sql: `
      CREATE TABLE watch_group (
        id         TEXT PRIMARY KEY,
        name       TEXT NOT NULL,
        sort_order INTEGER NOT NULL,
        collapsed  INTEGER NOT NULL DEFAULT 0
      ) WITHOUT ROWID;

      CREATE TABLE compare_asset (
        asset_id   TEXT PRIMARY KEY,
        sort_order INTEGER NOT NULL
      ) WITHOUT ROWID;

      ALTER TABLE watchlist ADD COLUMN group_id    TEXT;
      ALTER TABLE watchlist ADD COLUMN added_at    INTEGER;
      ALTER TABLE watchlist ADD COLUMN added_price REAL;
    `,
  },
  {
    version: 8,
    description: 'Forget the Fama–French factor returns (the factor analysis was removed)',
    sql: `
      DELETE FROM price_daily WHERE asset_id LIKE 'FACTOR:%';
      DELETE FROM price_sync WHERE asset_id LIKE 'FACTOR:%';
    `,
  },
  {
    version: 9,
    description:
      'Alarms (a price level, a day’s move of an asset or a portfolio) and notifier state',
    sql: `
      CREATE TABLE alert (
        id           TEXT PRIMARY KEY,
        kind         TEXT NOT NULL,
        asset_id     TEXT,
        portfolio_id TEXT,
        direction    TEXT NOT NULL,
        value        REAL NOT NULL,
        repeat       INTEGER NOT NULL DEFAULT 0,
        enabled      INTEGER NOT NULL DEFAULT 1,
        created_at   INTEGER NOT NULL,
        fired_at     INTEGER,
        fired_day    TEXT
      ) WITHOUT ROWID;
      CREATE INDEX alert_asset ON alert (asset_id);

      CREATE TABLE notify_state (
        key   TEXT PRIMARY KEY,
        value TEXT NOT NULL
      ) WITHOUT ROWID;
    `,
  },
  {
    version: 10,
    description: 'Other wealth (property, vehicle, receivable, debt) for the net worth line',
    sql: `
      CREATE TABLE wealth_item (
        id         TEXT PRIMARY KEY,
        kind       TEXT NOT NULL
                   CHECK (kind IN ('property','vehicle','receivable','debt','other')),
        name       TEXT NOT NULL,
        value      TEXT NOT NULL,
        currency   TEXT NOT NULL,
        note       TEXT,
        sort_order INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      ) WITHOUT ROWID;
    `,
  },
  {
    version: 11,
    description: 'Put right records earlier versions wrote wrongly, drop left-over alarms',
    sql: `
      ${REPAIR_RECORDS_SQL}
      DELETE FROM alert
        WHERE portfolio_id IS NOT NULL AND portfolio_id NOT IN (SELECT id FROM portfolio);
    `,
  },
  {
    version: 12,
    description: 'Fetch the history of split shares again (older ranges were stored adjusted)',
    sql: `
      DELETE FROM price_sync
        WHERE asset_id IN (SELECT asset_id FROM corporate_action WHERE type = 'SPLIT');
    `,
  },
  {
    version: 13,
    description: 'Link the deposit of a purchase paid with new money to the purchase',
    sql: `
      ALTER TABLE txn ADD COLUMN new_money INTEGER NOT NULL DEFAULT 0;
      ${LINK_NEW_MONEY_SQL}
    `,
  },
];

export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export class NewerSchemaError extends Error {
  constructor(readonly found: number) {
    super(
      `Kayıtlar uygulamanın daha yeni bir sürümüyle yazılmış; uygulamayı güncelle. (${found} > ${SCHEMA_VERSION})`,
    );
    this.name = 'NewerSchemaError';
  }
}

export async function schemaVersion(db: SqlDriver): Promise<number> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/** Applies every pending migration; returns the resulting schema version. */
export async function migrate(
  db: SqlDriver,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<number> {
  let version = await schemaVersion(db);
  const latest = migrations.length ? migrations[migrations.length - 1].version : 0;
  if (version > latest) throw new NewerSchemaError(version);
  for (const m of migrations) {
    if (m.version <= version) continue;
    await db.transaction(async (tx) => {
      await tx.exec(m.sql);
      await tx.exec(`PRAGMA user_version = ${m.version}`);
    });
    version = m.version;
  }
  return version;
}
