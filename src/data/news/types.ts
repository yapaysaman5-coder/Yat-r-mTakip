/**
 * News about the person's holdings (docs/03-TEKNIK-MIMARI.md §15). Headlines only: the title,
 * where it was published, when, and a link to read it at the source. The text of an article is
 * never copied into the app.
 */

export type NewsSourceId =
  | 'kap'
  | 'kapfund'
  | 'bloomberght'
  | 'aa'
  | 'cointelegraphtr'
  | 'yahoo'
  | 'coindesk'
  | 'cointelegraph'
  | 'decrypt'
  | 'sample';

/** A headline as a source gives it, before it is matched to holdings. */
export interface RawNews {
  source: NewsSourceId;
  title: string;
  link: string;
  /** Epoch ms. */
  publishedAt: number;
  /** A short plain-text summary when the source gives one (used for matching only). */
  summary?: string;
  /** Asset ids the source itself names (KAP stock or fund codes, Yahoo's tickers). */
  assetIds?: string[];
  /** An official disclosure (KAP), not a news story. */
  disclosure?: boolean;
  /** A routine filing (a weekly report, a repo contract): hidden unless asked for. */
  routine?: boolean;
  /** The kind of filing (KAP's subject), shown under the title. */
  label?: string;
}

/** How sure the match is: named by the source, named in the title, or only in the summary. */
export type MatchStrength = 'source' | 'title' | 'summary';

export interface NewsItem extends Omit<RawNews, 'assetIds'> {
  /** Stable id: the source and a hash of the link. */
  id: string;
  /** The holdings it is about, strongest match first. */
  assets: { id: string; strength: MatchStrength }[];
  /** Other sources that ran the same story (folded into this one). */
  alsoIn?: NewsSourceId[];
  read?: boolean;
}

/** A holding as the matcher sees it. */
export interface NewsAsset {
  id: string;
  symbol: string;
  name: string;
  market: string;
}
