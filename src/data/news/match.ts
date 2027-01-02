import cryptoCatalog from '../market/catalog/crypto.json';
import type { NewsFeed } from './feeds';
import type { MatchStrength, NewsAsset } from './types';

/**
 * Which holdings a headline is about (docs/03-TEKNIK-MIMARI.md §15.2).
 *
 * A holding is looked for by its symbol and its name, plus the names people use for it
 * ("THY", "Erdemir", "Ripple"). The rules lean towards missing a story rather than showing a
 * wrong one:
 * - A symbol counts only in capitals, as a whole word, and only where the feed's subject makes
 *   it safe: BIST codes in Turkish feeds, coin and US tickers in crypto feeds (US ones also come
 *   per symbol from Yahoo). Two-letter symbols and symbols that are ordinary words never count.
 * - A name counts as a whole word in any letter case; a one-word name must start with a capital
 *   (Turkish titles capitalise names only), and one that is an ordinary word ("Quant", "Rain")
 *   does not count at all. A Turkish suffix after an apostrophe is fine ("Aselsan'ın").
 * - A longer name of something else wins: "Bitcoin Cash" is not news about Bitcoin.
 * - Coin names count in crypto feeds; in general feeds only the best-known ones do.
 * - Currencies and gold count by their Turkish words in Turkish feeds ("dolar", "altın").
 */

const WORD = /[0-9A-Za-zÇĞİÖŞÜÂÎÛçğıöşüâîû]/;
const isWord = (c: string | undefined) => c !== undefined && WORD.test(c);

/** Turkish-aware lower case that keeps every character's position. */
export const lowerTr = (s: string) => s.replace(/I/g, 'ı').replace(/İ/g, 'i').toLowerCase();

/** Capitals that are ordinary words, or too short to mean one thing. */
// prettier-ignore
const COMMON_SYMBOLS = new Set([
  'AI', 'ALL', 'AND', 'ARE', 'BIG', 'CAN', 'CAR', 'CAT', 'CEO', 'DOG', 'ETF', 'FOR', 'FED',
  'GAS', 'GDP', 'HOT', 'IPO', 'KEY', 'LOW', 'NEW', 'NOT', 'NOW', 'ONE', 'OUT', 'SEC', 'SUN',
  'THE', 'TOP', 'USA', 'USD', 'WIN', 'CPI', 'API', 'NFT', 'DAO', 'DEX', 'CEX', 'TVL', 'IMF',
  'ECB', 'AB', 'ABD', 'TL', 'TCMB', 'BIST', 'SPK', 'KAP', 'BDDK', 'TÜİK', 'TUIK', 'NEAR', 'GOLD',
  'OPEN', 'REAL', 'MOVE', 'LIVE', 'SAFE', 'TRUE', 'PLAY', 'MASK', 'SAND', 'DASH', 'WAVE', 'ACE',
  'ARK', 'ONT', 'MAGIC', 'RAIN', 'STORY', 'FLOW', 'GALA', 'BONE',
]);

/** One-word names that are ordinary words: they never count on their own. */
// prettier-ignore
const COMMON_NAMES = new Set(
  [
    'rain', 'quant', 'canton', 'aster', 'mantle', 'near', 'optimism', 'stacks', 'flow', 'gala',
    'render', 'maker', 'sonic', 'story', 'graph', 'dash', 'ocean', 'origin', 'sand', 'mask',
    'magic', 'echo', 'aurora', 'harmony', 'waves', 'visa', 'target', 'oracle', 'block', 'bitway',
    'global', 'world', 'united', 'gram', 'dai', 'pump', 'meta', 'enpara', 'anadolu', 'ege', 'türk',
    'garanti', 'koza', 'doğan', 'gold', 'dollar', 'euro',
  ].map(lowerTr),
);

