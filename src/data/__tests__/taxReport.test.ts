import { describe, expect, it } from '@jest/globals';

import { buildTaxReport, PPI_MONTHLY } from '@/domain';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { fakeHttp, fixture } from '../market/__tests__/fakeHttp';
import { MarketError } from '../market/types';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { insertTransactions } from '../repo/transactions';
import {
  loadNewerPpi,
  loadOfficialRates,
  loadTaxRecords,
  officialRate,
  tcmbArchiveUrl,
} from '../service/tax';
import { taxReportCsv } from '../view/taxCsv';

/** Trimmed from https://www.tcmb.gov.tr/kurlar/202612/14122026.xml (recorded 25 Dec 2026). */
const XML = `<?xml version="1.0" encoding="UTF-8"?>
<Tarih_Date Tarih="14.12.2026" Date="12/14/2026"  Bulten_No="2026/235" >
  <Currency CrossOrder="0" Kod="USD" CurrencyCode="USD">
    <Unit>1</Unit><Isim>ABD DOLARI</Isim>
    <ForexBuying>51.1383</ForexBuying><ForexSelling>51.2305</ForexSelling>
  </Currency>
  <Currency CrossOrder="9" Kod="EUR" CurrencyCode="EUR">
    <Unit>1</Unit><Isim>EURO</Isim>
    <ForexBuying>55.0530</ForexBuying><ForexSelling>55.1522</ForexSelling>
  </Currency>
</Tarih_Date>`;

const notFound = new MarketError('not_found', '404', 404);

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

describe('official TCMB buying rates', () => {
  it('asks the dated archive file', () => {
    expect(tcmbArchiveUrl('2026-12-14')).toBe('https://www.tcmb.gov.tr/kurlar/202612/14122026.xml');
  });

  it('reads the buying rate, not the selling rate', async () => {
    const http = fakeHttp([[/14122026/, XML]]);
    expect(await officialRate('2026-12-14', http)).toEqual({
      date: '2026-12-14',
      USD: 51.1383,
      EUR: 55.053,
    });
  });

  it('takes the previous published day over a weekend or holiday', async () => {
    const http = fakeHttp([
      [/1[56]122026/, notFound],
      [/14122026/, XML],
    ]);
    expect((await officialRate('2026-12-16', http)).date).toBe('2026-12-14');
    expect(http.calls).toHaveLength(3);
  });

  it('gives up after ten days without a file', async () => {
    const http = fakeHttp([[/kurlar/, notFound]]);
    await expect(officialRate('2026-12-16', http)).rejects.toThrow(MarketError);
    expect(http.calls).toHaveLength(11);
  });

  it('keeps past days and asks them only once, spacing the requests', async () => {
    const storage = memory();
    const waits: number[] = [];
    const options = {
      storage,
      today: '2026-12-25',
      wait: async (ms: number) => void waits.push(ms),
    };
    const first = fakeHttp([[/kurlar/, XML]]);
    const a = await loadOfficialRates(['2026-12-10', '2026-12-14'], { ...options, http: first });
    expect(a.failed).toEqual([]);
    expect(a.rates.get('2026-12-14')?.USD).toBe(51.1383);
    expect(first.calls).toHaveLength(2);
    expect(waits).toEqual([1000]);

    const second = fakeHttp([]);
    const b = await loadOfficialRates(['2026-12-10', '2026-12-14'], { ...options, http: second });
    expect(b.rates.size).toBe(2);
    expect(second.calls).toEqual([]);
  });

  it('does not keep a rate for today: its own file may appear later', async () => {
    const storage = memory();
    const http = fakeHttp([
      [/25122026/, notFound],
      [/24122026/, XML],
    ]);
    const options = { storage, today: '2026-12-25', wait: async () => undefined, http };
    await loadOfficialRates(['2026-12-25'], options);
    await loadOfficialRates(['2026-12-25'], options);
    expect(http.calls).toHaveLength(4);
  });

  it('stops asking when there is no connection', async () => {
    const http = fakeHttp([]);
    const r = await loadOfficialRates(['2026-12-10', '2026-12-14'], {
      http,
      storage: memory(),
      today: '2026-12-25',
      wait: async () => undefined,
    });
    expect(r.failed).toEqual(['2026-12-10', '2026-12-14']);
    expect(http.calls).toHaveLength(1);
  });
});

