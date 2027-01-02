import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from '@jest/globals';

import { migrate } from '../../db/migrations';
import { openNodeDriver } from '../../db/nodeDriver';
import { fakeHttp } from '../../market/__tests__/fakeHttp';
import { MarketError } from '../../market/types';
import { upsertAssets } from '../../repo/assets';
import { addToWatchlist } from '../../repo/market';
import { loadNews, markNewsRead } from '../../repo/news';
import { insertPortfolio } from '../../repo/portfolios';
import { heldNewsAssets, newsAssets, scanNews } from '../../service/news';
import { saveTransaction } from '../../service/transactions';
import { canonicalLink, collect, sameStory, titleWords } from '../collect';
import { disabledSources, inChosenLanguage, RSS_FEEDS } from '../feeds';
import { decodeEntities, parseFeed, parseFeedDate, plainText } from '../feed';
import { isRoutine, parseKap, parseKapDate } from '../kap';
import { cleanName, createMatcher, matchStory } from '../match';
import type { NewsAsset, RawNews } from '../types';
import { parseYahooNews } from '../yahoo';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');
const TR = { lang: 'tr', topic: 'markets' } as const;
const CRYPTO = { lang: 'en', topic: 'crypto' } as const;

/** Feeds and KAP lists recorded from the real sources on 21 Dec 2026, about 22:25 UTC. */
describe('reading feeds (recorded)', () => {
  it.each([
    ['bloomberght.xml', 50],
    ['aa-ekonomi.xml', 30],
    ['coindesk.xml', 15],
    ['cointelegraph.xml', 30],
    ['decrypt.xml', 35],
  ])('reads every entry of %s with a title, a link and a date', (file, count) => {
    const entries = parseFeed(fixture(file));
    expect(entries).toHaveLength(count);
    for (const e of entries) {
      expect(e.title.length).toBeGreaterThan(5);
      expect(e.title).not.toMatch(/<|&[a-z]+;|CDATA/);
      expect(e.link).toMatch(/^https:\/\//);
      expect(e.publishedAt).toBeGreaterThan(Date.UTC(2026, 10, 1));
      expect(e.publishedAt).toBeLessThan(Date.UTC(2026, 11, 22));
      expect(e.summary).not.toMatch(/<[a-z]/i);
    }
  });

  it('reads the first entries as the sources wrote them', () => {
    const [bht] = parseFeed(fixture('bloomberght.xml'));
    expect(bht.title).toBe("Resmi Gazete'de bugün (22.12.2026)");
    expect(bht.publishedAt).toBe(Date.UTC(2026, 11, 21, 21, 6, 50));
    const [aa] = parseFeed(fixture('aa-ekonomi.xml'));
    expect(aa.publishedAt).toBe(Date.UTC(2026, 11, 21, 17, 44, 6)); // 20:44:06 +0300
    const [cd] = parseFeed(fixture('coindesk.xml'));
    expect(cd.categories).toContain('Regulation');
  });

  it('reads dates in the formats feeds use', () => {
    expect(parseFeedDate('Mon, 21 Dec 2026 21:06:50 GMT')).toBe(Date.UTC(2026, 11, 21, 21, 6, 50));
    expect(parseFeedDate('Mon, 21 Dec 2026 20:44:06 +0300')).toBe(
      Date.UTC(2026, 11, 21, 17, 44, 6),
    );
    expect(parseFeedDate('21 Dec 26 09:00 EST')).toBe(Date.UTC(2026, 11, 21, 14, 0));
    expect(parseFeedDate('2026-12-21T10:00:00Z')).toBe(Date.UTC(2026, 11, 21, 10));
    expect(parseFeedDate('2026-12-21T13:00:00+03:00')).toBe(Date.UTC(2026, 11, 21, 10));
    expect(parseFeedDate('dün')).toBeNaN();
    expect(parseFeedDate('Mon, 21 Foo 2026 10:00:00 GMT')).toBeNaN();
  });

  it('reads an Atom feed, CDATA and entities', () => {
    const atom = `<feed><entry><title type="html">A &amp; B &#8217;s &lt;b&gt;deal&lt;/b&gt;</title>
      <link rel="self" href="https://x.test/self"/><link rel="alternate" href="https://x.test/a?utm_source=rss"/>
      <updated>2026-12-20T08:00:00Z</updated><summary><![CDATA[<p>Hello <b>world</b></p>]]></summary></entry></feed>`;
    const [e] = parseFeed(atom);
    expect(e.title).toBe('A & B ’s deal');
    expect(e.link).toBe('https://x.test/a?utm_source=rss');
    expect(e.summary).toBe('Hello world');
    expect(e.publishedAt).toBe(Date.UTC(2026, 11, 20, 8));
    expect(decodeEntities('&#x130;&quot;&unknown;')).toBe('İ"&unknown;');
    expect(plainText('&lt;p&gt;Escaped &amp;amp; text&lt;/p&gt;')).toBe('Escaped & text');
  });
});

describe('KAP disclosures (recorded)', () => {
  it('names the stock each disclosure is about, by its code', () => {
    const rows = parseKap(fixture('kap-companies.json'), 'company');
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.every((r) => r.assetIds!.every((id) => /^BIST:[A-Z0-9]+$/.test(id)))).toBe(true);
    expect(rows.every((r) => /^https:\/\/www\.kap\.org\.tr\/tr\/Bildirim\/\d+$/.test(r.link))).toBe(
      true,
    );
    const karsan = rows.find((r) => r.assetIds!.includes('BIST:KARSN'))!;
    expect(karsan).toMatchObject({ source: 'kap', disclosure: true, routine: true });
    expect(karsan.title).toBe(
      'Yurtdışı Borçlanma Aracı İhracına İlişkin Yönetim Kurulu Kararı ve İhraç Tavanı SPK Başvurusu',
    );
    expect(karsan.label).toBe('İhraç Tavanına İlişkin Bildirim');
    // A disclosure about several codes names all of them.
    expect(rows.some((r) => r.assetIds!.length > 1)).toBe(true);
  });

  it('reads Istanbul times and tells routine filings apart', () => {
    expect(parseKapDate('21.12.2026 22:20:10')).toBe(Date.UTC(2026, 11, 21, 19, 20, 10));
    expect(parseKapDate('2026-12-21')).toBeNaN();
    expect(isRoutine('Pay Bazında Devre Kesici Bildirimi')).toBe(false);
    expect(isRoutine('Özel Durum Açıklaması (Genel)')).toBe(false);
    expect(isRoutine('Haftalık Rapor')).toBe(true);
    expect(isRoutine('PORTFÖY DAĞILIM RAPORU')).toBe(true);
  });

  it('names the fund each fund disclosure is about', () => {
    const rows = parseKap(fixture('kap-funds.json'), 'fund');
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.every((r) => r.source === 'kapfund' && r.assetIds![0].startsWith('FUND:'))).toBe(
      true,
    );
    expect(rows.find((r) => r.assetIds![0] === 'FUND:FDC')!.title).toBe('İhraç Belgesi');
    expect(rows.filter((r) => r.routine).length).toBeGreaterThan(10); // portfolio reports, repos
  });
});

