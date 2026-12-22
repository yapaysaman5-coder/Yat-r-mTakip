/**
 * Ucuzluk: the "similar past situations" model, walked forward (steps 3–5 of the research).
 * Gives the same answers as `walk()` / `ask()` / `spread()` in scripts/research/ucuzluk/model.py
 * (src/science/ucuzluk/__tests__ checks this on the research's own fixtures):
 *
 * - Each week (its last trading day) is compared with the pool's situations whose outcome was
 *   known before the start of that week's month (a pool day is known `horizon` days later).
 * - Distances are measured on numbers standardised with those known rows (mean, population sd).
 * - The 20 nearest situations, each at least 60 days from every other one taken (whatever the
 *   asset), are counted: p = (dips + 4 × base) ÷ (20 + 4), base being the known rows' dip share.
 * - Nothing when the known rows span fewer than 40 distinct 60-day periods or fewer than 6
 *   with a dip ("yeterli bilgi yok").
 *
 * The research scans every known row; a phone cannot do that for every week, so here the rows
 * sit in a k-d tree searched nearest-first, which yields them in the same order. Each week is
 * answered on its own (the month's mean and sd come from running sums), so the newest weeks can
 * be computed first.
 */
import { columns, featuresOf, type Pool } from './pool';
import type { Measures } from './features';

export const K = 20;
export const M = 4;
export const BLOCK = 60;
export const MIN_PERIODS = 40;
export const MIN_DIP_PERIODS = 6;

export interface WeekAnswer {
  /** Index of the day in the asset's series. */
  index: number;
  day: number;
  /** NaN when there is not enough known history ("yeterli bilgi yok"). */
  p: number;
  base: number;
  /** Pool rows of the neighbours, nearest first. */
  picks: number[];
}

/** Last trading day of each week ending on Friday (pandas' "W-FRI"). */
export function weekly(days: readonly number[]): number[] {
  const out: number[] = [];
  let key = NaN;
  for (let i = 0; i < days.length; i++) {
    // 1970-01-01 was a Thursday: weekday (Mon 0 … Sun 6) = (day + 3) mod 7.
    const wd = (((days[i] + 3) % 7) + 7) % 7;
    const friday = days[i] + ((4 - wd + 7) % 7);
    if (friday !== key) {
      out.push(i);
      key = friday;
    } else out[out.length - 1] = i;
  }
  return out;
}

export const monthStart = (day: number) => {
  const d = new Date(day * 86_400_000);
  return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 86_400_000);
};

const LEAF = 12;

/** A pool made ready for asking: rows in the order their outcome becomes known, and a tree. */
interface Prepared {
  dims: number;
  rows: number;
  /** Row of the pool at known-order position a. */
  row: Int32Array;
  /** Comparable numbers, by known-order position (row-major). */
  X: Float64Array;
  known: Float64Array;
  day: Int32Array;
  y: Uint8Array;
  /** Running sums over known-order positions [0, a): Σx, Σx², dips, distinct periods. */
  s1: Float64Array;
  s2: Float64Array;
  dips: Int32Array;
  periods: Int32Array;
  dipPeriods: Int32Array;
  // Tree: node n covers positions perm[start[n] … end[n]); boxes lo/hi; children (−1: a leaf).
  perm: Int32Array;
  start: Int32Array;
  end: Int32Array;
  left: Int32Array;
  right: Int32Array;
  lo: Float64Array;
  hi: Float64Array;
  /** Smallest known-order position under the node (subtrees not known yet are skipped). */
  first: Int32Array;
}

const prepared = new WeakMap<Pool, Prepared>();

const rowOf = (pool: Pool, r: number) =>
  featuresOf(
    pool.variant,
    [pool.raw[0][r], pool.raw[1][r], pool.raw[2][r], pool.raw[3][r], pool.raw[4][r]],
    pool.vol[r],
  );

