import { describe, expect, it } from '@jest/globals';
import { strToU8, zipSync } from 'fflate';

import { migrate } from '../db/migrations';
import { openNodeDriver } from '../db/nodeDriver';
import { DEFAULT_ENGINE } from '../engine';
import { parseImportTable } from '../import/rows';
import { readTable } from '../import/table';
import { templateCsv } from '../import/template';
import { upsertAssets } from '../repo/assets';
import { insertPortfolio } from '../repo/portfolios';
import { upsertCloses } from '../repo/prices';
import { listTransactions } from '../repo/transactions';
import { planImport, runImport, selectRows } from '../service/importTxns';
import { loadPortfolioData } from '../service/load';
import { saveTransaction } from '../service/transactions';
import { transactionsCsv } from '../view/csv';
import { buildPortfolioView } from '../view/portfolioView';

const NOW = new Date('2026-12-23T12:00:00Z');
const OPTIONS = { includeDuplicates: false, engine: DEFAULT_ENGINE };

async function freshDb(ids: string[] = ['main']) {
  const db = openNodeDriver();
  await migrate(db);
  for (const id of ids) {
    await insertPortfolio(db, {
      id,
      name: id,
      kind: 'user',
      sortOrder: 0,
      seriesDirtyFrom: null,
      createdAt: NOW.toISOString(),
    });
  }
  return db;
}

function read(bytes: Uint8Array) {
  const file = readTable(bytes);
  if (!file.ok) throw new Error(file.error);
  const parsed = parseImportTable(file.sheets);
  if (!parsed.ok) throw new Error(parsed.error);
  return parsed;
}

const csv = (...lines: string[]) => read(new TextEncoder().encode(lines.join('\n')));

/** Windows-1254, as Excel on a Turkish computer saves "CSV". */
const ansi = (s: string) => {
  const map: Record<string, number> = { İ: 0xdd, ş: 0xfe, ı: 0xfd, ğ: 0xf0, Ş: 0xde, ö: 0xf6 };
  return Uint8Array.from([...s].map((c) => map[c] ?? c.charCodeAt(0)));
};

const HEAD = 'Tarih;İşlem;Varlık;Piyasa;Adet;Fiyat;Para birimi;Kur (TL);Komisyon;Tutar;Stopaj;Oran';

describe('reading a file', () => {
  it('reads Turkish Excel CSV in its own code page', () => {
    const p = read(ansi('Tarih;İşlem;Varlık;Adet;Fiyat\r\n16.01.2025;Alış;THYAO;1.000;280,50\r\n'));
    expect(p.errors).toEqual([]);
    expect(p.rows).toEqual([
      {
        line: 2,
        type: 'BUY',
        day: '2025-01-16',
        symbol: 'THYAO',
        quantity: '1000',
        price: '280.5',
      },
    ]);
  });

  it('reads an English file: commas between columns, dots for decimals', () => {
    const p = csv(
      'date,type,symbol,market,quantity,price',
      '2025-03-01,buy,BTC,crypto,0.005,"82,000.50"',
    );
    expect(p.rows[0]).toMatchObject({ quantity: '0.005', price: '82000.5', market: 'crypto' });
  });

  it('takes dot decimals in a semicolon file when nothing uses a comma', () => {
    const head = 'Tarih;İşlem;Varlık;Adet;Fiyat';
    const p = csv(head, '01.03.2025;Alış;THYAO;10;45.125', '02.03.2025;Alış;THYAO;1;45.5');
    expect(p.rows.map((r) => r.price)).toEqual(['45.125', '45.5']);
    // Nothing tells which it is: read the Turkish way.
    expect(csv(head, '01.03.2025;Alış;THYAO;10;45.125').rows[0].price).toBe('45125');
  });

  it('reads an .xlsx workbook: shared texts, numbers and date cells', () => {
    const cell = (ref: string, v: number) => `<c r="${ref}"><v>${v}</v></c>`;
    const s = (ref: string, i: number) => `<c r="${ref}" t="s"><v>${i}</v></c>`;
    const texts = ['Tarih', 'İşlem', 'Varlık', 'Adet', 'Fiyat', 'Alış', 'THYAO'];
    const book = zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ),
      'xl/sharedStrings.xml': strToU8(
        `<sst>${texts.map((t) => `<si><t>${t}</t></si>`).join('')}</sst>`,
      ),
      'xl/worksheets/sheet1.xml': strToU8(
        `<worksheet><sheetData><row r="1">${texts
          .slice(0, 5)
          .map((_, i) => s(`${'ABCDE'[i]}1`, i))
          .join('')}</row><row r="3">${cell('A3', 45673)}${s('B3', 5)}${s('C3', 6)}${cell(
          'D3',
          100,
        )}${cell('E3', 280.5000000000001)}</row></sheetData></worksheet>`,
      ),
    });
    expect(read(book).rows).toEqual([
      {
        line: 3,
        type: 'BUY',
        day: '2025-01-16',
        symbol: 'THYAO',
        quantity: '100',
        price: '280.5',
      },
    ]);
  });

  it('says what a file is when it cannot read it', () => {
    expect(readTable(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0]))).toEqual({
      ok: false,
      error: 'OLD_EXCEL',
    });
    expect(readTable(new TextEncoder().encode('<html><table></table></html>'))).toEqual({
      ok: false,
      error: 'NOT_A_TABLE',
    });
    expect(parseImportTable([{ rows: [['a', 'b']], delimiter: ';' }])).toEqual({
      ok: false,
      error: 'NO_HEADER',
    });
  });

  it('names the row and the cell it cannot read', () => {
    const p = csv(
      HEAD,
      '31.02.2025;Alış;THYAO;BIST;1;1',
      '01.03.2025;Takas;THYAO;BIST;1;1',
      '01.03.2025;Alış;THYAO;BIST;on;1',
    );
    expect(p.errors.map((e) => e.line)).toEqual([2, 3, 4]);
    expect(p.errors[2].message).toContain('Adet');
  });

  it('leaves out the template’s example rows', () => {
    const p = read(new TextEncoder().encode(templateCsv()));
    expect(p.rows).toEqual([]);
    expect(p.errors).toEqual([]);
    expect(p.examples).toBe(8);
  });
});

