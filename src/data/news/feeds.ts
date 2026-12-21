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
  { id: 'yahoo', what: 'ABD hisseleri ve fonları (sembol başına)' },
  { id: 'coindesk', what: 'Kripto' },
  { id: 'cointelegraph', what: 'Kripto' },
  { id: 'decrypt', what: 'Kripto' },
];