function prepare(pool: Pool): Prepared {
  const hit = prepared.get(pool);
  if (hit) return hit;
  const dims = columns(pool.variant);
  const rows = pool.day.length;
  const order = Array.from({ length: rows }, (_, i) => i).sort(
    (a, b) => pool.day[a] - pool.day[b] || a - b,
  );
  const row = Int32Array.from(order);
  const X = new Float64Array(rows * dims);
  const known = new Float64Array(rows);
  const day = new Int32Array(rows);
  const y = new Uint8Array(rows);
  const s1 = new Float64Array((rows + 1) * dims);
  const s2 = new Float64Array((rows + 1) * dims);
  const dips = new Int32Array(rows + 1);
  const periods = new Int32Array(rows + 1);
  const dipPeriods = new Int32Array(rows + 1);
  const seen = new Set<number>();
  const seenDip = new Set<number>();
  for (let a = 0; a < rows; a++) {
    const r = row[a];
    const f = rowOf(pool, r);
    for (let k = 0; k < dims; k++) {
      X[a * dims + k] = f[k];
      s1[(a + 1) * dims + k] = s1[a * dims + k] + f[k];
      s2[(a + 1) * dims + k] = s2[a * dims + k] + f[k] * f[k];
    }
    day[a] = pool.day[r];
    known[a] = pool.day[r] + pool.horizon;
    y[a] = pool.y[r];
    dips[a + 1] = dips[a] + y[a];
    const b = Math.floor(day[a] / BLOCK);
    seen.add(b);
    if (y[a] === 1) seenDip.add(b);
    periods[a + 1] = seen.size;
    dipPeriods[a + 1] = seenDip.size;
  }

  // The tree, split on the widest side at the median.
  const perm = Int32Array.from({ length: rows }, (_, i) => i);
  const cap = 4 * Math.ceil(rows / LEAF) + 8;
  const start = new Int32Array(cap);
  const end = new Int32Array(cap);
  const left = new Int32Array(cap).fill(-1);
  const right = new Int32Array(cap).fill(-1);
  const lo = new Float64Array(cap * dims);
  const hi = new Float64Array(cap * dims);
  const first = new Int32Array(cap);
  let nodes = 0;
  const build = (s: number, e: number): number => {
    const n = nodes++;
    start[n] = s;
    end[n] = e;
    let min = rows;
    for (let k = 0; k < dims; k++) {
      lo[n * dims + k] = Infinity;
      hi[n * dims + k] = -Infinity;
    }
    for (let i = s; i < e; i++) {
      const a = perm[i];
      if (a < min) min = a;
      for (let k = 0; k < dims; k++) {
        const v = X[a * dims + k];
        if (v < lo[n * dims + k]) lo[n * dims + k] = v;
        if (v > hi[n * dims + k]) hi[n * dims + k] = v;
      }
    }
    first[n] = min;
    if (e - s <= LEAF) return n;
    let axis = 0;
    for (let k = 1; k < dims; k++)
      if (hi[n * dims + k] - lo[n * dims + k] > hi[n * dims + axis] - lo[n * dims + axis]) axis = k;
    const part = Array.from(perm.subarray(s, e)).sort(
      (p, q) => X[p * dims + axis] - X[q * dims + axis] || p - q,
    );
    perm.set(part, s);
    const mid = (s + e) >> 1;
    left[n] = build(s, mid);
    right[n] = build(mid, e);
    return n;
  };
  if (rows > 0) build(0, rows);

  const p: Prepared = {
    dims,
    rows,
    row,
    X,
    known,
    day,
    y,
    s1,
    s2,
    dips,
    periods,
    dipPeriods,
    perm,
    start,
    end,
    left,
    right,
    lo,
    hi,
    first,
  };
  prepared.set(pool, p);
  return p;
}

/**
 * A min-heap of tree nodes (id ≥ 0) and points (−1 − position), by distance and, between
 * equal distances, by `tie`, so ties fall the same way every time.
 */
class Heap {
  private key: number[] = [];
  private tie: number[] = [];
  private id: number[] = [];
  get size() {
    return this.key.length;
  }
  private less(i: number, j: number) {
    return this.key[i] < this.key[j] || (this.key[i] === this.key[j] && this.tie[i] < this.tie[j]);
  }
  private swap(i: number, j: number) {
    const k = this.key[i];
    this.key[i] = this.key[j];
    this.key[j] = k;
    const t = this.tie[i];
    this.tie[i] = this.tie[j];
    this.tie[j] = t;
    const d = this.id[i];
    this.id[i] = this.id[j];
    this.id[j] = d;
  }
  push(key: number, tie: number, id: number) {
    this.key.push(key);
    this.tie.push(tie);
    this.id.push(id);
    let i = this.key.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (!this.less(i, p)) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const id = this.id[0];
    const lastKey = this.key.pop()!;
    const lastTie = this.tie.pop()!;
    const lastId = this.id.pop()!;
    const n = this.key.length;
    if (n > 0) {
      this.key[0] = lastKey;
      this.tie[0] = lastTie;
      this.id[0] = lastId;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < n && this.less(l, m)) m = l;
        if (r < n && this.less(r, m)) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return id;
  }
}

/** Number of known-order positions whose outcome is known before `start`. */
function availableAt(p: Prepared, start: number): number {
  let lo = 0;
  let hi = p.rows;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.known[mid] < start) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

interface Asked {
  p: number;
  base: number;
  picks: number[];
}

