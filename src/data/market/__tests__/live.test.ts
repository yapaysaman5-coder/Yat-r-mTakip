/**
 * Live check against the real sources. Skipped unless LIVE=1 (network access needed):
 *   LIVE=1 NODE_USE_ENV_PROXY=1 npx jest src/data/market/__tests__/live.test.ts
 * Prints what each source returned, for the test report.
 */
import { describe, expect, it } from '@jest/globals';

import { addDays, trDay } from '@/domain';

import { createHttp } from '../http';
import { clearPinnedSources, instrumentFor, pinSources } from '../instruments';
import { binance } from '../providers/binance';
import { fetchBytes, frenchFactors } from '../providers/french';
import { tefas, tefasFunds } from '../providers/tefas';
import { coingecko } from '../providers/coingecko';
import { gate } from '../providers/gate';
import { kucoin } from '../providers/kucoin';
import { mexc } from '../providers/mexc';
import { clearVenues, discoverVenues, venuesFor } from '../venues';
import { isyatirim } from '../providers/isyatirim';
import { tcmb } from '../providers/tcmb';
import { tcmbCpi } from '../providers/tcmbCpi';
import { yahoo } from '../providers/yahoo';
import { lookupCoins } from '../lookup';
import { MarketRouter } from '../router';
import { PriceStream, streamablePairs, type SocketLike, type StreamPrice } from '../stream';
import { migrate } from '../../db/migrations';
import { openNodeDriver } from '../../db/nodeDriver';
import { upsertAssets } from '../../repo/assets';
import { insertPortfolio } from '../../repo/portfolios';
import { loadNews } from '../../repo/news';
import { loadPortfolioData } from '../../service/load';
import { scanNews } from '../../service/news';
import { marketNeeds, refreshQuotes, storeStreamPrices, syncHistory } from '../../service/market';
import { ensureAsset } from '../../service/trade';
import { saveTransaction } from '../../service/transactions';
import { buildAnalysis } from '../../view/analysisView';
import { buildPortfolioView } from '../../view/portfolioView';

const live = process.env.LIVE === '1' ? describe : describe.skip;

