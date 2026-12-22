/**
 * Ucuzluk: the pool of past situations shipped with the app (docs/arastirma/ucuzluk/05-gosterge.md).
 * `pools.ts` holds them as base64 typed arrays, written by scripts/research/ucuzluk/export.py;
 * this file turns them back into numbers, exactly as the research rounded them.
 */

export type Group = 'bist' | 'us';
export type Variant = 'ham' | 'olcekli' | 'olcekli4y';

export interface LevelRow {
  name: string;
  /** Exam weeks that fell in this level (4b, assets the pool never saw). */
  weeks: number;
  /** Distinct 60-day periods those weeks came from. */
  periods: number;
  /** Share of them that turned out dips; null when none fell there. */
  dip: number | null;
}

export interface ExamSummary {
  auc: number;
  aucLo: number;
  aucHi: number;
  brier: number;
  /** Brier skill of "rank only", the simple rule the system had to beat. */
  brierRank: number;
}

export interface PoolData {
  group: Group;
  variant: Variant;
  /** Days after which a day's outcome is known (730: the 2+2-year window). */
  horizon: number;
  rows: number;
  /** Titles of the pool's assets ("THYAO ($)", "ABD imalat"). */
  assets: string[];
  day: string;
  asset: string;
  y: string;
  rank: string;
  ma2y: string;
  ddath: string;
  r12m: string;
  ma4y: string;
  vol: string;
  levels: LevelRow[];
  exam: ExamSummary;
}

export interface Scale {
  rank: number;
  log: number;
  vol: number;
  missing: number;
}

/** One pool, decoded: row k is a past week of `assets[asset[k]]`. */
export interface Pool {
  group: Group;
  variant: Variant;
  horizon: number;
  assets: string[];
  /** Days since 1970-01-01. */
  day: Int32Array;
  asset: Uint8Array;
  /** 1: it turned out a dip, 0: it did not. */
  y: Uint8Array;
  /** rank1y, ma2y, ddath, r12m, ma4y (NaN where missing). */
  raw: Float64Array[];
  vol: Float64Array;
  levels: LevelRow[];
  exam: ExamSummary;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP = (() => {
  const t = new Int16Array(128).fill(-1);
  for (let i = 0; i < ALPHABET.length; i++) t[ALPHABET.charCodeAt(i)] = i;
  return t;
})();

/** Base64 to bytes (no dependency on `atob`, which not every engine has). */
export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/=+$/, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  let acc = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    const v = LOOKUP[clean.charCodeAt(i)];
    if (v < 0) throw new Error('base64: geçersiz karakter');
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (acc >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

function int16(text: string): Int16Array {
  const bytes = fromBase64(text);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Int16Array(bytes.byteLength / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true);
  return out;
}

function scaled(text: string, scale: number, missing: number): Float64Array {
  const q = int16(text);
  const out = new Float64Array(q.length);
  for (let i = 0; i < q.length; i++) out[i] = q[i] === missing ? NaN : q[i] / scale;
  return out;
}

export function decodePool(data: PoolData, scale: Scale): Pool {
  const day = Int32Array.from(int16(data.day));
  const pool: Pool = {
    group: data.group,
    variant: data.variant,
    horizon: data.horizon,
    assets: data.assets,
    day,
    asset: fromBase64(data.asset),
    y: fromBase64(data.y),
    raw: [
      scaled(data.rank, scale.rank, scale.missing),
      scaled(data.ma2y, scale.log, scale.missing),
      scaled(data.ddath, scale.log, scale.missing),
      scaled(data.r12m, scale.log, scale.missing),
      scaled(data.ma4y, scale.log, scale.missing),
    ],
    vol: scaled(data.vol, scale.vol, scale.missing),
    levels: data.levels,
    exam: data.exam,
  };
  if (pool.asset.length !== data.rows || pool.y.length !== data.rows || day.length !== data.rows)
    throw new Error('Ucuzluk havuzu bozuk');
  return pool;
}

/** Columns the variant compares (step 3): plain, or the last ones divided by yearly volatility. */
export function columns(variant: Variant): number {
  return variant === 'ham' ? 4 : variant === 'olcekli' ? 4 : 5;
}

/** The variant's numbers for one situation. */
export function featuresOf(variant: Variant, raw: readonly number[], vol: number): number[] {
  const n = columns(variant);
  const out = raw.slice(0, n);
  if (variant !== 'ham') for (let k = 1; k < n; k++) out[k] = out[k] / vol;
  return out;
}
