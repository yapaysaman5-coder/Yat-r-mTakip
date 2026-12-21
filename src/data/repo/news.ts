import type { SqlExecutor } from '../db/driver';
import type { MatchStrength, NewsItem, NewsSourceId } from '../news/types';

interface NewsRow {
  id: string;
  source: string;
  title: string;
  link: string;
  published_at: number;
  label: string | null;
  disclosure: number;
  routine: number;
  also_in: string | null;
  read: number;
}

const STRENGTH_ORDER: Record<MatchStrength, number> = { source: 0, title: 1, summary: 2 };

async function withAssets(db: SqlExecutor, rows: NewsRow[]): Promise<NewsItem[]> {
  if (rows.length === 0) return [];
  const links = await db.all<{ news_id: string; asset_id: string; strength: MatchStrength }>(
    `SELECT news_id, asset_id, strength FROM news_asset WHERE news_id IN (${rows.map(() => '?').join(',')})`,
    rows.map((r) => r.id),
  );
  const byNews = new Map<string, { id: string; strength: MatchStrength }[]>();
  for (const l of links) {
    const list = byNews.get(l.news_id) ?? [];
    list.push({ id: l.asset_id, strength: l.strength });
    byNews.set(l.news_id, list);
  }
  return rows.map((r) => ({
    id: r.id,
    source: r.source as NewsSourceId,
    title: r.title,
    link: r.link,
    publishedAt: r.published_at,
    label: r.label ?? undefined,
    disclosure: r.disclosure === 1 || undefined,
    routine: r.routine === 1 || undefined,
    alsoIn: r.also_in ? (r.also_in.split(',') as NewsSourceId[]) : undefined,
    read: r.read === 1,
    assets: (byNews.get(r.id) ?? []).sort(
      (a, b) => STRENGTH_ORDER[a.strength] - STRENGTH_ORDER[b.strength],
    ),
  }));
}

/**
 * Saves new headlines; one already stored keeps its read mark and gains any new holdings and
 * sources. Returns the ids that were new.
 */
export async function upsertNews(
  db: SqlExecutor,
  items: readonly NewsItem[],
  now: number,
): Promise<string[]> {
  const added: string[] = [];
  for (const n of items) {
    const r = await db.run(
      `INSERT OR IGNORE INTO news (id, source, title, link, published_at, label, disclosure, routine, also_in, read, fetched_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`,
      [
        n.id,
        n.source,
        n.title,
        n.link,
        n.publishedAt,
        n.label ?? null,
        n.disclosure ? 1 : 0,
        n.routine ? 1 : 0,
        n.alsoIn?.join(',') ?? null,
        now,
      ],
    );
    if (r.changes > 0) added.push(n.id);
    else if (n.alsoIn?.length) {
      const row = await db.first<{ also_in: string | null }>(
        'SELECT also_in FROM news WHERE id = ?',
        [n.id],
      );
      const merged = [...new Set([...(row?.also_in?.split(',') ?? []), ...n.alsoIn])].filter(
        Boolean,
      );
      await db.run('UPDATE news SET also_in = ? WHERE id = ?', [merged.join(','), n.id]);
    }
    for (const a of n.assets) {
      await db.run(
        'INSERT OR IGNORE INTO news_asset (news_id, asset_id, strength) VALUES (?, ?, ?)',
        [n.id, a.id, a.strength],
      );
    }
  }
  return added;
}

export interface NewsQuery {
  since?: number;
  assetId?: string;
  /** Include routine filings (weekly reports, repo contracts). */
  routine?: boolean;
  limit?: number;
}

export async function loadNews(db: SqlExecutor, q: NewsQuery = {}): Promise<NewsItem[]> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q.since !== undefined) {
    where.push('n.published_at >= ?');
    params.push(q.since);
  }
  if (!q.routine) where.push('n.routine = 0');
  if (q.assetId) {
    where.push('n.id IN (SELECT news_id FROM news_asset WHERE asset_id = ?)');
    params.push(q.assetId);
  }
  const rows = await db.all<NewsRow>(
    `SELECT n.* FROM news n ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY n.published_at DESC LIMIT ?`,
    [...params, q.limit ?? 200],
  );
  return withAssets(db, rows);
}

export async function markNewsRead(db: SqlExecutor, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) return;
  await db.run(`UPDATE news SET read = 1 WHERE id IN (${ids.map(() => '?').join(',')})`, [...ids]);
}

export async function markAllNewsRead(db: SqlExecutor): Promise<void> {
  await db.run('UPDATE news SET read = 1 WHERE read = 0');
}

/** Forgets headlines published before `before` (epoch ms). */
export async function pruneNews(db: SqlExecutor, before: number): Promise<void> {
  await db.run(
    'DELETE FROM news_asset WHERE news_id IN (SELECT id FROM news WHERE published_at < ?)',
    [before],
  );
  await db.run('DELETE FROM news WHERE published_at < ?', [before]);
}

/** Recent stories (not disclosures) for folding a story another feed already ran. */
export async function recentStories(
  db: SqlExecutor,
  since: number,
): Promise<{ id: string; source: NewsSourceId; title: string; publishedAt: number }[]> {
  const rows = await db.all<{ id: string; source: string; title: string; published_at: number }>(
    'SELECT id, source, title, published_at FROM news WHERE disclosure = 0 AND published_at >= ?',
    [since],
  );
  return rows.map((r) => ({
    id: r.id,
    source: r.source as NewsSourceId,
    title: r.title,
    publishedAt: r.published_at,
  }));
}
