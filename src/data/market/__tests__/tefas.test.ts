import { describe, expect, it } from '@jest/globals';

import { clearFundCatalog, fundCatalog, FUND_CATALOG_KEY, searchFunds } from '../funds';
import { instrumentFor } from '../instruments';
import {
  fundTitle,
  parseFundList,
  parseFundPrices,
  periodFor,
  tefas,
  TEFAS_API,
} from '../providers/tefas';
import { MarketError } from '../types';
import { fakeHttp, fixture } from './fakeHttp';

const EMK = fixture('tefas-emk-list.json');
const YAT = fixture('tefas-yat-list.json');
const AE2 = fixture('tefas-ae2-1m.json');

describe('TEFAS fund list', () => {
  it('reads codes, categories, risk values and returns as ratios', () => {
    const funds = parseFundList(EMK, 'EMK');
    expect(funds.length).toBe(24);
    const gold = funds.find((f) => f.code === 'EAE')!;
    expect(gold).toMatchObject({
      type: 'EMK',
      category: 'Altın Fonu',
      risk: 6,
      onTefas: true,
    });
    expect(gold.name).toMatch(/^Agesa Hayat Ve Emeklilik A\.Ş\. Altın Emeklilik/);
    expect(gold.returns.y1).toBeCloseTo(0.033028, 6);
    expect(funds.every((f) => f.risk === null || (f.risk >= 1 && f.risk <= 7))).toBe(true);
    expect(parseFundList(YAT, 'YAT').every((f) => f.type === 'YAT')).toBe(true);
  });

  it('reports TEFAS errors and odd answers', () => {
    expect(() =>
      parseFundList('{"errorCode":null,"errorMessage":"Sistem Hatası!!","resultList":null}', 'EMK'),
    ).toThrow(/Sistem Hatası/);
    expect(() => parseFundList('<html>', 'EMK')).toThrow(MarketError);
  });

  it('writes names for reading, keeping abbreviations', () => {
    expect(
      fundTitle('AGESA HAYAT VE EMEKLİLİK A.Ş. OKS DENGELİ DEĞİŞKEN EMEKLİLİK YATIRIM FONU'),
    ).toBe('Agesa Hayat Ve Emeklilik A.Ş. OKS Dengeli Değişken Emeklilik Yatırım Fonu');
  });
});

describe('TEFAS prices', () => {
  it('reads one price a day, oldest first, with the category rank', () => {
    const p = parseFundPrices(AE2, 'AE2');
    expect(p.closes.length).toBe(23);
    expect(p.closes.at(-1)).toEqual({ date: '2026-12-18', close: 0.387341 });
    expect(p.closes[0].date < p.closes[1].date).toBe(true);
    expect(p.rank).toEqual({ place: 16, of: 24 });
  });

  it('says not found for an unknown code', () => {
    expect(() =>
      parseFundPrices('{"errorCode":null,"errorMessage":null,"resultList":[]}', 'ZZZ'),
    ).toThrow(expect.objectContaining({ kind: 'not_found' }));
  });

  it('asks for the shortest look-back TEFAS accepts', () => {
    expect(periodFor('2026-12-10', '2026-12-20')).toBe(1);
    expect(periodFor('2026-10-01', '2026-12-20')).toBe(3);
    expect(periodFor('2026-06-01', '2026-12-20')).toBe(12);
    expect(periodFor('2026-01-01', '2026-12-20')).toBe(12);
    expect(periodFor('2025-12-01', '2026-12-20')).toBe(36);
    expect(periodFor('2023-01-01', '2026-12-20')).toBe(60);
    expect(periodFor('2010-01-01', '2026-12-20')).toBe(60);
  });

  it('serves quotes and history through the source interface', async () => {
    const http = fakeHttp([[/fonFiyatBilgiGetir/, AE2]]);
    const q = await tefas.quotes(['AE2'], http);
    expect(q.get('AE2')).toMatchObject({ price: 0.387341, endOfDay: true });
    expect(q.get('AE2')!.prevClose).toBeGreaterThan(0);
    expect(http.calls[0]).toBe(
      `${TEFAS_API}/fonFiyatBilgiGetir {"fonKodu":"AE2","dil":"TR","periyod":1}`,
    );
    const h = await tefas.history('AE2', '2026-12-01', '2026-12-31', http);
    expect(h.closes.every((c) => c.date >= '2026-12-01')).toBe(true);
    expect(h.closes.length).toBeGreaterThan(5);
  });

  it('prices FUND assets in lira from TEFAS', () => {
    expect(instrumentFor('FUND:AE2', 'Agesa Borçlanma')).toMatchObject({
      market: 'FUND',
      currency: 'TRY',
      sources: [{ source: 'tefas', ref: 'AE2' }],
    });
  });
});

describe('fund catalog and search', () => {
  const memoryStorage = () => {
    const m = new Map<string, string>();
    return {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
      m,
    };
  };

  it('downloads both fund types once a day and keeps a copy for offline use', async () => {
    clearFundCatalog();
    const storage = memoryStorage();
    const http = fakeHttp([
      [/"fonTipi":"EMK"/, EMK],
      [/"fonTipi":"YAT"/, YAT],
    ]);
    const now = Date.parse('2026-12-20T10:00:00Z');
    const c = await fundCatalog({ http, storage, now });
    expect(c.funds.length).toBe(34);
    expect(http.calls).toHaveLength(2);
    expect(storage.m.has(FUND_CATALOG_KEY)).toBe(true);
    // Later the same day: no request.
    await fundCatalog({ http, storage, now: now + 3_600_000 });
    expect(http.calls).toHaveLength(2);
    // Next day offline: the stored copy.
    clearFundCatalog();
    const offline = fakeHttp([]);
    const old = await fundCatalog({ http: offline, storage, now: now + 2 * 86_400_000 });
    expect(old.funds.length).toBe(34);
    // Nothing stored and offline: an error.
    clearFundCatalog();
    await expect(
      fundCatalog({ http: offline, storage: memoryStorage(), now }),
    ).rejects.toBeInstanceOf(MarketError);
  });

  it('finds by code first, then by name words, in Turkish', () => {
    const funds = [...parseFundList(EMK, 'EMK'), ...parseFundList(YAT, 'YAT')];
    expect(searchFunds(funds, 'EAE')[0].code).toBe('EAE');
    expect(searchFunds(funds, 'ae')[0].code.startsWith('AE')).toBe(true);
    const gold = searchFunds(funds, 'agesa altın', { type: 'EMK' });
    expect(gold.length).toBeGreaterThan(0);
    expect(gold.every((f) => f.type === 'EMK' && /altın/i.test(f.name))).toBe(true);
    expect(searchFunds(funds, 'ALTIN').length).toBeGreaterThan(0);
    expect(searchFunds(funds, 'zzzz')).toEqual([]);
  });
});
