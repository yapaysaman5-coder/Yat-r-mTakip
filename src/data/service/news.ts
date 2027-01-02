import { addDays, trDay } from '@/domain';

import type { SqlExecutor } from '../db/driver';
import type { Http } from '../market/types';
import { collect, sameStory, titleWords } from '../news/collect';
import { RSS_FEEDS } from '../news/feeds';
import { parseFeed } from '../news/feed';
import { fetchKap } from '../news/kap';
import { createMatcher } from '../news/match';
import type { NewsAsset, NewsItem, NewsSourceId, RawNews } from '../news/types';
import { fetchYahooNews } from '../news/yahoo';
import { instrumentFor } from '../market/instruments';
import { loadWatchEntries } from '../repo/market';
import { pruneNews, recentStories, upsertNews } from '../repo/news';

/**
 * The news scan (docs/03-TEKNIK-MIMARI.md §15.3): reads the sources for the holdings, matches
 * the headlines and stores the new ones. Every source is asked on its own; one that fails is
 * reported and the others still count.
 */

/** How long headlines are kept. */
export const NEWS_KEEP_DAYS = 30;
/** US stocks asked from Yahoo in one scan (one request each). */
const MAX_YAHOO_SYMBOLS = 12;
/** How far back KAP is read at most. */
const KAP_BACK_DAYS = 7;
const SAME_STORY_MS = 36 * 3_600_000;

/** The assets held now in the person's own portfolios (not the sample one). */
export async function heldNewsAssets(
  db: SqlExecutor,
  opts: { includeDemo?: boolean } = {},
): Promise<NewsAsset[]> {
  const rows = await db.all<{ id: string; symbol: string; name: string | null; market: string }>(
    `SELECT a.id, a.symbol, a.name, a.market
     FROM asset a
     JOIN (
       SELECT t.asset_id,
              SUM(CASE t.type WHEN 'BUY' THEN CAST(t.quantity AS REAL)
                              WHEN 'SELL' THEN -CAST(t.quantity AS REAL) ELSE 0 END) AS q
       FROM txn t JOIN portfolio p ON p.id = t.portfolio_id
       WHERE (p.kind = 'user' OR ?) AND t.asset_id IS NOT NULL
       GROUP BY t.asset_id
     ) h ON h.asset_id = a.id
     WHERE h.q > 1e-9 AND a.market <> 'CUSTOM' AND (a.id NOT LIKE 'demo:%' OR ?)`,
    [opts.includeDemo ? 1 : 0, opts.includeDemo ? 1 : 0],
  );
  return rows.map((r) => ({
    id: r.id,
    symbol: r.symbol,
    name: r.name ?? r.symbol,
    market: r.market,
  }));
}

/** The instruments on the watchlist (İzleme), named as their catalogue names them. */
export async function watchedNewsAssets(db: SqlExecutor): Promise<NewsAsset[]> {
  const out: NewsAsset[] = [];
  for (const e of await loadWatchEntries(db)) {
    const i = instrumentFor(e.assetId);
    if (i) out.push({ id: i.id, symbol: i.symbol, name: i.name, market: i.market });
  }
  return out;
}

/** What news is looked for: the holdings, then the watched instruments not held. */
export async function newsAssets(
  db: SqlExecutor,
  opts: { includeDemo?: boolean } = {},
): Promise<NewsAsset[]> {
  const held = await heldNewsAssets(db, opts);
  const ids = new Set(held.map((a) => a.id));
  return [...held, ...(await watchedNewsAssets(db)).filter((a) => !ids.has(a.id))];
}

export interface NewsScanOptions {
  now?: number;
  /** Sources the person turned off. */
  disabled?: ReadonlySet<NewsSourceId>;
  /** When the last scan finished (epoch ms): KAP is read from that day on. */
  lastScan?: number | null;
}

export interface NewsScanReport {
  added: string[];
  failed: { source: NewsSourceId; error: string }[];
  /** Holdings and watched instruments looked for. */
  held: number;
  /** Sources asked. */
  sources: number;
}

/** Nothing could be read (offline): the scan does not count, it is tried again soon. */
export const scanFailed = (r: NewsScanReport) => r.sources > 0 && r.failed.length === r.sources;

