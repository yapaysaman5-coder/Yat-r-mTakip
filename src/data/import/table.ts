import { strFromU8, unzipSync } from 'fflate';

/**
 * Reads a spreadsheet file into rows of cells (docs/01 §6.26): Excel .xlsx, or text
 * separated by ";", "," or tabs (CSV). Excel on a Turkish computer saves CSV in Windows-1254,
 * "Unicode text" in UTF-16; both are read.
 */
export type Cell = string | number;

export interface Table {
  rows: Cell[][];
  /** Text files: what separates the columns. Excel files have none. */
  delimiter: ';' | ',' | '\t' | null;
  /** Excel files made with the old Mac date system count days from 1904. */
  date1904?: boolean;
}

export type ReadError = 'EMPTY' | 'TOO_LARGE' | 'OLD_EXCEL' | 'NOT_A_TABLE';

export type ReadResult = { ok: true; sheets: Table[] } | { ok: false; error: ReadError };

export const MAX_FILE_BYTES = 5_000_000;
const MAX_XML_BYTES = 30_000_000;

const startsWith = (b: Uint8Array, ...head: number[]) => head.every((v, i) => b[i] === v);

export function readTable(bytes: Uint8Array): ReadResult {
  if (bytes.length === 0) return { ok: false, error: 'EMPTY' };
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, error: 'TOO_LARGE' };
  if (startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0)) return { ok: false, error: 'OLD_EXCEL' };
  if (startsWith(bytes, 0x50, 0x4b)) return readXlsx(bytes);
  const text = decodeText(bytes);
  // A web page saved as .xls, or a binary file.
  if (text.includes('\u0000') || /^\s*</.test(text)) return { ok: false, error: 'NOT_A_TABLE' };
  const table = parseCsv(text);
  return table.rows.length ? { ok: true, sheets: [table] } : { ok: false, error: 'EMPTY' };
}

// --- text ---------------------------------------------------------------------------------

/** The Windows-1254 letters that differ from Latin-1 (0x80–0x9F punctuation, and Ğİ ŞğışI). */
const CP1254: Record<number, string> = {
  0x80: '€',
  0x82: '‚',
  0x84: '„',
  0x85: '…',
  0x91: '‘',
  0x92: '’',
  0x93: '“',
  0x94: '”',
  0x95: '•',
  0x96: '–',
  0x97: '—',
  0xd0: 'Ğ',
  0xdd: 'İ',
  0xde: 'Ş',
  0xf0: 'ğ',
  0xfd: 'ı',
  0xfe: 'ş',
};

function isUtf8(b: Uint8Array): boolean {
  for (let i = 0; i < b.length;) {
    const c = b[i];
    const extra = c < 0x80 ? 0 : c >> 5 === 6 ? 1 : c >> 4 === 14 ? 2 : c >> 3 === 30 ? 3 : -1;
    if (extra < 0) return false;
    for (let k = 1; k <= extra; k++) if (b[i + k] >> 6 !== 2) return false;
    i += extra + 1;
  }
  return true;
}

export function decodeText(b: Uint8Array): string {
  if (startsWith(b, 0xff, 0xfe) || startsWith(b, 0xfe, 0xff)) {
    const little = b[0] === 0xff;
    let out = '';
    for (let i = 2; i + 1 < b.length; i += 2) {
      out += String.fromCharCode(little ? b[i] | (b[i + 1] << 8) : (b[i] << 8) | b[i + 1]);
    }
    return out;
  }
  if (isUtf8(b)) return strFromU8(b).replace(/^\uFEFF/, '');
  let out = '';
  for (const c of b) out += CP1254[c] ?? String.fromCharCode(c);
  return out;
}

/** The separator the first filled line has most of, outside quotes. */
function delimiterOf(text: string): ';' | ',' | '\t' {
  const count = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  let filled = false;
  for (const ch of text) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === '\n') {
      if (filled) break;
    } else if (!quoted && (ch === ';' || ch === ',' || ch === '\t')) count[ch] += 1;
    if (ch.trim()) filled = true;
  }
  if (count['\t'] > count[';'] && count['\t'] > count[',']) return '\t';
  return count[','] > count[';'] ? ',' : ';';
}

