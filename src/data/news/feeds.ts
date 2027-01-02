import type { NewsSourceId } from './types';

/**
 * The news sources (docs/03-TEKNIK-MIMARI.md §15.1). RSS feeds are matched to holdings by
 * name and symbol; KAP and Yahoo name the holding themselves.
 *
 * `lang` decides which words count: Turkish feeds also match Turkish words for a currency or
 * gold ("dolar", "altın"); a symbol written in capitals counts only where the feed's subject
 * makes it safe (crypto symbols in crypto feeds, BIST codes in Turkish ones).
 */
export interface NewsFeed {
  id: NewsSourceId;
  name: string;
  url: string;
  lang: 'tr' | 'en';
  topic: 'markets' | 'crypto';
}

export const RSS_FEEDS: readonly NewsFeed[] = [
  {
    id: 'bloomberght',
    name: 'Bloomberg HT',
    url: 'https://www.bloomberght.com/rss',
    lang: 'tr',
    topic: 'markets',
  },
  {
    id: 'aa',
    name: 'AA Ekonomi',
    url: 'https://www.aa.com.tr/tr/rss/default?cat=ekonomi',
    lang: 'tr',
    topic: 'markets',
  },
  {
    id: 'cointelegraphtr',
    name: 'Cointelegraph Türkçe',
    // Redirects to cointelegraph-tr.com, the Turkish site.
    url: 'https://tr.cointelegraph.com/rss',
    lang: 'tr',
    topic: 'crypto',
  },
  {
    id: 'coindesk',
    name: 'CoinDesk',
    url: 'https://www.coindesk.com/arc/outboundfeeds/rss/',
    lang: 'en',
    topic: 'crypto',
  },
  {
    id: 'cointelegraph',
    name: 'Cointelegraph',
    url: 'https://cointelegraph.com/rss',
    lang: 'en',
    topic: 'crypto',
  },
  { id: 'decrypt', name: 'Decrypt', url: 'https://decrypt.co/feed', lang: 'en', topic: 'crypto' },
];

export const NEWS_SOURCE_NAME: Record<NewsSourceId, string> = {
  kap: 'KAP',
  kapfund: 'KAP (fon)',
  bloomberght: 'Bloomberg HT',
  aa: 'AA',
  cointelegraphtr: 'Cointelegraph Türkçe',
  yahoo: 'Yahoo Finance',
  coindesk: 'CoinDesk',
  cointelegraph: 'Cointelegraph',
  decrypt: 'Decrypt',
  sample: 'Örnek',
};

/** What each source is for, on the settings screen. */
export const NEWS_SOURCES: { id: NewsSourceId; what: string }[] = [
  { id: 'kap', what: 'BIST şirketlerinin resmi bildirimleri (hisse koduyla, kesin)' },
  { id: 'kapfund', what: 'Yatırım ve emeklilik fonlarının bildirimleri (fon koduyla)' },
  { id: 'bloomberght', what: 'Türkiye ve dünya piyasaları' },
  { id: 'aa', what: 'Ekonomi haberleri' },
  { id: 'cointelegraphtr', what: 'Kripto' },
  { id: 'yahoo', what: 'ABD hisseleri ve fonları (sembol başına)' },
  { id: 'coindesk', what: 'Kripto' },
  { id: 'cointelegraph', what: 'Kripto' },
  { id: 'decrypt', what: 'Kripto' },
];

/** Sources that write in English: off unless the person asks for them. */
export const FOREIGN_SOURCES: readonly NewsSourceId[] = [
  'yahoo',
  'coindesk',
  'cointelegraph',
  'decrypt',
];

/** The sources not to read: the ones turned off, and the English ones unless asked for. */
export function disabledSources(s: {
  newsDisabled: readonly NewsSourceId[];
  newsForeign: boolean;
}): Set<NewsSourceId> {
  return new Set([...s.newsDisabled, ...(s.newsForeign ? [] : FOREIGN_SOURCES)]);
}

/** Stored headlines to show: English ones read earlier go when they are no longer asked for. */
export function inChosenLanguage<T extends { source: NewsSourceId }>(
  items: readonly T[],
  foreign: boolean,
): T[] {
  return items.filter((n) => foreign || !FOREIGN_SOURCES.includes(n.source));
}
