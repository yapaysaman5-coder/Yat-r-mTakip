import { parseJson } from '../market/http';
import type { Http } from '../market/types';
import type { RawNews } from './types';

/**
 * Yahoo Finance headlines for one US stock or fund, from its search endpoint (the per-symbol
 * RSS feed is gone: HTTP 404 on 21 Dec 2026). Each story lists the tickers it is about; a story
 * is kept only when it names the symbol asked for, so a search that drifts to other companies
 * adds nothing.
 */
interface YahooStory {
  title?: string;
  publisher?: string;
  link?: string;
  providerPublishTime?: number;
  relatedTickers?: string[];
}

export function parseYahooNews(text: string, symbol: string): RawNews[] {
  const data = parseJson<{ news?: YahooStory[] }>(text, 'Yahoo');
  const out: RawNews[] = [];
  for (const n of Array.isArray(data.news) ? data.news : []) {
    if (!n.title || !n.link || !/^https?:\/\//.test(n.link) || !n.providerPublishTime) continue;
    const tickers = (n.relatedTickers ?? []).map((t) => t.toUpperCase());
    if (!tickers.includes(symbol.toUpperCase())) continue;
    out.push({
      source: 'yahoo',
      title: n.title.trim(),
      link: n.link,
      publishedAt: n.providerPublishTime * 1000,
      summary: n.publisher,
      // Only the symbol asked for: the other tickers may be companies the person does not hold.
      assetIds: [`US:${symbol.toUpperCase()}`],
      label: n.publisher,
    });
  }
  return out;
}

export async function fetchYahooNews(http: Http, symbol: string): Promise<RawNews[]> {
  const q = encodeURIComponent(symbol);
  return parseYahooNews(
    await http(
      `https://query2.finance.yahoo.com/v1/finance/search?q=${q}&quotesCount=0&newsCount=10&enableFuzzyQuery=false`,
      { timeoutMs: 12_000 },
    ),
    symbol,
  );
}
