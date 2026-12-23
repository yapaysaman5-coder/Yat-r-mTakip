import type { SqlDriver, SqlExecutor } from '../db/driver';
import {
  fetchStockDividends,
  fetchYearDividends,
  type BistDividend,
} from '../market/providers/isyatirimDividends';
import { trDay } from '../market/time';
import type { Http } from '../market/types';
import { getNotifyState, setNotifyState } from '../repo/alerts';
import { upsertDividends } from '../repo/market';

/**
 * Cash dividends for BIST shares (docs/01 §6.22, docs/03 §7.5), from İş Yatırım's table:
 *
 * - the calendar: every company's dividends in the year (also the dates already set for the
 *   coming days), read at most every 12 hours, one request a year;
 * - the shares the person has ever held in their own portfolios: their whole dividend history,
 *   once a month each, at most 3 shares a run, a second apart.
 *
 * Both land in corporate_action (type DIVIDEND) for held shares; the year list is kept whole in
 * notify_state for the calendar screen. US dividends come with Yahoo's price history.
 */
export const CALENDAR_KEY = 'dividend.calendar';
const STOCK_KEY = (code: string) => `dividend.stock.${code}`;
export const CALENDAR_REFRESH_MS = 12 * 3_600_000;
export const STOCK_REFRESH_MS = 30 * 86_400_000;
const STOCKS_PER_RUN = 3;
const GAP_MS = 1_000;
export const DIVIDEND_SOURCE = 'isyatirim';

export interface DividendCalendar {
  /** When it was read (epoch ms). */
  at: number;
  years: number[];
  rows: BistDividend[];
}

/** The years the calendar covers: this one, and the next in December or the last in January. */
export function calendarYears(now: Date): number[] {
  const [y, m] = trDay(now.getTime()).split('-').map(Number);
  if (m === 12) return [y, y + 1];
  if (m === 1) return [y - 1, y];
  return [y];
}

export async function readCalendar(db: SqlExecutor): Promise<DividendCalendar | null> {
  const raw = await getNotifyState(db, CALENDAR_KEY);
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as DividendCalendar;
    return typeof c.at === 'number' && Array.isArray(c.rows) ? c : null;
  } catch {
    return null;
  }
}

/** BIST shares in the person's own portfolios, held now or before (codes, e.g. "THYAO"). */
export async function ownBistCodes(db: SqlExecutor): Promise<string[]> {
  const rows = await db.all<{ symbol: string }>(
    `SELECT DISTINCT a.symbol FROM txn t
       JOIN portfolio p ON p.id = t.portfolio_id
       JOIN asset a ON a.id = t.asset_id
     WHERE p.kind = 'user' AND a.market = 'BIST' AND t.type IN ('BUY', 'SELL', 'SPLIT')`,
  );
  return rows.map((r) => r.symbol.toUpperCase());
}

const bistId = (code: string) => `BIST:${code}`;

async function store(db: SqlDriver, rows: readonly BistDividend[], codes: ReadonlySet<string>) {
  const byCode = new Map<string, BistDividend[]>();
  for (const r of rows) {
    if (!codes.has(r.code)) continue;
    byCode.set(r.code, [...(byCode.get(r.code) ?? []), r]);
  }
  if (byCode.size === 0) return;
  await db.transaction(async (tx) => {
    for (const [code, list] of byCode) {
      await upsertDividends(
        tx,
        bistId(code),
        list.map((d) => ({ date: d.date, gross: d.gross, net: d.net })),
        DIVIDEND_SOURCE,
      );
    }
  });
}

export interface DividendSyncReport {
  calendar: boolean;
  stocks: string[];
  failed: string[];
}

export async function syncDividends(
  db: SqlDriver,
  http: Http,
  options: { now: Date; wait?: (ms: number) => Promise<void>; force?: boolean },
): Promise<DividendSyncReport> {
  const wait = options.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const t = options.now.getTime();
  const report: DividendSyncReport = { calendar: false, stocks: [], failed: [] };
  const codes = new Set(await ownBistCodes(db));
  let asked = false;
  const gap = async () => {
    if (asked) await wait(GAP_MS);
    asked = true;
  };

  const old = await readCalendar(db);
  if (options.force || !old || t - old.at > CALENDAR_REFRESH_MS) {
    const years = calendarYears(options.now);
    const rows: BistDividend[] = [];
    try {
      for (const y of years) {
        await gap();
        rows.push(...(await fetchYearDividends(y, http)));
      }
      const cal: DividendCalendar = { at: t, years, rows };
      await setNotifyState(db, CALENDAR_KEY, JSON.stringify(cal));
      await store(db, rows, codes);
      report.calendar = true;
    } catch {
      report.failed.push('takvim');
    }
  }

  const due: string[] = [];
  for (const code of [...codes].sort()) {
    const at = Number((await getNotifyState(db, STOCK_KEY(code))) ?? 0);
    if (options.force || !(t - at < STOCK_REFRESH_MS)) due.push(code);
  }
  for (const code of due.slice(0, STOCKS_PER_RUN)) {
    try {
      await gap();
      const rows = await fetchStockDividends(code, http);
      await store(db, rows, new Set([code]));
      await setNotifyState(db, STOCK_KEY(code), String(t));
      report.stocks.push(code);
    } catch {
      // Tried again in a day, so one failing share does not hold the others back.
      await setNotifyState(db, STOCK_KEY(code), String(t - STOCK_REFRESH_MS + 86_400_000));
      report.failed.push(code);
    }
  }
  return report;
}