describe('newer Yİ-ÜFE months from TCMB', () => {
  it('reads the page and agrees with the built-in months', async () => {
    const http = fakeHttp([[/Uretici/, fixture('tcmb-ufe.html')]]);
    const months = await loadNewerPpi(http);
    expect(months['2026-11']).toBe(1.31);
    for (const [month, change] of Object.entries(PPI_MONTHLY)) {
      expect([month, months[month]]).toEqual([month, change]);
    }
  });
});

describe('records for the tax report', () => {
  it('takes each own portfolio separately, without the demo and pension ones', async () => {
    const db = openNodeDriver();
    await migrate(db);
    const base = { sortOrder: 0, seriesDirtyFrom: null, createdAt: '2026-01-01T00:00:00Z' };
    await insertPortfolio(db, { ...base, id: 'a', name: 'A', kind: 'user' });
    await insertPortfolio(db, { ...base, id: 'b', name: 'B', kind: 'user', sortOrder: 1 });
    await insertPortfolio(db, { ...base, id: 'd', name: 'D', kind: 'demo', sortOrder: 2 });
    await insertPortfolio(db, {
      ...base,
      id: 'e',
      name: 'BES',
      kind: 'user',
      sortOrder: 3,
      bes: { startDate: '2026-01-01', birthDate: '1990-01-01', allocation: {}, stateBalances: [] },
    });
    await upsertAssets(
      db,
      [{ id: 'US:AAPL', symbol: 'AAPL', market: 'US', currency: 'USD', name: 'Apple' }],
      base.createdAt,
    );
    const buy = (id: string) => ({
      id,
      type: 'BUY' as const,
      ts: '2026-02-02T15:00:00Z',
      assetId: 'US:AAPL',
      quantity: '1',
      price: '100',
      fxRate: '40',
    });
    await insertTransactions(db, 'a', [buy('t1')], '2026-02-02T15:00:00Z');
    await insertTransactions(db, 'b', [buy('t2')], '2026-02-02T15:00:00Z');
    await insertTransactions(db, 'd', [buy('t3')], '2026-02-02T15:00:00Z');
    await insertTransactions(db, 'e', [buy('t4')], '2026-02-02T15:00:00Z');

    const records = await loadTaxRecords(db);
    expect(records.portfolios.map((p) => p.map((t) => t.id))).toEqual([['t1'], ['t2']]);
    expect(records.assets.get('US:AAPL')?.symbol).toBe('AAPL');
  });
});

describe('tax report as CSV', () => {
  it('writes each sale and dividend with its rates, in Turkish number format', () => {
    const report = buildTaxReport({
      year: 2026,
      portfolios: [
        [
          {
            id: '1',
            type: 'BUY',
            ts: '2026-03-02T15:00:00Z',
            assetId: 'US:AAPL',
            quantity: '2',
            price: '100',
          },
          {
            id: '2',
            type: 'SELL',
            ts: '2026-06-10T15:00:00Z',
            assetId: 'US:AAPL',
            quantity: '2',
            price: '150.5',
          },
          {
            id: '3',
            type: 'DIVIDEND',
            ts: '2026-06-10T15:00:00Z',
            assetId: 'US:AAPL',
            amount: '10',
            tax: '2',
          },
        ],
      ],
      currencyOf: () => 'USD',
      rate: (day) => (day === '2026-03-02' ? 40.5 : 45),
    });
    const lines = taxReportCsv(report, () => 'AAPL')
      .replace('﻿', '')
      .split('\r\n');
    expect(lines).toContain('AAPL;02.03.2026;10.06.2026;2;USD;40,5;45;8100;;8100;13545;0;5445');
    expect(lines).toContain('AAPL;10.06.2026;USD;10;2;45;450;90');
    expect(lines).toContain('Beyan edilecek tutar (TL);5445');
  });

  it('leaves the totals empty while something is missing', () => {
    const report = buildTaxReport({
      year: 2026,
      portfolios: [
        [
          {
            id: '3',
            type: 'DIVIDEND',
            ts: '2026-06-10T15:00:00Z',
            assetId: 'US:AAPL',
            amount: '10',
          },
        ],
      ],
      currencyOf: () => 'USD',
      rate: () => null,
    });
    expect(taxReportCsv(report, () => 'AAPL')).toContain('Beyan edilecek tutar (TL);\r\n');
  });
});