/** Names people use besides the listed one. */
export const ALIASES: Record<string, readonly string[]> = {
  'BIST:THYAO': ['THY', 'Türk Hava Yolları', 'Turkish Airlines'],
  'BIST:BIMAS': ['BİM'],
  'BIST:EREGL': ['Erdemir', 'Ereğli Demir Çelik'],
  'BIST:KRDMD': ['Kardemir'],
  'BIST:GARAN': ['Garanti BBVA', 'Garanti Bankası'],
  'BIST:AKBNK': ['Akbank'],
  'BIST:YKBNK': ['Yapı Kredi'],
  'BIST:ISCTR': ['İş Bankası', 'İşbank'],
  'BIST:HALKB': ['Halkbank', 'Halk Bankası'],
  'BIST:VAKBN': ['VakıfBank', 'Vakıfbank'],
  'BIST:SAHOL': ['Sabancı Holding'],
  'BIST:KCHOL': ['Koç Holding'],
  'BIST:TCELL': ['Turkcell'],
  'BIST:TTKOM': ['Türk Telekom'],
  'BIST:FROTO': ['Ford Otosan'],
  'BIST:TOASO': ['Tofaş'],
  'BIST:PGSUS': ['Pegasus'],
  'BIST:ARCLK': ['Arçelik'],
  'BIST:SISE': ['Şişecam'],
  'BIST:PETKM': ['Petkim'],
  'BIST:TUPRS': ['Tüpraş'],
  'BIST:ASELS': ['Aselsan'],
  'BIST:ENKAI': ['Enka İnşaat'],
  'BIST:KOZAL': ['Koza Altın'],
  'BIST:HEKTS': ['Hektaş'],
  'BIST:MGROS': ['Migros'],
  'BIST:ULKER': ['Ülker'],
  'BIST:AEFES': ['Anadolu Efes'],
  'BIST:CCOLA': ['Coca-Cola İçecek'],
  'BIST:TAVHL': ['TAV Havalimanları'],
  'BIST:DOAS': ['Doğuş Otomotiv'],
  'BIST:ASTOR': ['Astor Enerji'],
  'BIST:TKFEN': ['Tekfen'],
  'BIST:OTKAR': ['Otokar'],
  'BIST:VESTL': ['Vestel'],
  'US:GOOGL': ['Alphabet', 'Google'],
  'US:GOOG': ['Alphabet', 'Google'],
  'US:META': ['Meta Platforms', 'Facebook'],
  'US:BRK-B': ['Berkshire Hathaway'],
  'US:NVDA': ['Nvidia'],
  'US:V': ['Visa Inc'],
  'CRYPTO:BTC': ['Bitcoin'],
  'CRYPTO:ETH': ['Ethereum', 'Ether'],
  'CRYPTO:XRP': ['Ripple'],
  'CRYPTO:DOGE': ['Dogecoin'],
  'CRYPTO:BNB': ['BNB Chain'],
  'CRYPTO:GRAM': ['Toncoin'],
};

/** Coin names that count in general (not crypto) feeds too. */
// prettier-ignore
const WELL_KNOWN_COINS = new Set([
  'bitcoin', 'ethereum', 'ether', 'solana', 'ripple', 'dogecoin', 'cardano', 'tether',
  'litecoin',
]);

/** Turkish words for a currency or metal (Turkish feeds only). */
const TURKISH_WORDS: Record<string, readonly string[]> = {
  // The rate, not every amount in dollars ("26 milyar dolara yükseldi" is not about the rate).
  'FX:USDTRY': ['Dolar/TL', 'dolar kuru', 'döviz kuru', 'döviz fiyatları', 'Dolar ve Euro'],
  'FX:EURTRY': [
    'Euro/TL',
    'euro kuru',
    'avro kuru',
    'döviz kuru',
    'döviz fiyatları',
    'Dolar ve Euro',
  ],
  'COMMODITY:GAU': ['altın'],
  'COMMODITY:XAG': ['gümüş'],
};

/**
 * Suffixes a Turkish common noun takes without an apostrophe ("altında", "altının",
 * "kurundaki"): after a word, only these may follow.
 */
const TURKISH_SUFFIX =
  /^(?:lar|ler)?(?:ı|i|u|ü|a|e|ya|ye|yı|yi|ın|in|un|ün|nın|nin|nun|nün|da|de|ta|te|dan|den|tan|ten|la|le|yla|yle|na|ne|ndan|nden|nda|nde)?(?:ki)?$/;