export async function scanNews(
  db: SqlExecutor,
  http: Http,
  opts: NewsScanOptions = {},
): Promise<NewsScanReport> {
  const now = opts.now ?? Date.now();
  const assets = await newsAssets(db);
  if (assets.length === 0) return { added: [], failed: [], held: 0, sources: 0 };
  const on = (s: NewsSourceId) => !opts.disabled?.has(s);
  const markets = new Set(assets.map((a) => a.market.toUpperCase()));

  const jobs: { source: NewsSourceId; run: () => Promise<RawNews[]> }[] = [];
  for (const feed of RSS_FEEDS) {
    if (!on(feed.id)) continue;
    // Crypto feeds only when coins or US stocks are held; general feeds for everything else.
    if (feed.topic === 'crypto' && !markets.has('CRYPTO') && !markets.has('US')) continue;
    jobs.push({
      source: feed.id,
      run: async () =>
        parseFeed(await http(feed.url, { timeoutMs: 15_000 })).map((e) => ({
          source: feed.id,
          title: e.title,
          link: e.link,
          publishedAt: e.publishedAt,
          summary: e.summary,
        })),
    });
  }
  const today = trDay(now);
  // KAP is asked from the day of the last scan; the first scan (and one after a long break)
  // looks back a week, about 1.5 MB, so new holders see their recent filings at once.
  const weekAgo = addDays(today, -(KAP_BACK_DAYS - 1));
  const lastDay = opts.lastScan ? trDay(opts.lastScan) : weekAgo;
  const fromDay = lastDay < weekAgo ? weekAgo : lastDay;
  if (markets.has('BIST') && on('kap')) {
    jobs.push({ source: 'kap', run: () => fetchKap(http, 'company', fromDay, today) });
  }
  if (markets.has('FUND') && on('kapfund')) {
    jobs.push({ source: 'kapfund', run: () => fetchKap(http, 'fund', fromDay, today) });
  }
  const usSymbols = assets.filter((a) => a.market.toUpperCase() === 'US').map((a) => a.symbol);
  if (usSymbols.length && on('yahoo')) {
    jobs.push({
      source: 'yahoo',
      run: async () => {
        // One after another: Yahoo slows down clients that ask in bursts.
        const out: RawNews[] = [];
        let lastError: unknown = null;
        for (const s of usSymbols.slice(0, MAX_YAHOO_SYMBOLS)) {
          try {
            out.push(...(await fetchYahooNews(http, s)));
          } catch (e) {
            lastError = e;
          }
        }
        if (out.length === 0 && lastError) throw lastError;
        return out;
      },
    });
  }

  const results = await Promise.allSettled(jobs.map((j) => j.run()));
  const raw: RawNews[] = [];
  const failed: NewsScanReport['failed'] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') raw.push(...r.value);
    else {
      failed.push({
        source: jobs[i].source,
        error: r.reason instanceof Error ? r.reason.message : String(r.reason),
      });
    }
  });

  const keepFrom = now - NEWS_KEEP_DAYS * 86_400_000;
  const matcher = createMatcher(assets);
  const fresh = collect(
    raw.filter((r) => r.publishedAt >= keepFrom && r.publishedAt <= now + 3_600_000),
    matcher,
    new Set(assets.map((a) => a.id)),
  );
  const folded = await foldIntoStored(db, fresh, now);
  const added = await upsertNews(db, folded, now);
  await pruneNews(db, keepFrom);
  return { added, failed, held: assets.length, sources: jobs.length };
}

/** A story another feed already ran in an earlier scan joins that item instead of repeating. */
async function foldIntoStored(
  db: SqlExecutor,
  items: NewsItem[],
  now: number,
): Promise<NewsItem[]> {
  const stored = (await recentStories(db, now - 2 * SAME_STORY_MS)).map((s) => ({
    ...s,
    words: titleWords(s.title),
  }));
  return items.map((item) => {
    if (item.disclosure || stored.some((s) => s.id === item.id)) return item;
    const words = titleWords(item.title);
    const twin = stored.find(
      (s) =>
        s.source !== item.source &&
        Math.abs(item.publishedAt - s.publishedAt) <= SAME_STORY_MS &&
        sameStory(s.words, words),
    );
    return twin ? { ...item, id: twin.id, alsoIn: [item.source, ...(item.alsoIn ?? [])] } : item;
  });
}