describe('Yahoo headlines', () => {
  // The shape of Yahoo's search answer (not recorded: Yahoo refused this machine with 429).
  const answer = JSON.stringify({
    news: [
      {
        title: 'Apple supplier signals strong demand',
        publisher: 'Reuters',
        link: 'https://finance.yahoo.com/news/apple-supplier-1.html',
        providerPublishTime: 1797850000,
        relatedTickers: ['AAPL', 'TSM'],
      },
      {
        title: 'Microsoft and OpenAI',
        publisher: 'Bloomberg',
        link: 'https://finance.yahoo.com/news/msft-2.html',
        providerPublishTime: 1797851000,
        relatedTickers: ['MSFT'],
      },
      { title: 'No time', link: 'https://x.test', relatedTickers: ['AAPL'] },
    ],
  });

  it('keeps only stories that name the symbol asked for', () => {
    expect(parseYahooNews(answer, 'AAPL')).toEqual([
      {
        source: 'yahoo',
        title: 'Apple supplier signals strong demand',
        link: 'https://finance.yahoo.com/news/apple-supplier-1.html',
        publishedAt: 1797850000000,
        summary: 'Reuters',
        assetIds: ['US:AAPL'],
        label: 'Reuters',
      },
    ]);
  });
});

const HOLDINGS: NewsAsset[] = [
  { id: 'BIST:THYAO', symbol: 'THYAO', name: 'Türk Hava Yolları', market: 'BIST' },
  { id: 'BIST:ASELS', symbol: 'ASELS', name: 'Aselsan', market: 'BIST' },
  { id: 'BIST:BIMAS', symbol: 'BIMAS', name: 'Bim Birleşik Mağazalar A.Ş', market: 'BIST' },
  { id: 'CRYPTO:BTC', symbol: 'BTC', name: 'Bitcoin', market: 'CRYPTO' },
  { id: 'CRYPTO:ETH', symbol: 'ETH', name: 'Ethereum', market: 'CRYPTO' },
  { id: 'CRYPTO:SOL', symbol: 'SOL', name: 'Solana', market: 'CRYPTO' },
  { id: 'CRYPTO:ONE', symbol: 'ONE', name: 'Harmony', market: 'CRYPTO' },
  { id: 'US:NVDA', symbol: 'NVDA', name: 'NVIDIA', market: 'US' },
  { id: 'US:AAPL', symbol: 'AAPL', name: 'Apple', market: 'US' },
  { id: 'FX:USDTRY', symbol: 'USD/TRY', name: 'Dolar/TL', market: 'FX' },
  { id: 'COMMODITY:GAU', symbol: 'GAU', name: 'Gram Altın', market: 'COMMODITY' },
];

