/**
 * A small RSS 2.0 / Atom reader: titles, links, dates and summaries, nothing more. Written by
 * hand (no XML library) because the feeds are simple and the app should not carry a parser it
 * barely uses; anything it cannot read is skipped, never guessed.
 */

export interface FeedEntry {
  title: string;
  link: string;
  /** Epoch ms; NaN when the entry has no readable date. */
  publishedAt: number;
  summary: string;
  categories: string[];
}

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  ndash: '–',
  mdash: '—',
  hellip: '…',
};

/** Decodes the entities XML and HTML feeds use (named, decimal and hex). */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === '#') {
      const n =
        code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : whole;
    }
    return NAMED[code.toLowerCase()] ?? whole;
  });
}

/** Text content: CDATA unwrapped, tags removed, entities decoded, white space folded. */
export function plainText(raw: string): string {
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_, inner: string) => inner);
  // Escaped HTML inside the text (a description written as &lt;p&gt;…) is decoded, then stripped.
  if (!/<[a-z!/]/i.test(s) && /&lt;/.test(s)) s = decodeEntities(s);
  s = s
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(s).replace(/\s+/g, ' ').trim();
}

function tag(block: string, names: readonly string[]): string | null {
  for (const name of names) {
    const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i');
    const m = re.exec(block);
    if (m) return m[1];
  }
  return null;
}

function tags(block: string, name: string): string[] {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
  return [...block.matchAll(re)].map((m) => plainText(m[1])).filter(Boolean);
}

/** An Atom link: the `alternate` one (or the first without a rel). */
function atomLink(block: string): string | null {
  let first: string | null = null;
  for (const m of block.matchAll(/<link\b([^>]*?)\/?>/gi)) {
    const attrs = m[1];
    const href = /\bhref\s*=\s*"([^"]+)"|\bhref\s*=\s*'([^']+)'/i.exec(attrs);
    if (!href) continue;
    const url = decodeEntities(href[1] ?? href[2]);
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(attrs)?.[1];
    if (!rel || rel === 'alternate') return url;
    first ??= url;
  }
  return first;
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};
const ZONES: Record<string, number> = {
  GMT: 0,
  UT: 0,
  UTC: 0,
  Z: 0,
  EST: -5,
  EDT: -4,
  CST: -6,
  CDT: -5,
  PST: -8,
  PDT: -7,
};

/**
 * A feed date: RFC 822 ("Mon, 21 Dec 2026 21:06:50 GMT", "… +0300") or ISO 8601 (Atom). Parsed
 * by hand: phones' JavaScript engines read only some of these formats. NaN when unreadable.
 */
export function parseFeedDate(text: string | null | undefined): number {
  const s = (text ?? '').trim();
  if (!s) return NaN;
  const rfc =
    /^(?:[A-Za-z]{3},?\s+)?(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{4}|[A-Z]{1,4})?$/.exec(
      s,
    );
  if (rfc) {
    const month = MONTHS[rfc[2].toLowerCase()];
    if (month === undefined) return NaN;
    let year = Number(rfc[3]);
    if (year < 100) year += 2000;
    const utc = Date.UTC(
      year,
      month,
      Number(rfc[1]),
      Number(rfc[4]),
      Number(rfc[5]),
      Number(rfc[6] ?? 0),
    );
    const zone = rfc[7] ?? 'GMT';
    let offsetMin: number;
    if (/^[+-]\d{4}$/.test(zone)) {
      const sign = zone[0] === '-' ? -1 : 1;
      offsetMin = sign * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3)));
    } else if (zone in ZONES) offsetMin = ZONES[zone] * 60;
    else return NaN;
    return utc - offsetMin * 60_000;
  }
  const iso =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?\s*(Z|[+-]\d{2}:?\d{2})?$/.exec(
      s,
    );
  if (iso) {
    const utc = Date.UTC(
      Number(iso[1]),
      Number(iso[2]) - 1,
      Number(iso[3]),
      Number(iso[4] ?? 0),
      Number(iso[5] ?? 0),
      Number(iso[6] ?? 0),
    );
    const zone = iso[7] ?? 'Z';
    if (zone === 'Z') return utc;
    const sign = zone[0] === '-' ? -1 : 1;
    const digits = zone.slice(1).replace(':', '');
    return utc - sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2))) * 60_000;
  }
  return NaN;
}

/** The entries of an RSS 2.0 or Atom feed, in the feed's order. */
export function parseFeed(xml: string): FeedEntry[] {
  const out: FeedEntry[] = [];
  const atom = !/<item[\s>]/i.test(xml) && /<entry[\s>]/i.test(xml);
  const re = atom ? /<entry\b[^>]*>([\s\S]*?)<\/entry>/gi : /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  for (const m of xml.matchAll(re)) {
    const block = m[1];
    const title = plainText(tag(block, ['title']) ?? '');
    const linkText = atom ? null : plainText(tag(block, ['link']) ?? '');
    const guid = plainText(tag(block, ['guid', 'id']) ?? '');
    const link = linkText || atomLink(block) || (/^https?:\/\//.test(guid) ? guid : '');
    if (!title || !/^https?:\/\//.test(link)) continue;
    const date = tag(block, ['pubDate', 'published', 'updated', 'dc:date']);
    const summary = plainText(tag(block, ['description', 'summary', 'content']) ?? '');
    out.push({
      title,
      link,
      publishedAt: parseFeedDate(date ? plainText(date) : null),
      summary: summary.length > 400 ? `${summary.slice(0, 400)}…` : summary,
      categories: tags(block, 'category'),
    });
  }
  return out;
}