describe('importing', () => {
  it('turns the template’s rows into records that hold together', async () => {
    const db = await freshDb();
    const filled = templateCsv().replace(/örnek satır \(silinebilir\)/g, '');
    const plan = await planImport(db, null, 'main', read(new TextEncoder().encode(filled)), NOW);
    expect(plan.errors).toEqual([]);
    const { accepted, errors } = selectRows(plan, OPTIONS);
    expect(errors).toEqual([]);
    expect(accepted).toHaveLength(8);
    const btc = accepted.find((r) => r.asset?.symbol === 'BTC')!.txn;
    expect(btc).toMatchObject({ assetId: 'CRYPTO:BTC', price: '82000', fxRate: '36.5' });
    const dividend = accepted.find((r) => r.txn.type === 'DIVIDEND')!.txn;
    expect(dividend).toMatchObject({ amount: '350', tax: '52.5' });
    expect((await runImport(db, 'main', accepted, DEFAULT_ENGINE)).ok).toBe(true);
    expect(await listTransactions(db, 'main')).toHaveLength(8);

    // Read again: every record is already there.
    const again = await planImport(db, null, 'main', read(new TextEncoder().encode(filled)), NOW);
    expect(again.rows.every((r) => r.duplicate)).toBe(true);
    expect(selectRows(again, OPTIONS).accepted).toEqual([]);
  });

  it('takes a dollar asset bought with lira, at the day’s rate', async () => {
    const db = await freshDb();
    await upsertAssets(
      db,
      [{ id: 'FX:USDTRY', symbol: 'USD/TRY', market: 'FX', currency: 'TRY' }],
      NOW.toISOString(),
    );
    await upsertCloses(db, [['FX:USDTRY', '2025-03-07', 36.4]]);
    const plan = await planImport(
      db,
      null,
      'main',
      csv(HEAD, '10.03.2025;Alış;BTC;Kripto;0,01;3000000;TL;;91', '10.03.2024;Alış;AAPL;ABD;1;200'),
      NOW,
    );
    // Friday's rate stands for Monday; a year earlier there is none.
    expect(plan.rows[0].txn).toMatchObject({
      price: '82417.58241758',
      fee: '2.5',
      fxRate: '36.4',
    });
    expect(plan.errors).toEqual([
      { line: 3, message: '10.03.2024 kuru bulunamadı; Kur (TL) sütununu yaz' },
    ]);
  });

  it('leaves out a sale of more than is held, and says which', async () => {
    const db = await freshDb();
    const plan = await planImport(
      db,
      null,
      'main',
      csv(
        HEAD,
        '02.01.2025;Alış;THYAO;BIST;10;300',
        '03.01.2025;Satış;THYAO;BIST;25;310',
        '04.01.2025;Satış;THYAO;BIST;5;320',
        '05.01.2025;Para Çekme;;;;;;;;999999',
        '06.01.2025;Alış;XYZ;;1;1',
      ),
      NOW,
    );
    const { accepted, errors } = selectRows(plan, OPTIONS);
    expect(accepted.map((r) => r.line)).toEqual([2, 4]);
    expect(errors.map((e) => e.line)).toEqual([3, 5]);
    expect(plan.errors.map((e) => e.line)).toEqual([6]);
    expect(plan.errors[0].message).toContain('Piyasa');
  });

  it('keeps two equal buys of a day apart from one already recorded', async () => {
    const db = await freshDb();
    await upsertAssets(
      db,
      [{ id: 'BIST:THYAO', symbol: 'THYAO', market: 'BIST', currency: 'TRY' }],
      NOW.toISOString(),
    );
    await saveTransaction(
      db,
      'main',
      {
        id: 'old',
        type: 'BUY',
        ts: '2025-01-02T08:00:00.000Z',
        assetId: 'BIST:THYAO',
        quantity: '10',
        price: '300',
      },
      { now: NOW },
    );
    const line = '02.01.2025;Alış;THYAO;;10;300';
    const plan = await planImport(db, null, 'main', csv(HEAD, line, line), NOW);
    expect(plan.rows.map((r) => r.duplicate)).toEqual([true, false]);
    expect(selectRows(plan, { ...OPTIONS, includeDuplicates: true }).accepted).toHaveLength(2);
  });

  it('reads back the app’s own export into another portfolio with the same figures', async () => {
    const db = await freshDb(['main', 'copy']);
    await upsertAssets(
      db,
      [
        { id: 'BIST:THYAO', symbol: 'THYAO', market: 'BIST', currency: 'TRY' },
        { id: 'US:AAPL', symbol: 'AAPL', market: 'US', currency: 'USD' },
      ],
      NOW.toISOString(),
    );
    const at = (day: string) => `2025-${day}T09:00:00.000Z`;
    const records = [
      { id: 'a', type: 'DEPOSIT', ts: at('01-02'), amount: '60000', note: 'maaş; ocak' },
      {
        id: 'b',
        type: 'BUY',
        ts: at('01-03'),
        assetId: 'BIST:THYAO',
        quantity: '100',
        price: '280.5',
        fee: '56.1',
      },
      {
        id: 'c',
        type: 'BUY',
        ts: at('02-03'),
        assetId: 'US:AAPL',
        quantity: '3',
        price: '228.4',
        fee: '1',
        fxRate: '35.8',
      },
      { id: 'd', type: 'SPLIT', ts: at('03-03'), assetId: 'BIST:THYAO', splitRatio: '2' },
      {
        id: 'e',
        type: 'SELL',
        ts: at('04-03'),
        assetId: 'BIST:THYAO',
        quantity: '50',
        price: '160',
        fee: '16',
        withdrawProceeds: true,
      },
      {
        id: 'f',
        type: 'DIVIDEND',
        ts: at('05-05'),
        assetId: 'US:AAPL',
        amount: '0.75',
        tax: '0.11',
        fxRate: '38.5',
      },
      { id: 'g', type: 'FEE', ts: at('06-02'), amount: '120' },
      { id: 'h', type: 'WITHDRAW', ts: at('07-02'), amount: '1000' },
      {
        id: 'i',
        type: 'BUY',
        ts: at('08-03'),
        assetId: 'BIST:THYAO',
        quantity: '5',
        price: '300',
        fee: '3',
        newMoney: true,
      },
    ] as const;
    for (const t of records) {
      expect((await saveTransaction(db, 'main', t, { now: NOW })).ok).toBe(true);
    }
    const viewOf = async (id: string) =>
      buildPortfolioView((await loadPortfolioData(db, id, { now: NOW }))!);
    const main = await viewOf('main');
    const file = new TextEncoder().encode(transactionsCsv(main));

    const plan = await planImport(db, null, 'copy', read(file), NOW);
    expect(plan.errors).toEqual([]);
    const { accepted, errors } = selectRows(plan, OPTIONS);
    expect(errors).toEqual([]);
    expect(accepted).toHaveLength(records.length);
    expect((await runImport(db, 'copy', accepted, DEFAULT_ENGINE)).ok).toBe(true);

    const copy = await viewOf('copy');
    expect(copy.summary.cash).toBeCloseTo(main.summary.cash, 1);
    expect(copy.holdings.map((h) => [h.assetId, h.quantity])).toEqual(
      main.holdings.map((h) => [h.assetId, h.quantity]),
    );
    expect(copy.summary.realized).toBeCloseTo(main.summary.realized, 1);
    expect(copy.summary.netInvested).toBeCloseTo(main.summary.netInvested, 1);
    // The purchase paid with new money is still tied to its deposit.
    const linked = (await listTransactions(db, 'copy')).filter((t) => t.newMoney);
    expect(linked.map((t) => [t.type, t.quantity])).toEqual([['BUY', '5']]);
  });
});