describe('matching headlines to holdings', () => {
  const m = createMatcher(HOLDINGS);

  it('finds a company by its code, its name and the name people use', () => {
    expect(m.match("THY'nin yolcu sayısı kasımda arttı", TR)).toEqual(['BIST:THYAO']);
    expect(m.match('Türk Hava Yolları yeni uçak aldı', TR)).toEqual(['BIST:THYAO']);
    expect(m.match('Turkish Airlines orders jets', CRYPTO)).toEqual(['BIST:THYAO']);
    expect(m.match('THYAO ve ASELS günü yükselişle kapattı', TR)).toEqual([
      'BIST:THYAO',
      'BIST:ASELS',
    ]);
    expect(m.match("Aselsan'dan 120 milyon dolarlık sözleşme", TR)).toEqual(['BIST:ASELS']);
    expect(m.match('BİM yeni mağazalar açıyor', TR)).toEqual(['BIST:BIMAS']);
    expect(m.match('Bim Birleşik Mağazalar temettü dağıtacak', TR)).toEqual(['BIST:BIMAS']);
  });

  it('does not count lower-case words, parts of words or symbols in the wrong feed', () => {
    expect(m.match('thy yazısı küçük harfle', TR)).toEqual([]);
    expect(m.match('Aselsanlı mühendisler', TR)).toEqual([]); // no apostrophe: another word
    expect(m.match('aselsan küçük harfle', TR)).toEqual([]);
    expect(m.match('THYAO and ASELS', CRYPTO)).toEqual([]); // BIST codes count in Turkish feeds
    expect(m.match('SOL rallies 10%', TR)).toEqual([]); // a coin symbol counts in crypto feeds
    expect(m.match('SOL rallies 10%', CRYPTO)).toEqual(['CRYPTO:SOL']);
    expect(m.match('ONE more rate cut', CRYPTO)).toEqual([]); // an ordinary word in capitals
    expect(m.match('Harmony in the markets', CRYPTO)).toEqual([]); // an ordinary-word name
  });

  it('lets a longer name of something else win', () => {
    expect(m.match('Bitcoin Cash jumps 20%', CRYPTO)).toEqual([]);
    expect(m.match('Ethereum Classic upgrade', CRYPTO)).toEqual([]);
    expect(m.match('Bitcoin hits a new high', CRYPTO)).toEqual(['CRYPTO:BTC']);
    const bch = createMatcher([
      ...HOLDINGS,
      { id: 'CRYPTO:BCH', symbol: 'BCH', name: 'Bitcoin Cash', market: 'CRYPTO' },
    ]);
    expect(bch.match('Bitcoin Cash jumps 20%', CRYPTO)).toEqual(['CRYPTO:BCH']);
  });

  it('counts only the best-known coin names in general feeds', () => {
    expect(m.match('Strategy, Bitcoin almaktan vazgeçmiyor', TR)).toEqual(['CRYPTO:BTC']);
    expect(m.match('Solana ağında yoğunluk', TR)).toEqual(['CRYPTO:SOL']);
  });

  it('finds US companies by name everywhere and by ticker in crypto feeds', () => {
    expect(m.match('Apple yeni iPhone’u tanıttı', TR)).toEqual(['US:AAPL']);
    expect(m.match('Senate Panel Threatens to Compel Nvidia’s Board Chair', CRYPTO)).toEqual([
      'US:NVDA',
    ]);
    expect(m.match('NVDA falls 3%', CRYPTO)).toEqual(['US:NVDA']);
    expect(m.match('an apple a day', CRYPTO)).toEqual([]);
  });

  it('finds the dollar rate and gold by their Turkish words, not every amount in dollars', () => {
    expect(m.match('Dolar ve Euro kuru bugün ne kadar oldu?', TR)).toEqual(['FX:USDTRY']);
    expect(m.match('Dolar/TL güne yükselişle başladı', TR)).toEqual(['FX:USDTRY']);
    expect(m.match('Makine ihracatı 26 milyar dolara yükseldi', TR)).toEqual([]);
    expect(m.match('Altında yatay seyir', TR)).toEqual(['COMMODITY:GAU']);
    expect(m.match('Gram altın ne kadar oldu?', TR)).toEqual(['COMMODITY:GAU']);
    expect(m.match('Altınordu maçı', TR)).toEqual([]);
    expect(m.match('Gold climbs', CRYPTO)).toEqual([]);
  });

  it('tells a title match from a summary match', () => {
    expect(matchStory(m, 'Euro Bölgesi’nde güven arttı', 'Altın ve dolar yatay', TR)).toEqual([]);
    expect(matchStory(m, 'Piyasalarda gün sonu', 'Aselsan ve THY öne çıktı', TR)).toEqual([
      { id: 'BIST:ASELS', strength: 'summary' },
      { id: 'BIST:THYAO', strength: 'summary' },
    ]);
  });

  it('cleans listed names', () => {
    expect(cleanName('Bim Birleşik Mağazalar A.Ş')).toBe('Bim Birleşik Mağazalar');
    expect(cleanName('Alphabet (Google) A')).toBe('Alphabet');
    expect(cleanName('Gram (prev. Toncoin)')).toBe('Gram');
    expect(cleanName('Türk Hava Yolları A.O.')).toBe('Türk Hava Yolları');
    expect(cleanName('Apple Inc.')).toBe('Apple');
  });

  it('matches the recorded feeds as expected', () => {
    const found = new Map<string, string[]>();
    for (const feed of RSS_FEEDS) {
      const file = {
        bloomberght: 'bloomberght.xml',
        aa: 'aa-ekonomi.xml',
        cointelegraphtr: 'cointelegraph-tr.xml',
        coindesk: 'coindesk.xml',
        cointelegraph: 'cointelegraph.xml',
        decrypt: 'decrypt.xml',
      }[feed.id as string]!;
      for (const e of parseFeed(fixture(file))) {
        const ids = m.match(e.title, feed);
        if (ids.length) found.set(e.title, ids);
      }
    }
    expect(found.get('Bitmine reaches 5% of Ether supply despite $11B in paper losses')).toEqual([
      'CRYPTO:ETH',
    ]);
    expect(
      found.get('BlackRock, VanEck funds rank highest in Solana token risk assessment'),
    ).toEqual(['CRYPTO:SOL']);
    expect(
      found.get("Tom Lee's Bitmine Hits 5% of Ethereum Supply With Latest ETH Purchase"),
    ).toEqual(['CRYPTO:ETH']);
    expect(found.get('Strategy, Bitcoin almaktan vazgeçmiyor')).toEqual(['CRYPTO:BTC']);
    expect(found.get('Altında yatay seyir')).toEqual(['COMMODITY:GAU']);
    expect(
      found.get("Türkiye'nin 11 aylık makine ihracatı 26 milyar dolara yükseldi"),
    ).toBeUndefined();
    expect(found.get('Anthropic, 3D yeteneklerine sahip yeni modellerini piyasaya sürdü')).toBe(
      undefined,
    );
    // Every match names a held asset; nothing unrelated slipped in.
    const ids = new Set([...found.values()].flat());
    for (const id of ids) expect(HOLDINGS.some((h) => h.id === id)).toBe(true);
    expect(found.size).toBeGreaterThan(30);
  });
});