live('real sources', () => {
  it('reads hourly bars and daily OHLC for the full-screen candles', async () => {
    const router = new MarketRouter({ yahoo, binance, coingecko }, createHttp(fetch, 20_000));
    for (const id of ['CRYPTO:BTC', 'BIST:THYAO']) {
      const inst = instrumentFor(id)!;
      const from = Date.now() - 30 * 86_400_000;
      const { bars, source } = await router.bars(inst, 'week', from);
      const last = bars.at(-1);
      const days = (
        await router.history(inst, trDay(addDays(trDay(Date.now()), -10)), trDay(Date.now()))
      ).closes;
      const wick = days.filter(
        (d) => d.high !== undefined && d.low !== undefined && d.high > d.low,
      );
      console.log(
        `${id}: ${bars.length} saatlik çubuk (${source}), son A/Y/D/K ${last?.open}/${last?.high}/${last?.low}/${last?.close}; ${days.length} gün, ${wick.length} fitilli`,
      );
      expect(bars.length).toBeGreaterThan(50);
      expect(wick.length).toBeGreaterThan(0);
    }
  }, 120_000);

  it('gives a coin only CoinGecko lists hourly bars, 4-hour candles and day ranges', async () => {
    const router = new MarketRouter({ coingecko }, createHttp(fetch, 20_000));
    const coin = {
      ...instrumentFor('CRYPTO:BTC')!,
      id: 'CRYPTO:LOFI',
      symbol: 'LOFI',
      sources: [{ source: 'coingecko' as const, ref: 'lofi-2' }],
    };
    const { bars, four } = await router.bars(coin, 'week', Date.now() - 30 * 86_400_000);
    const days = (
      await router.history(coin, trDay(addDays(trDay(Date.now()), -10)), trDay(Date.now()))
    ).closes;
    const ranged = days.filter((d) => d.high !== undefined && d.low! < d.high);
    console.log(
      `LOFI: ${bars.length} saatlik, ${four?.length ?? 0} dört saatlik (son ${JSON.stringify(four?.at(-1))}); ${days.length} gün, ${ranged.length} aralıklı`,
    );
    expect(bars.length).toBeGreaterThan(500);
    expect(four!.length).toBeGreaterThan(150);
    expect(ranged.length).toBeGreaterThan(5);
  }, 120_000);

  it('finds the exchanges for a coin Binance does not list and prices it from them', async () => {
    const http = createHttp(fetch, 20_000);
    clearVenues();
    pinSources([{ id: 'CRYPTO:LOFI', name: 'LOFI', providerSymbol: 'coingecko:lofi-2' }]);
    await discoverVenues(['lofi-2'], http, null);
    const venues = venuesFor('lofi-2');
    const coin = instrumentFor('CRYPTO:LOFI')!;
    const router = new MarketRouter({ kucoin, gate, mexc, coingecko }, http);
    const q = (await router.quotes([coin])).quotes.get('CRYPTO:LOFI');
    const { bars, source } = await router.bars(coin, 'week', Date.now() - 7 * 86_400_000);
    const today = trDay(Date.now());
    const h = await router.history(coin, addDays(today, -120), today);
    const ranged = h.closes.filter((d) => d.high !== undefined && d.low! < d.high);
    const wicks = bars.filter((b) => b.high > Math.max(b.open, b.close)).length;
    console.log(
      [
        `LOFI borsaları: ${venues.map((v) => `${v.source} ${v.ref} ${Math.round(v.volumeUsd)} USD`).join(', ')}`,
        `fiyat ${q?.price} (${q?.source}); ${bars.length} saatlik mum (${source}), fitilli ${wicks}`,
        `${h.closes.length} gün (${h.source}), ${ranged.length} aralıklı, ilk ${h.closes[0]?.date}`,
      ].join('\n'),
    );
    expect(venues.length).toBeGreaterThan(0);
    expect(coin.sources[0].source).toBe(venues[0].source);
    expect(q?.price).toBeGreaterThan(0);
    expect(bars.length).toBeGreaterThan(150);
    expect(h.closes.length).toBeGreaterThan(100);
    expect(ranged.length).toBeGreaterThan(80);
    clearPinnedSources();
    clearVenues();
  }, 120_000);

  it('prices the watchlist and downloads history', async () => {
    const router = new MarketRouter(
      { yahoo, binance, coingecko, isyatirim, tcmb, tcmbcpi: tcmbCpi },
      createHttp(fetch, 20_000),
    );
    const ids = [
      'BIST:THYAO',
      'BIST:ASELS',
      'INDEX:XU100',
      'FX:USDTRY',
      'FX:EURTRY',
      'COMMODITY:GAU',
      'CRYPTO:BTC',
      'CRYPTO:ETH',
      'CRYPTO:AVAX',
      'US:AAPL',
      'INDEX:SPX',
    ];
    const r = await router.quotes(ids.map((id) => instrumentFor(id)!));
    const lines = ids.map((id) => {
      const q = r.quotes.get(id);
      return q
        ? `${id.padEnd(15)} ${q.price.toFixed(4).padStart(14)} önceki ${q.prevClose?.toFixed(4) ?? '—'} · ${q.source}${q.endOfDay ? ' (gün sonu)' : ''}`
        : `${id.padEnd(15)} ✗ ${r.failed.get(id)}`;
    });
    const today = trDay(Date.now());
    const hist: string[] = [];
    for (const id of ['BIST:THYAO', 'INDEX:XU100', 'FX:USDTRY', 'COMMODITY:GAU', 'CRYPTO:BTC']) {
      try {
        const h = await router.history(instrumentFor(id)!, addDays(today, -400), today);
        hist.push(
          `${id.padEnd(15)} ${h.closes.length} gün (${h.closes[0]?.date} → ${h.closes.at(-1)?.date}) · ${h.source}`,
        );
      } catch (e) {
        hist.push(`${id.padEnd(15)} ✗ ${(e as Error).message}`);
      }
    }
    console.log(
      [
        'CANLI FİYATLAR',
        ...lines,
        '',
        'GEÇMİŞ (400 gün)',
        ...hist,
        '',
        JSON.stringify(router.status()),
      ].join('\n'),
    );
    expect(r.quotes.get('CRYPTO:BTC')?.price).toBeGreaterThan(1000);
    expect(r.quotes.get('FX:USDTRY')?.price).toBeGreaterThan(1);
    expect(r.quotes.get('BIST:THYAO')?.price).toBeGreaterThan(1);
  }, 120_000);

  it('runs the phone’s whole flow on real prices', async () => {
    const router = new MarketRouter(
      { yahoo, binance, coingecko, isyatirim, tcmb, tcmbcpi: tcmbCpi },
      createHttp(fetch, 20_000),
    );
    const db = openNodeDriver();
    await migrate(db);
    const now = new Date();
    await insertPortfolio(db, {
      id: 'main',
      name: 'Ana Portföy',
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: now.toISOString(),
    });
    await upsertAssets(
      db,
      [
        { id: 'BIST:THYAO', symbol: 'THYAO', market: 'BIST', currency: 'TRY' },
        { id: 'US:AAPL', symbol: 'AAPL', market: 'US', currency: 'USD' },
        { id: 'CRYPTO:BTC', symbol: 'BTC', market: 'CRYPTO', currency: 'USD' },
      ],
      now.toISOString(),
    );
    const save = (t: Parameters<typeof saveTransaction>[2]) =>
      saveTransaction(db, 'main', t, { now });
    await save({ id: '', type: 'DEPOSIT', ts: '2026-01-05T07:00:00Z', amount: '500000' });
    await save({
      id: '',
      type: 'BUY',
      ts: '2026-01-06T08:00:00Z',
      assetId: 'BIST:THYAO',
      quantity: '500',
      price: '280',
      fee: '28',
    });
    await save({
      id: '',
      type: 'BUY',
      ts: '2026-02-10T16:00:00Z',
      assetId: 'US:AAPL',
      quantity: '50',
      price: '250',
      fee: '1',
      fxRate: '43.5',
    });
    await save({
      id: '',
      type: 'BUY',
      ts: '2026-03-02T20:00:00Z',
      assetId: 'CRYPTO:BTC',
      quantity: '0.5',
      price: '90000',
      fee: '45',
      fxRate: '43.9',
    });

    const t0 = Date.now();
    const needs = await marketNeeds(db, now);
    const sync = await syncHistory(db, router, needs, { now });
    const t1 = Date.now();
    const live = needs.live.map((id) => needs.instruments.get(id)!);
    const quotes = await refreshQuotes(db, router, live, { now });
    const t2 = Date.now();
    const view = buildPortfolioView((await loadPortfolioData(db, 'main', { now }))!);
    const analysis = buildAnalysis(view);
    const lines = [
      'UÇTAN UCA (gerçek fiyatlarla)',
      `geçmiş: ${sync.synced.length} enstrüman indirildi, ${sync.failed.size} hata, ${t1 - t0} ms`,
      `canlı: ${quotes.quotes.size} fiyat, ${quotes.failed.size} hata, ${t2 - t1} ms`,
      ...view.holdings.map(
        (h) =>
          `${h.symbol.padEnd(6)} ${h.quantity} × ${h.price.toFixed(2)} ${h.currency} = ₺${h.valueTRY.toFixed(2)} (bugün ₺${h.dailyChangeTRY.toFixed(2)}) · ${h.quote?.source}`,
      ),
      `toplam ₺${view.summary.totalValue.toFixed(2)} · net K/Z ₺${view.summary.netPnl.toFixed(2)} · bugün ₺${view.summary.dailyChange.toFixed(2)}`,
      `seri: ${view.series.dates.length} gün, son değer ₺${view.series.values.at(-1)?.toFixed(2)}`,
      `TWR ${(analysis.metrics!.twr * 100).toFixed(2)}% · XIRR ${((analysis.metrics!.xirr ?? 0) * 100).toFixed(2)}% · Alpha ${((analysis.metrics!.alpha ?? 0) * 100).toFixed(2)}% · β ${analysis.metrics!.beta?.toFixed(2)}`,
      'Ya Olsaydı (bugünkü değer):',
      ...analysis.series.map((s) => `  ${s.name.padEnd(14)} ₺${s.values.at(-1)!.toFixed(0)}`),
    ];
    console.log(lines.join('\n'));
    expect(view.holdings).toHaveLength(3);
    expect(view.series.values.at(-1)).toBeCloseTo(view.summary.totalValue, 4);
    expect(analysis.series.length).toBeGreaterThan(5);

    // The live socket, as on the phone: the coins among the live instruments.
    const pairs = streamablePairs(live);
    expect([...pairs.values()]).toEqual(['CRYPTO:BTC', 'CRYPTO:ETH']); // held + watchlist
    const last = new Map<string, { price: number; time: number }>();
    const stream = new PriceStream({
      connect: (url) => new WebSocket(url) as unknown as SocketLike,
      onPrices: (ps) => ps.forEach((p) => last.set(pairs.get(p.pair)!, p)),
    });
    stream.watch(pairs.keys());
    for (let i = 0; i < 75 && last.size < 2; i++) await new Promise((r) => setTimeout(r, 200));
    stream.stop();
    const polled = view.holdings.find((h) => h.symbol === 'BTC')!;
    await storeStreamPrices(db, live, last, { now: new Date() });
    const after = buildPortfolioView((await loadPortfolioData(db, 'main', { now: new Date() }))!);
    const btc = after.holdings.find((h) => h.symbol === 'BTC')!;
    console.log(
      `akış: BTC ${polled.price} → ${btc.price} USD (gün başı ${btc.prevClose}), toplam ₺${after.summary.totalValue.toFixed(2)}`,
    );
    expect(btc.price).toBe(last.get('CRYPTO:BTC')!.price);
    expect(btc.prevClose).toBe(polled.prevClose); // the day's reference is kept
    expect(after.series.values.at(-1)).toBeCloseTo(after.summary.totalValue, 4);
  }, 180_000);

  it('receives crypto prices over the stream', async () => {
    const got: StreamPrice[] = [];
    const statuses: string[] = [];
    const stream = new PriceStream({
      connect: (url) => new WebSocket(url) as unknown as SocketLike,
      onPrices: (p) => got.push(...p),
      onStatus: (s) => statuses.push(s),
    });
    stream.watch(['BTCUSDT', 'ETHUSDT']);
    const started = Date.now();
    while (new Set(got.map((p) => p.pair)).size < 2 && Date.now() - started < 15_000)
      await new Promise((r) => setTimeout(r, 200));
    stream.stop();
    console.log('stream', statuses.join(' → '), got.slice(0, 3));
    expect(statuses).toContain('open');
    expect(new Set(got.map((p) => p.pair))).toEqual(new Set(['BTCUSDT', 'ETHUSDT']));
    expect(got.every((p) => p.price > 0 && Math.abs(p.time - Date.now()) < 60_000)).toBe(true);
  }, 20_000);

  it('finds a coin outside the catalog and prices it from CoinGecko', async () => {
    const http = createHttp(fetch, 20_000);
    const found = await lookupCoins('bob', http);
    const first = found.candidates[0];
    console.log(
      'arama "bob":',
      found.reached,
      found.candidates.map((c) => `${c.source}:${c.ref} #${c.rank ?? '-'} $${c.priceUSD}`),
    );
    expect(found.reached.coingecko).toBe(true);
    expect(first.source).toBe('coingecko');

    const db = openNodeDriver();
    await migrate(db);
    const now = new Date();
    await insertPortfolio(db, {
      id: 'main',
      name: 'Ana Portföy',
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: now.toISOString(),
    });
    await ensureAsset(db, {
      id: first.assetId,
      symbol: first.symbol,
      name: first.name,
      market: 'CRYPTO',
      currency: 'USD',
      providerSymbol: `coingecko:${first.ref}`,
    });
    const day = addDays(trDay(now), -20);
    await saveTransaction(
      db,
      'main',
      { id: '', type: 'DEPOSIT', ts: `${day}T07:00:00Z`, amount: '1000' },
      { now },
    );
    await saveTransaction(
      db,
      'main',
      {
        id: '',
        type: 'BUY',
        ts: `${day}T08:00:00Z`,
        assetId: first.assetId,
        quantity: '1000',
        price: String(first.priceUSD ?? 1),
        fxRate: '42',
      },
      { now },
    );
    const router = new MarketRouter(
      { yahoo, binance, coingecko, isyatirim, tcmb, tcmbcpi: tcmbCpi },
      http,
    );
    const needs = await marketNeeds(db, now);
    const sync = await syncHistory(db, router, needs, { now });
    const live = await refreshQuotes(
      db,
      router,
      needs.live.map((id) => needs.instruments.get(id)!),
      { now },
    );
    console.log('canlı:', [...live.quotes.keys()], [...live.failed]);
    const view = buildPortfolioView((await loadPortfolioData(db, 'main', { now }))!);
    const h = view.holdings.find((x) => x.assetId === first.assetId)!;
    console.log(
      `${h.symbol} (${h.name}): ${h.price} USD, kaynak ${h.quote?.source}, fiyatsız: ${h.stale}, geçmiş ${sync.failed.get(first.assetId) ?? 'tamam'}, seri ${view.series.dates.length} gün`,
    );
    expect(h.stale).toBe(false);
    expect(h.quote?.source).toBe('coingecko');
    expect(sync.failed.has(first.assetId)).toBe(false);
  }, 60_000);
  it('downloads the Fama–French factors from the French data library', async () => {
    const rows = await frenchFactors(fetchBytes, addDays(trDay(new Date()), -400));
    console.log(
      `Fama–French: ${rows.length} gün, ${rows[0]?.date} – ${rows.at(-1)?.date}`,
      rows.at(-1),
    );
    expect(rows.length).toBeGreaterThan(200);
    expect(Math.abs(rows.at(-1)!.values['Mkt-RF'])).toBeLessThan(0.2);
  }, 60_000);
  it('lists TEFAS funds and prices a pension fund', async () => {
    const http = createHttp(fetch, 30_000);
    const [yat, emk] = await Promise.all([tefasFunds(http, 'YAT'), tefasFunds(http, 'EMK')]);
    console.log(`TEFAS: ${yat.length} yatırım fonu, ${emk.length} emeklilik fonu`);
    expect(yat.length).toBeGreaterThan(500);
    expect(emk.length).toBeGreaterThan(150);
    const code = emk.find((f) => f.returns.y1 !== null)!.code;
    const q = await tefas.quotes([code], http);
    const h = await tefas.history(code, addDays(trDay(new Date()), -400), trDay(new Date()), http);
    console.log(`TEFAS ${code}: ${q.get(code)?.price} · ${h.closes.length} gün`);
    expect(q.get(code)!.price).toBeGreaterThan(0);
    expect(h.closes.length).toBeGreaterThan(200);
  }, 90_000);
  it('finds news about a portfolio in KAP and the news feeds', async () => {
    const db = openNodeDriver();
    await migrate(db);
    await insertPortfolio(db, {
      id: 'p',
      name: 'Ana',
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: '2026-01-01T00:00:00Z',
    });
    const held = [
      ['BIST:THYAO', 'THYAO', 'Türk Hava Yolları', 'BIST', 'TRY'],
      ['BIST:ASELS', 'ASELS', 'Aselsan', 'BIST', 'TRY'],
      ['BIST:GARAN', 'GARAN', 'Garanti BBVA', 'BIST', 'TRY'],
      ['CRYPTO:BTC', 'BTC', 'Bitcoin', 'CRYPTO', 'USD'],
      ['CRYPTO:ETH', 'ETH', 'Ethereum', 'CRYPTO', 'USD'],
      ['US:NVDA', 'NVDA', 'NVIDIA', 'US', 'USD'],
      ['COMMODITY:GAU', 'GAU', 'Gram Altın', 'COMMODITY', 'TRY'],
    ] as const;
    await upsertAssets(
      db,
      held.map(([id, symbol, name, market, currency]) => ({ id, symbol, name, market, currency })),
      '2026-01-01T00:00:00Z',
    );
    await saveTransaction(db, 'p', {
      id: '',
      type: 'DEPOSIT',
      ts: '2026-01-02T08:00:00Z',
      amount: '1000000',
    });
    for (const [assetId, , , market] of held) {
      await saveTransaction(db, 'p', {
        id: '',
        type: 'BUY',
        ts: '2026-01-05T08:00:00Z',
        assetId,
        quantity: '1',
        price: '10',
        fee: '0',
        ...(market === 'CRYPTO' || market === 'US' ? { fxRate: '35' } : {}),
      });
    }
    const report = await scanNews(db, createHttp(fetch, 30_000));
    const items = await loadNews(db, { routine: true });
    console.log(
      `Haberler: ${report.added.length} yeni, okunamayan: ${report.failed.map((f) => `${f.source} (${f.error})`).join(', ') || 'yok'}`,
    );
    const bySource = new Map<string, number>();
    for (const n of items) bySource.set(n.source, (bySource.get(n.source) ?? 0) + 1);
    console.log('Kaynağa göre:', Object.fromEntries(bySource));
    for (const n of [
      ...items.filter((n) => n.disclosure),
      ...items.filter((n) => !n.disclosure),
    ].slice(0, 30)) {
      console.log(
        `${new Date(n.publishedAt).toISOString().slice(5, 16)} ${n.source.padEnd(13)} ${n.assets.map((a) => `${a.id}/${a.strength}`).join(',')} · ${n.title.slice(0, 90)}`,
      );
    }
    expect(report.failed.filter((f) => f.source !== 'yahoo')).toEqual([]);
    expect(items.length).toBeGreaterThan(0);
  }, 120_000);
});
