import { RSS_FEEDS, type NewsFeed } from './feeds';
import { lowerTr, matchStory, type Matcher } from './match';
import type { MatchStrength, NewsItem, NewsSourceId, RawNews } from './types';

/** FNV-1a, as 8 hex digits: a short stable id for a link. */
export function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** A link without tracking parameters or a trailing slash, so the same story keeps one id. */
export function canonicalLink(link: string): string {
  const [base, query = ''] = link.split('#')[0].split('?');
  const kept = query
    .split('&')
    .filter((p) => p && !/^(utm_[a-z]+|ref|src|source|guccounter|ncid|cmp)=/i.test(p));
  return `${base.replace(/\/+$/, '')}${kept.length ? `?${kept.join('&')}` : ''}`;
}

// prettier-ignore
const STOP = new Set(
  [
    've', 'ile', 'için', 'bir', 'bu', 'da', 'de', 'the', 'and', 'for', 'with', 'from', 'that',
    'its', 'his', 'her', 'are', 'was', 'has', 'have', 'into', 'over', 'after', 'yüzde',
  ].map(lowerTr),
);

/** The words of a title that carry meaning; numbers are kept whole ("6,5"). */
export function titleWords(title: string): Set<string> {
  return new Set(
    (lowerTr(title).match(/\d+(?:[.,]\d+)*|[0-9a-zçğıöşüâîû]+/g) ?? []).filter(
      (w) => /^\d/.test(w) || (w.length >= 3 && !STOP.has(w)),
    ),
  );
}

// prettier-ignore
const MONTHS = new Set([
  'ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim',
  'kasım', 'aralık',
]);
/** An amount, a year or a month: what tells two stories of the same kind apart. */
const isFigure = (w: string) => /\d/.test(w) || MONTHS.has(w);

/** Two titles about the same story: most of the shorter one's words are in the other. */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  const small = a.size <= b.size ? a : b;
  const large = small === a ? b : a;
  if (small.size < 4) return false;
  // Each with a figure the other lacks: last month's story and this month's.
  const ownFigure = (x: Set<string>, y: Set<string>) =>
    [...x].some((w) => isFigure(w) && !y.has(w));
  if (ownFigure(small, large) && ownFigure(large, small)) return false;
  let common = 0;
  for (const w of small) if (large.has(w)) common++;
  return common / small.size >= 0.7;
}

/** Stories close enough in time to be the same one. */
const SAME_STORY_MS = 36 * 3_600_000;
const REPEAT_FILING_MS = 30 * 60_000;

const FEED_OF = new Map<NewsSourceId, NewsFeed>(RSS_FEEDS.map((f) => [f.id, f]));

/**
 * Raw headlines from every source as items about the holdings: matched, with stories that run
 * in several feeds folded into the first one. Headlines about nothing held are dropped.
 */
export function collect(
  raw: readonly RawNews[],
  matcher: Matcher,
  held: ReadonlySet<string>,
): NewsItem[] {
  const items: (NewsItem & { words: Set<string> })[] = [];
  const sorted = [...raw]
    .filter((r) => Number.isFinite(r.publishedAt) && r.title)
    .sort((a, b) => a.publishedAt - b.publishedAt);
  for (const r of sorted) {
    let assets: { id: string; strength: MatchStrength }[];
    if (r.assetIds) {
      assets = r.assetIds.filter((id) => held.has(id)).map((id) => ({ id, strength: 'source' }));
    } else {
      const feed = FEED_OF.get(r.source) ?? { lang: 'en' as const, topic: 'markets' as const };
      assets = matchStory(matcher, r.title, r.summary, feed);
    }
    if (assets.length === 0) continue;
    const link = canonicalLink(r.link);
    const id = `${r.source}:${hash(link)}`;
    if (items.some((i) => i.id === id)) continue;
    const words = titleWords(r.title);
    // A KAP filing sent twice within minutes (the same title for the same companies) is shown
    // once; other filings are each their own.
    if (
      r.disclosure &&
      items.some(
        (i) =>
          i.disclosure &&
          i.source === r.source &&
          r.publishedAt - i.publishedAt <= REPEAT_FILING_MS &&
          i.title === r.title &&
          i.assets.length === assets.length &&
          assets.every((a) => i.assets.some((x) => x.id === a.id)),
      )
    ) {
      continue;
    }
    // News stories from different feeds may be one story.
    const twin = r.disclosure
      ? undefined
      : items.find(
          (i) =>
            !i.disclosure &&
            i.source !== r.source &&
            r.publishedAt - i.publishedAt <= SAME_STORY_MS &&
            sameStory(i.words, words),
        );
    if (twin) {
      if (!twin.alsoIn?.includes(r.source)) twin.alsoIn = [...(twin.alsoIn ?? []), r.source];
      for (const a of assets) if (!twin.assets.some((x) => x.id === a.id)) twin.assets.push(a);
      continue;
    }
    const { assetIds: _ignored, ...rest } = r;
    items.push({ ...rest, link, id, assets, words });
  }
  return items.map(({ words: _w, ...item }) => item);
}