describe('collecting', () => {
  const m = createMatcher(HOLDINGS);
  const held = new Set(HOLDINGS.map((h) => h.id));
  const story = (source: RawNews['source'], title: string, at: number, link: string): RawNews => ({
    source,
    title,
    link,
    publishedAt: at,
  });

  it('folds the same story from two feeds into the first one', () => {
    const t = Date.UTC(2026, 11, 21, 10);
    const items = collect(
      [
        story(
          'decrypt',
          'Bitcoin Whale Moves $23 Million in BTC After 15 Years',
          t + 3_600_000,
          'https://d.test/1',
        ),
        story(
          'coindesk',
          'Bitcoin whale moves $23 million in BTC after 15 years of dormancy',
          t,
          'https://c.test/1?utm_source=rss',
        ),
        story('coindesk', 'An unrelated Ethereum story', t, 'https://c.test/2'),
        story('coindesk', 'Nothing held here', t, 'https://c.test/3'),
      ],
      m,
      held,
    );
    expect(items).toHaveLength(2);
    const whale = items.find((i) => i.title.startsWith('Bitcoin whale'))!;
    expect(whale.source).toBe('coindesk');
    expect(whale.alsoIn).toEqual(['decrypt']);
    expect(whale.link).toBe('https://c.test/1');
    expect(whale.assets).toEqual([{ id: 'CRYPTO:BTC', strength: 'title' }]);
  });

  it('keeps KAP disclosures for held stocks only', () => {
    const items = collect(
      [
        {
          ...story('kap', 'Yeni iş ilişkisi', 1, 'https://k.test/1'),
          assetIds: ['BIST:THYAO'],
          disclosure: true,
        },
        {
          ...story('kap', 'Yeni iş ilişkisi', 1, 'https://k.test/2'),
          assetIds: ['BIST:XYZ'],
          disclosure: true,
        },
      ],
      m,
      held,
    );
    expect(items.map((i) => i.assets)).toEqual([[{ id: 'BIST:THYAO', strength: 'source' }]]);
    // The same filing sent twice within minutes is shown once; a later one of its kind is not.
    const kap = (link: string, at: number): RawNews => ({
      ...story('kap', 'Yurtdışı Piyasalara Tahvil İhracı SPK Onayı', at, link),
      assetIds: ['BIST:THYAO'],
      disclosure: true,
    });
    const twice = collect(
      [
        kap('https://k.test/a', 0),
        kap('https://k.test/b', 60_000),
        kap('https://k.test/c', 86_400_000),
      ],
      m,
      held,
    );
    expect(twice.map((i) => i.link)).toEqual(['https://k.test/a', 'https://k.test/c']);
  });

  it('compares titles by their words', () => {
    expect(
      sameStory(
        titleWords('Bitcoin falls toward $45K as Iran vows'),
        titleWords('Bitcoin falls toward $45K as Iran vows to break blockade'),
      ),
    ).toBe(true);
    expect(sameStory(titleWords('Bitcoin falls'), titleWords('Bitcoin falls'))).toBe(false); // too short to tell
    expect(canonicalLink('https://x.test/a/?utm_medium=rss&id=3#top')).toBe(
      'https://x.test/a?id=3',
    );
  });
});

