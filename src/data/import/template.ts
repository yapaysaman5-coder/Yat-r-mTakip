/**
 * The empty sheet to fill in (docs/01 §6.26): semicolons and a byte-order mark, so Excel in
 * Turkish opens it in columns. The example rows are left out when the file is read back.
 */
const HEADER =
  'Tarih;Saat;İşlem;Varlık;Piyasa;Adet;Fiyat;Para birimi;Kur (TL);Komisyon;Tutar;Stopaj;Oran;Not';

const EXAMPLES = [
  '15.01.2025;;Para Yatırma;;;;;TL;;;50000;;;örnek satır (silinebilir)',
  '16.01.2025;;Alış;THYAO;BIST;100;280,50;TL;;56,10;;;;örnek satır (silinebilir)',
  '03.02.2025;;Alış;AAPL;ABD;5;228,40;USD;35,80;1,00;;;;örnek satır (silinebilir)',
  '10.03.2025;;Alış;BTC;Kripto;0,005;82000;USD;36,50;;;;;örnek satır (silinebilir)',
  '02.04.2025;;Satış;THYAO;BIST;20;310;TL;;12,40;;;;örnek satır (silinebilir)',
  '15.05.2025;;Temettü;THYAO;BIST;;;TL;;;350;52,50;;örnek satır (silinebilir)',
  '01.06.2025;;Bedelsiz;THYAO;BIST;;;;;;;;2;örnek satır (silinebilir)',
  '20.06.2025;;Para Çekme;;;;;TL;;;1000;;;örnek satır (silinebilir)',
];

export const TEMPLATE_FILE_NAME = 'yatirim-takip-sablon.csv';

export const templateCsv = () => `\uFEFF${[HEADER, ...EXAMPLES].join('\r\n')}\r\n`;
