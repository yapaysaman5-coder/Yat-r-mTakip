import type { TaxReport } from '@/domain';
import { formatDate } from '@/utils/format';

import { number, text } from './csv';

/**
 * The tax report as CSV for the person's accountant: every matched sale and dividend with the
 * rates used, then the totals. Same format as the transaction export (";" and decimal ",").
 */
const day = (d: string) => formatDate(`${d}T12:00:00Z`);
const num = (n: number | null, decimals = 2) => number(n ?? undefined, decimals);

export function taxReportCsv(report: TaxReport, symbolOf: (assetId: string) => string): string {
  const lines = [
    `Vergi raporu;${report.year}`,
    '',
    'Satışlar (ilk giren ilk çıkar)',
    'Varlık;Alış tarihi;Satış tarihi;Adet;Döviz;Alış kuru;Satış kuru;Maliyet (TL);Yİ-ÜFE artışı (%);Endeksli maliyet (TL);Satış bedeli (TL);Satış masrafı (TL);Kazanç (TL)',
    ...report.sales.map((s) =>
      [
        text(symbolOf(s.assetId)),
        day(s.buyDay),
        day(s.sellDay),
        num(s.quantity, 8),
        s.currency,
        num(s.buyRate, 4),
        num(s.sellRate, 4),
        num(s.costTRY),
        s.indexed ? num(s.increase! * 100) : '',
        num(s.indexedCostTRY),
        num(s.proceedsTRY),
        num(s.feeTRY),
        num(s.gainTRY),
      ].join(';'),
    ),
    '',
    'Temettüler',
    'Varlık;Tarih;Döviz;Brüt;Yurt dışı vergi;Kur;Brüt (TL);Yurt dışı vergi (TL)',
    ...report.dividends.map((d) =>
      [
        text(symbolOf(d.assetId)),
        day(d.day),
        d.currency,
        num(d.gross),
        num(d.withheld),
        num(d.rate, 4),
        num(d.grossTRY),
        num(d.withheldTRY),
      ].join(';'),
    ),
    '',
    `Hisse satış kazancı (TL);${num(report.salesGainTRY)}`,
    `Brüt yurt dışı temettü (TL);${num(report.dividendsTRY)}`,
    `Yurt dışında kesilen vergi (TL);${num(report.withheldTRY)}`,
    `Beyan edilecek tutar (TL);${num(report.declaredTRY)}`,
    `Tahmini gelir vergisi (TL);${num(report.estimate?.tax ?? null)}`,
    `Mahsup edilecek yurt dışı vergi (TL);${num(report.estimate?.credit ?? null)}`,
    `Tahmini ödenecek (TL);${num(report.estimate?.due ?? null)}`,
    '',
    'Kurlar: TCMB döviz alış. Bu dosya beyanname değildir; mali müşavirinize teyit ettirin.',
  ];
  return `﻿${lines.join('\r\n')}\r\n`;
}