describe('the news scan', () => {
  const now = Date.parse('2026-12-21T22:30:00Z');

  async function setup() {
    const db = openNodeDriver();
    await migrate(db);
    await db.run('DELETE FROM watchlist'); // the starter list; watched ones are tested below
    await insertPortfolio(db, {
      id: 'main',
      name: 'Ana Portföy',
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: '2026-01-01T00:00:00Z',
    });
    await upsertAssets(
      db,
      [
        {
          id: 'BIST:KARSN',
          symbol: 'KARSN',
          name: 'Karsan Otomotiv',
          market: 'BIST',
          currency: 'TRY',
        },
        {
          id: 'BIST:THYAO',
          symbol: 'THYAO',
          name: 'Türk Hava Yolları',
          market: 'BIST',
          currency: 'TRY',
        },
        { id: 'CRYPTO:BTC', symbol: 'BTC', name: 'Bitcoin', market: 'CRYPTO', currency: 'USD' },
        { id: 'CRYPTO:ETH', symbol: 'ETH', name: 'Ethereum', market: 'CRYPTO', currency: 'USD' },
        {
          id: 'COMMODITY:GAU',
          symbol: 'GAU',
          name: 'Gram Altın',
          market: 'COMMODITY',
          currency: 'TRY',
        },
      ],
      '2026-01-01T00:00:00Z',
    );
    const save = (t: Parameters<typeof saveTransaction>[2]) =>
      saveTransaction(db, 'main', t, { now: new Date('2026-06-01T00:00:00Z') });
    await save({ id: '', type: 'DEPOSIT', ts: '2026-01-05T07:00:00Z', amount: '900000' });
    for (const assetId of [
      'BIST:KARSN',
      'BIST:THYAO',
      'CRYPTO:BTC',
      'CRYPTO:ETH',
      'COMMODITY:GAU',
    ]) {
      await save({
        id: '',
        type: 'BUY',
        ts: '2026-01-06T08:00:00Z',
        assetId,
        quantity: '10',
        price: '10',
        fee: '0',
        ...(assetId.startsWith('CRYPTO') ? { fxRate: '35' } : {}),
      });
    }
    // Sold out: no longer held, so no news for it.
    await save({
      id: '',
      type: 'SELL',
      ts: '2026-02-06T08:00:00Z',
      assetId: 'BIST:THYAO',
      quantity: '10',
      price: '12',
      fee: '0',
    });
    return db;
  }

  const routes = (): Parameters<typeof fakeHttp>[0] => [
    [/bloomberght/, fixture('bloomberght.xml')],
    [/aa\.com\.tr/, fixture('aa-ekonomi.xml')],
    [/coindesk/, fixture('coindesk.xml')],
    [/tr\.cointelegraph\.com/, fixture('cointelegraph-tr.xml')],
    [/cointelegraph/, fixture('cointelegraph.xml')],
    [/decrypt/, new MarketError('timeout', 'Zaman aşımı: decrypt.co')],
    [/kap\.org\.tr.*members/, fixture('kap-companies.json')],
  ];

  it('looks for the held assets only', async () => {
    const db = await setup();
    expect((await heldNewsAssets(db)).map((a) => a.id).sort()).toEqual([
      'BIST:KARSN',
      'COMMODITY:GAU',
      'CRYPTO:BTC',
      'CRYPTO:ETH',
    ]);
  });

  it('stores the matched headlines once, keeps going past a failing source, and keeps read marks', async () => {
    const db = await setup();
    const http = fakeHttp(routes());
    const first = await scanNews(db, http, { now });
    expect(first.held).toBe(4);
    expect(first.failed).toEqual([{ source: 'decrypt', error: 'Zaman aşımı: decrypt.co' }]);
    expect(first.added.length).toBeGreaterThan(10);
    // KAP was asked for the last week (no earlier scan); in Istanbul it is already 22 Dec.
    expect(http.calls.find((c) => c.includes('kap.org.tr'))).toContain(
      '"fromDate":"2026-12-16","toDate":"2026-12-22"',
    );
    expect(http.calls.some((c) => c.includes('funds'))).toBe(false); // no fund held

    const all = await loadNews(db, { routine: true });
    expect(all).toHaveLength(first.added.length);
    const karsan = all.find((n) => n.assets.some((a) => a.id === 'BIST:KARSN'))!;
    expect(karsan).toMatchObject({ source: 'kap', disclosure: true, routine: true });
    // Routine filings are left out unless asked for.
    expect((await loadNews(db)).some((n) => n.id === karsan.id)).toBe(false);
    expect(
      (await loadNews(db, { assetId: 'CRYPTO:ETH' })).every((n) =>
        n.assets.some((a) => a.id === 'CRYPTO:ETH'),
      ),
    ).toBe(true);
    expect(all.some((n) => n.assets.some((a) => a.id === 'BIST:THYAO'))).toBe(false);

    await markNewsRead(db, [all[0].id]);
    const again = await scanNews(db, fakeHttp(routes()), { now: now + 3_600_000, lastScan: now });
    expect(again.added).toEqual([]);
    expect((await loadNews(db, { routine: true }))[0].read).toBe(true);
  });

  it('folds a story into one another feed stored in an earlier scan', async () => {
    const db = await setup();
    const feed = (title: string, link: string) =>
      `<rss><channel><item><title>${title}</title><link>${link}</link><pubDate>Mon, 21 Dec 2026 20:00:00 GMT</pubDate></item></channel></rss>`;
    const empty = '<rss><channel></channel></rss>';
    const only = (re: RegExp, body: string): Parameters<typeof fakeHttp>[0] => [
      [re, body],
      [/https/, empty],
      [/kap/, '[]'],
    ];
    await scanNews(
      db,
      fakeHttp(
        only(
          /coindesk/,
          feed(
            'Ethereum foundation finds a devastating attack on signatures',
            'https://c.test/eth',
          ),
        ),
      ),
      { now },
    );
    const r = await scanNews(
      db,
      fakeHttp(
        only(
          /\/\/cointelegraph\.com/,
          feed('Ethereum Foundation finds devastating attack on signatures', 'https://ct.test/eth'),
        ),
      ),
      { now },
    );
    expect(r.added).toEqual([]);
    const [item] = await loadNews(db);
    expect(item).toMatchObject({ source: 'coindesk', alsoIn: ['cointelegraph'] });
  });

  it('asks nothing when nothing is held or watched', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await db.run('DELETE FROM watchlist');
    const http = fakeHttp([]);
    expect(await scanNews(db, http, { now })).toEqual({
      added: [],
      failed: [],
      held: 0,
      sources: 0,
    });
    expect(http.calls).toEqual([]);
  });

  it('looks for the watched instruments too, after the holdings', async () => {
    const db = await setup();
    await addToWatchlist(db, 'CRYPTO:SOL');
    await addToWatchlist(db, 'BIST:KARSN'); // held as well: once
    await addToWatchlist(db, 'BIST:THYAO'); // sold, but watched
    const assets = await newsAssets(db);
    expect(assets.map((a) => a.id).slice(-2)).toEqual(['CRYPTO:SOL', 'BIST:THYAO']);
    expect(assets.filter((a) => a.id === 'BIST:KARSN')).toHaveLength(1);
    expect(assets.find((a) => a.id === 'CRYPTO:SOL')?.name).toBe('Solana');
  });
});