/** One week: its comparable numbers `x`, asked on day `day`. */
function ask(p: Prepared, x: readonly number[], day: number): Asked | null {
  const avail = availableAt(p, monthStart(day));
  if (avail === 0 || p.periods[avail] < MIN_PERIODS || p.dipPeriods[avail] < MIN_DIP_PERIODS)
    return null;
  const { dims, X, lo, hi } = p;
  const w = new Float64Array(dims);
  for (let k = 0; k < dims; k++) {
    const mean = p.s1[avail * dims + k] / avail;
    const variance = Math.max(0, p.s2[avail * dims + k] / avail - mean * mean);
    w[k] = 1 / (Math.sqrt(variance) + 1e-12);
  }
  const bound = (n: number) => {
    let s = 0;
    for (let k = 0; k < dims; k++) {
      const v = x[k];
      const a = lo[n * dims + k];
      const b = hi[n * dims + k];
      const d = v < a ? (a - v) * w[k] : v > b ? (v - b) * w[k] : 0;
      s += d * d;
    }
    return s;
  };
  const heap = new Heap();
  heap.push(bound(0), -1, 0);
  const picks: number[] = [];
  const pickedDays: number[] = [];
  while (heap.size > 0 && picks.length < K) {
    const id = heap.pop();
    if (id < 0) {
      // A point, the nearest of all left: taken unless within 60 days of one already taken.
      const a = -1 - id;
      const d = p.day[a];
      if (pickedDays.every((q) => Math.abs(q - d) >= BLOCK)) {
        picks.push(a);
        pickedDays.push(d);
      }
      continue;
    }
    if (p.left[id] < 0) {
      for (let i = p.start[id]; i < p.end[id]; i++) {
        const a = p.perm[i];
        if (a >= avail) continue;
        let s = 0;
        for (let k = 0; k < dims; k++) {
          const d = (X[a * dims + k] - x[k]) * w[k];
          s += d * d;
        }
        heap.push(s, a, -1 - a);
      }
    } else {
      const l = p.left[id];
      const r = p.right[id];
      if (p.first[l] < avail) heap.push(bound(l), -1, l);
      if (p.first[r] < avail) heap.push(bound(r), -1, r);
    }
  }
  const base = p.dips[avail] / avail;
  let dips = 0;
  for (const a of picks) dips += p.y[a];
  return { p: (dips + M * base) / (picks.length + M), base, picks: picks.map((a) => p.row[a]) };
}

export interface WalkOptions {
  /** Ask only weeks from this day on. */
  from?: number;
  /** Newest weeks first (a screen shows the recent ones sooner). */
  newestFirst?: boolean;
  /** Weeks answered between two yields of the generator. */
  chunk?: number;
  /** Weeks already answered (by day), not asked again. */
  skip?: ReadonlySet<number>;
}

const numbersAt = (pool: Pool, m: Measures, i: number) =>
  featuresOf(
    pool.variant,
    [m.raw[0][i], m.raw[1][i], m.raw[2][i], m.raw[3][i], m.raw[4][i]],
    m.vol[i],
  );

/** The weeks an asset is asked about: those whose numbers are all known. */
export function askedWeeks(
  pool: Pool,
  days: readonly number[],
  m: Measures,
  from?: number,
): number[] {
  const out: number[] = [];
  for (const i of weekly(days)) {
    if (from !== undefined && days[i] < from) continue;
    if (numbersAt(pool, m, i).every((v) => Number.isFinite(v)) && Number.isFinite(m.raw[0][i]))
      out.push(i);
  }
  return out;
}

/** One week's answer. */
export function answerAt(pool: Pool, days: readonly number[], m: Measures, i: number): WeekAnswer {
  const a = ask(prepare(pool), numbersAt(pool, m, i), days[i]);
  return a
    ? { index: i, day: days[i], p: a.p, base: a.base, picks: a.picks }
    : { index: i, day: days[i], p: NaN, base: NaN, picks: [] };
}

/**
 * Walks an asset's weeks. A generator, so a screen can compute in slices without blocking:
 * each yield gives the answers found since the last one; `walk()` runs it to the end.
 */
export function* walkSteps(
  pool: Pool,
  days: readonly number[],
  m: Measures,
  options: WalkOptions = {},
): Generator<WeekAnswer[], void> {
  const weeks = askedWeeks(pool, days, m, options.from).filter((i) => !options.skip?.has(days[i]));
  if (options.newestFirst) weeks.reverse();
  const chunk = options.chunk ?? 25;
  let batch: WeekAnswer[] = [];
  for (const i of weeks) {
    batch.push(answerAt(pool, days, m, i));
    if (batch.length >= chunk) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length) yield batch;
}

/** Every asked week, oldest first. */
export function walk(
  pool: Pool,
  days: readonly number[],
  m: Measures,
  options: WalkOptions = {},
): WeekAnswer[] {
  const out: WeekAnswer[] = [];
  for (const b of walkSteps(pool, days, m, options)) out.push(...b);
  return out.sort((a, b) => a.day - b.day);
}

/** Level of a p: 0 Düşük, 1 Orta, 2 Yüksek, 3 Çok yüksek. */
export function levelOf(p: number, cuts: readonly number[]): number {
  let k = 0;
  while (k < cuts.length && p >= cuts[k]) k++;
  return k;
}