/** A holding's listed name without legal suffixes, share classes and notes in brackets. */
export function cleanName(name: string): string {
  return name
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b(T\.?\s?)?A\.?\s?[ŞO]\.?(?=\s|$)/g, ' ')
    .replace(/\b(Inc|Corp|Corporation|Co|Ltd|plc|Holdings|N\.V|S\.A)\.?(?=\s|$|,)/gi, ' ')
    .replace(/,/g, ' ')
    .replace(/\s+[A-C]$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

type TermKind = 'symbol' | 'name' | 'word';

interface Term {
  text: string;
  /** Lower-cased text for names and words. */
  key: string;
  kind: TermKind;
  /** null: a blocker (a longer name of something not held). */
  assetId: string | null;
  /** A one-word name: must start with a capital in the text. */
  capital: boolean;
  /** Where the term counts. */
  feeds: 'all' | 'crypto' | 'tr' | 'markets';
}

function termsFor(a: NewsAsset): Term[] {
  const out: Term[] = [];
  const market = a.market.toUpperCase();
  const symbolFeeds: Term['feeds'] =
    market === 'BIST' ? 'tr' : market === 'CRYPTO' || market === 'US' ? 'crypto' : 'all';
  const addSymbol = (s: string) => {
    if (s.length < 3 || COMMON_SYMBOLS.has(s) || !/^[A-Z0-9]+$/.test(s)) return;
    if (market !== 'BIST' && market !== 'CRYPTO' && market !== 'US') return;
    out.push({
      text: s,
      key: s,
      kind: 'symbol',
      assetId: a.id,
      capital: false,
      feeds: symbolFeeds,
    });
  };
  const addName = (n: string) => {
    const text = n.trim();
    if (text.length < 3) return;
    // A name in capitals that is only letters (BNB, XRP): a symbol.
    if (/^[A-Z0-9]{2,6}$/.test(text)) return addSymbol(text);
    const key = lowerTr(text);
    const single = !/\s/.test(text);
    if (single && COMMON_NAMES.has(key)) return;
    let feeds: Term['feeds'] = 'all';
    if (market === 'CRYPTO' && single && !WELL_KNOWN_COINS.has(key)) feeds = 'crypto';
    if (!out.some((t) => t.key === key)) {
      out.push({ text, key, kind: 'name', assetId: a.id, capital: single, feeds });
    }
  };
  addSymbol(a.symbol.toUpperCase());
  if (a.name && a.name !== a.symbol) addName(cleanName(a.name));
  for (const alias of ALIASES[a.id] ?? []) addName(alias);
  for (const w of TURKISH_WORDS[a.id] ?? []) {
    out.push({
      text: w,
      key: lowerTr(w),
      kind: 'word',
      assetId: a.id,
      capital: false,
      feeds: 'tr',
    });
  }
  return out;
}

type CryptoRow = [symbol: string, name: string, coingeckoId: string, binancePair: string | null];

/** Longer coin names than a held one: "Bitcoin Cash" blocks "Bitcoin". */
function blockers(held: readonly Term[]): Term[] {
  const names = (cryptoCatalog as CryptoRow[]).map((r) => cleanName(r[1]));
  names.push('Bitcoin SV', 'Ethereum Classic', 'Tether Gold', 'Bitcoin ETF');
  const out: Term[] = [];
  for (const n of names) {
    const key = lowerTr(n);
    if (!/\s/.test(n) || held.some((t) => t.key === key)) continue;
    if (!held.some((t) => t.kind === 'name' && key.includes(t.key) && key !== t.key)) continue;
    out.push({ text: n, key, kind: 'name', assetId: null, capital: false, feeds: 'all' });
  }
  return out;
}

/**
 * "altında", "altına", "altından" and "altını çizmek" are mostly "under" and "underline", not
 * gold ("kontrol altında"). They count as gold only where "under" cannot be meant: at the start
 * of a sentence, or after a word that names a kind of gold.
 */
const UNDER_FORM = /^(?:a|da|dan|daki)$/;
const BEFORE_GOLD = /(?:^|[.!?:;|–—]|(?:^|\s)(?:gram|ons|çeyrek|yarım|spot|fiziki))\s*["'“‘]?\s*$/;

function meansUnder(lower: string, start: number, end: number): boolean {
  let k = end;
  while (isWord(lower[k])) k++;
  const suffix = lower.slice(end, k);
  if (suffix === 'ı' && lower.slice(k).startsWith(' çiz')) return true;
  return UNDER_FORM.test(suffix) && !BEFORE_GOLD.test(lower.slice(0, start));
}

interface Hit {
  term: Term;
  start: number;
  end: number;
}

function find(term: Term, text: string, lower: string): Hit[] {
  const hay = term.kind === 'symbol' ? text : lower;
  const hits: Hit[] = [];
  let from = 0;
  for (;;) {
    const i = hay.indexOf(term.key, from);
    if (i < 0) break;
    from = i + 1;
    const end = i + term.key.length;
    if (isWord(hay[i - 1])) continue;
    if (isWord(hay[end])) {
      // A common Turkish noun may carry a suffix; anything else must end here.
      if (term.kind !== 'word') continue;
      let k = end;
      while (isWord(hay[k])) k++;
      if (!TURKISH_SUFFIX.test(hay.slice(end, k))) continue;
    }
    if (term.key === 'altın' && meansUnder(hay, i, end)) continue;
    if (term.capital && text[i] !== text[i].toUpperCase()) continue;
    hits.push({ term, start: i, end });
  }
  return hits;
}

const applies = (t: Term, feed: Pick<NewsFeed, 'lang' | 'topic'>) =>
  t.feeds === 'all' ||
  (t.feeds === 'crypto' && feed.topic === 'crypto') ||
  (t.feeds === 'tr' && feed.lang === 'tr') ||
  (t.feeds === 'markets' && feed.topic === 'markets');

export interface Matcher {
  /** Holdings named in the text, each once. */
  match(text: string, feed: Pick<NewsFeed, 'lang' | 'topic'>): string[];
}

/** "Golden" prizes and sayings: not the metal. */
const NOT_GOLD = [
  'Altın Portakal',
  'Altın Küre',
  'Altın Palmiye',
  'Altın Top',
  'Altın Ayakkabı',
  'Altın Kelebek',
  'Altın Koza',
  'altın madalya',
  'altın çağ',
  // What Bitcoin is called.
  'dijital altın',
];

export function createMatcher(assets: readonly NewsAsset[]): Matcher {
  const held = assets.flatMap(termsFor);
  const prizes: Term[] = held.some((t) => t.key === 'altın')
    ? NOT_GOLD.map((text) => ({
        text,
        key: lowerTr(text),
        kind: 'word' as const,
        assetId: null,
        capital: false,
        feeds: 'all' as const,
      }))
    : [];
  const all = [...held, ...blockers(held), ...prizes];
  return {
    match(text, feed) {
      if (!text) return [];
      const lower = lowerTr(text);
      const hits = all
        .filter((t) => applies(t, feed))
        .flatMap((t) => find(t, text, lower))
        .sort((a, b) => a.start - b.start);
      const found: string[] = [];
      for (const h of hits) {
        if (!h.term.assetId || found.includes(h.term.assetId)) continue;
        // Inside a longer name of something else (held or not): that one is meant.
        const covered = hits.some(
          (o) =>
            o !== h &&
            o.term.assetId !== h.term.assetId &&
            o.start <= h.start &&
            o.end >= h.end &&
            o.end - o.start > h.end - h.start,
        );
        if (!covered) found.push(h.term.assetId);
      }
      return found;
    },
  };
}

/** Title first, then the summary: how sure each match is. */
const TITLE_ONLY = /^(?:FX|COMMODITY):/;

export function matchStory(
  matcher: Matcher,
  title: string,
  summary: string | undefined,
  feed: Pick<NewsFeed, 'lang' | 'topic'>,
): { id: string; strength: MatchStrength }[] {
  const inTitle = matcher.match(title, feed);
  // Gold and the dollar come up in passing in many summaries (a day's market wrap); they count
  // only in the title.
  const inSummary = summary
    ? matcher.match(summary, feed).filter((id) => !inTitle.includes(id) && !TITLE_ONLY.test(id))
    : [];
  return [
    ...inTitle.map((id) => ({ id, strength: 'title' as const })),
    ...inSummary.map((id) => ({ id, strength: 'summary' as const })),
  ];
}