export function parseCsv(input: string): Table {
  let text = input;
  // Excel's own hint line: "sep=;".
  const hint = /^sep=(.)\r?\n/i.exec(text);
  if (hint) text = text.slice(hint[0].length);
  const delimiter =
    hint && (hint[1] === ';' || hint[1] === ',' || hint[1] === '\t') ? hint[1] : delimiterOf(text);

  const rows: string[][] = [];
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch !== '"') value += ch;
      else if (text[i + 1] === '"') {
        value += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"' && value === '') quoted = true;
    else if (ch === delimiter) {
      row.push(value);
      value = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(value);
      rows.push(row);
      row = [];
      value = '';
    } else value += ch;
  }
  if (value !== '' || row.length) rows.push([...row, value]);
  return { rows, delimiter };
}

// --- Excel --------------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] !== '#'
      ? ENTITIES[e.toLowerCase()]
      : String.fromCodePoint(
          e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1)),
        ),
  );

const attr = (tag: string, name: string): string | undefined => {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? unescapeXml(m[1]) : undefined;
};

/** Each `<name …>…</name>` (or `<name …/>`): its opening tag and inner XML. */
function elements(xml: string, name: string): { tag: string; inner: string }[] {
  const re = new RegExp(
    `<(?:\\w+:)?${name}(\\s[^>]*?)?(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${name}>)`,
    'g',
  );
  const out: { tag: string; inner: string }[] = [];
  for (let m = re.exec(xml); m; m = re.exec(xml)) {
    out.push({ tag: m[1] ?? '', inner: m[2] ?? '' });
  }
  return out;
}

/** The text of a string element: its <t> runs, without the phonetic guides. */
const textOf = (xml: string) =>
  elements(xml.replace(/<rPh[\s\S]*?<\/rPh>/g, ''), 't')
    .map((t) => unescapeXml(t.inner))
    .join('');

/** "B7" → 1. */
function columnOf(ref: string): number {
  let n = 0;
  for (const ch of ref) {
    const d = ch.charCodeAt(0) - 64;
    if (d < 1 || d > 26) break;
    n = n * 26 + d;
  }
  return n - 1;
}

const MAX_ROWS = 20_000;
const MAX_COLUMNS = 60;

function sheetRows(xml: string, shared: string[]): Cell[][] {
  const rows: Cell[][] = [];
  for (const r of elements(xml, 'row')) {
    const at = Number(attr(r.tag, 'r') ?? rows.length + 1) - 1;
    if (at >= MAX_ROWS) break;
    while (rows.length < at) rows.push([]);
    const row: Cell[] = [];
    for (const c of elements(r.inner, 'c')) {
      const ref = attr(c.tag, 'r');
      const col = ref ? columnOf(ref) : row.length;
      if (col < 0 || col >= MAX_COLUMNS) continue;
      const type = attr(c.tag, 't');
      const raw = elements(c.inner, 'v')[0]?.inner;
      let value: Cell = '';
      if (type === 'inlineStr') value = textOf(c.inner);
      else if (raw === undefined) value = '';
      else if (type === 's') value = shared[Number(raw)] ?? '';
      else if (type === 'str' || type === 'd') value = unescapeXml(raw);
      else if (type === 'b') value = raw === '1' ? 'evet' : '';
      else if (type !== 'e') value = Number.isFinite(Number(raw)) ? Number(raw) : '';
      while (row.length < col) row.push('');
      row[col] = value;
    }
    rows.push(row);
  }
  return rows;
}

function readXlsx(bytes: Uint8Array): ReadResult {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) =>
        f.originalSize <= MAX_XML_BYTES &&
        /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
          f.name,
        ),
    });
  } catch {
    return { ok: false, error: 'NOT_A_TABLE' };
  }
  const part = (name: string) => (files[name] ? strFromU8(files[name]) : '');
  const workbook = part('xl/workbook.xml');
  if (!workbook) return { ok: false, error: 'NOT_A_TABLE' };
  const targets = new Map(
    elements(part('xl/_rels/workbook.xml.rels'), 'Relationship').map((r) => [
      attr(r.tag, 'Id'),
      attr(r.tag, 'Target'),
    ]),
  );
  const shared = elements(part('xl/sharedStrings.xml'), 'si').map((si) => textOf(si.inner));
  const date1904 = /<workbookPr[^>]*\sdate1904="(1|true)"/.test(workbook);
  const sheets: Table[] = [];
  for (const sheet of elements(workbook, 'sheet')) {
    const target = targets.get(attr(sheet.tag, 'r:id'));
    if (!target) continue;
    const xml = part(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows = sheetRows(xml, shared);
    if (rows.length) sheets.push({ rows, delimiter: null, ...(date1904 ? { date1904 } : {}) });
  }
  return sheets.length ? { ok: true, sheets } : { ok: false, error: 'EMPTY' };
}