describe('stories that only look alike', () => {
  it('are kept apart when their figures differ', () => {
    const a = titleWords('THY Kasım ayında 6,5 milyon yolcu taşıdı');
    const b = titleWords('THY Aralık ayında 7,1 milyon yolcu taşıdı');
    expect(sameStory(a, b)).toBe(false);
    // The same figure told twice is still one story.
    expect(sameStory(a, titleWords('THY Kasım ayında 6,5 milyon yolcu taşıdı: rekor'))).toBe(true);
  });

  it('a prize named "golden" is not gold', () => {
    const m = createMatcher([
      { id: 'COMMODITY:GAU', symbol: 'GAU', name: 'Gram Altın', market: 'commodity' },
    ]);
    expect(m.match('Altın Portakal Film Festivali başladı', TR)).toEqual([]);
    expect(m.match('Filmi Altın Küre ödülünü kazandı', TR)).toEqual([]);
    expect(m.match('Gram altın fiyatı yükseldi', TR)).toEqual(['COMMODITY:GAU']);
  });
});

describe('news in Turkish', () => {
  const TR_CRYPTO = { lang: 'tr', topic: 'crypto' } as const;

  it('reads the Turkish crypto feed (recorded 2 Jan 2027)', () => {
    const entries = parseFeed(fixture('cointelegraph-tr.xml'));
    expect(entries).toHaveLength(30);
    for (const e of entries) {
      expect(e.title).not.toMatch(/<|&[a-z]+;|CDATA/);
      expect(e.link).toMatch(/^https:\/\/cointelegraph-tr\.com\//);
      expect(e.publishedAt).toBeGreaterThan(Date.UTC(2026, 11, 1));
    }
    expect(entries[0].title).toBe('Bugün kriptoda yaşananlar');
  });

  it('does not take "digital gold" for gold', () => {
    const matcher = createMatcher([
      {
        id: 'COMMODITY:GAU',
        symbol: 'GAU',
        name: 'Gram Altın',
        market: 'COMMODITY',
      },
    ]);
    expect(matcher.match('Bitcoin dijital altın olma iddiasını koruyor', TR_CRYPTO)).toEqual([]);
    expect(matcher.match('Altın yükselirken Bitcoin geriledi', TR_CRYPTO)).toEqual([
      'COMMODITY:GAU',
    ]);
  });

  it('tells "under" (altında, altını çiz) from gold', () => {
    const matcher = createMatcher([
      { id: 'COMMODITY:GAU', symbol: 'GAU', name: 'Gram Altın', market: 'COMMODITY' },
    ]);
    const gold = (title: string) => matcher.match(title, TR).length > 0;
    for (const title of [
      'Çin, sistemlerin kontrol altında tutulmasını isteyen bir yasa önerdi',
      'Bitcoin 51.000 doların altına indi',
      'Enflasyon beklentinin altından geldi',
      '500 milyon doların risk altındaki kısmı',
      'Bakan mücadelenin altını çizdi',
    ]) {
      expect([title, gold(title)]).toEqual([title, false]);
    }
    for (const title of [
      'Altında yatay seyir',
      'Gram altında yeni rekor',
      'Piyasalar: Altından güçlü çıkış',
      'Yatırımcı altına hücum etti, ons altın yükseldi',
      'Merkez bankaları altını biriktiriyor',
    ]) {
      expect([title, gold(title)]).toEqual([title, true]);
    }
  });

  it('hides headlines already stored from other languages', () => {
    const items = [{ source: 'coindesk' as const }, { source: 'kap' as const }];
    expect(inChosenLanguage(items, false)).toEqual([{ source: 'kap' }]);
    expect(inChosenLanguage(items, true)).toEqual(items);
  });

  it('leaves sources in other languages out unless asked for', () => {
    const off = disabledSources({ newsDisabled: ['aa'], newsForeign: false });
    expect([...off].sort()).toEqual(['aa', 'coindesk', 'cointelegraph', 'decrypt', 'yahoo']);
    expect([...disabledSources({ newsDisabled: ['aa'], newsForeign: true })]).toEqual(['aa']);
    // Every feed that is on by default is a Turkish one.
    const all = disabledSources({ newsDisabled: [], newsForeign: false });
    expect(RSS_FEEDS.filter((f) => !all.has(f.id)).map((f) => f.lang)).toEqual(['tr', 'tr', 'tr']);
  });
});
