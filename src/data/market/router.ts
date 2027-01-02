import { addDays } from '@/domain';

import type { Instrument, SourceRef } from './instruments';
import { instrumentFor } from './instruments';
import { venueOf } from './session';
import {
  MarketError,
  type Bar,
  type BarSpan,
  type DailyClose,
  type Http,
  type MarketSource,
  type SourceHistory,
  type SourceId,
  type SourceQuote,
} from './types';

/**
 * Picks a source for each instrument and falls back down its list (docs/03-TEKNIK-MIMARI.md
 * §6.1). A source that fails is rested for a while (30 s, doubling up to 15 min) so a broken
 * or rate-limited source is not hammered; it is tried again after the rest.
 */
export interface Quote extends SourceQuote {
  source: SourceId;
}

export interface QuoteResult {
  quotes: Map<string, Quote>;
  /** Instruments no source could price this time, with the last reason. */
  failed: Map<string, string>;
  /** Every request failed for lack of a connection. */
  offline: boolean;
}

interface Health {
  failures: number;
  restUntil: number;
  lastError?: string;
  /** The last error was a lost connection, not an answer from the source. */
  offline?: boolean;
}

const REST_MS = 30_000;
/** Sources whose history may start after a coin's: older days are filled from the next one. */
const PARTIAL_SOURCES = new Set<SourceId>(['kucoin', 'gate', 'mexc']);
const MAX_REST_MS = 15 * 60_000;

export class MarketRouter {
  private health = new Map<SourceId, Health>();

  constructor(
    private readonly sources: Partial<Record<SourceId, MarketSource>>,
    private readonly http: Http,
    private readonly now: () => number = Date.now,
  ) {}

  /** Sources currently resting after errors (for the settings screen). */
  status(): { source: SourceId; failures: number; restingFor: number; lastError?: string }[] {
    const t = this.now();
    return [...this.health.entries()].map(([source, h]) => ({
      source,
      failures: h.failures,
      restingFor: Math.max(0, h.restUntil - t),
      lastError: h.lastError,
    }));
  }

  private available(id: SourceId): boolean {
    if (!this.sources[id]) return false;
    const h = this.health.get(id);
    return !h || h.restUntil <= this.now();
  }

  /**
   * The person asked for fresh prices: sources resting because the phone was offline are asked
   * again at once. A source that refused (rate limit, error) keeps resting.
   */
  wake() {
    for (const [id, h] of this.health) if (h.offline) this.health.delete(id);
  }

  private ok(id: SourceId) {
    this.health.delete(id);
  }

  private fail(id: SourceId, error: unknown) {
    const h = this.health.get(id) ?? { failures: 0, restUntil: 0 };
    h.failures += 1;
    h.restUntil = this.now() + Math.min(MAX_REST_MS, REST_MS * 2 ** (h.failures - 1));
    h.lastError = error instanceof Error ? error.message : String(error);
    h.offline =
      error instanceof MarketError && (error.kind === 'network' || error.kind === 'timeout');
    this.health.set(id, h);
  }

  async quotes(instruments: readonly Instrument[]): Promise<QuoteResult> {
    const quotes = new Map<string, Quote>();
    const failed = new Map<string, string>();
    let attempts = 0;
    let networkFailures = 0;

    // Multipliers (USD/TRY for an index in USD) are priced first.
    const deps = new Map<string, Instrument>();
    for (const i of instruments) {
      for (const s of i.sources) {
        if (!s.times) continue;
        const dep = instruments.find((x) => x.id === s.times) ?? instrumentFor(s.times);
        if (dep) deps.set(dep.id, dep);
      }
    }

    const run = async (list: readonly Instrument[]) => {
      let pending = [...list];
      const depth = Math.max(0, ...list.map((i) => i.sources.length));
      for (let k = 0; k < depth && pending.length; k++) {
        const groups = new Map<SourceId, { inst: Instrument; ref: SourceRef }[]>();
        const waiting: Instrument[] = [];
        for (const inst of pending) {
          const ref = inst.sources[k];
          if (!ref || !this.available(ref.source)) {
            waiting.push(inst);
            continue;
          }
          if (ref.times && !quotes.has(ref.times)) {
            waiting.push(inst);
            continue;
          }
          groups.set(ref.source, [...(groups.get(ref.source) ?? []), { inst, ref }]);
        }
        pending = waiting;
        for (const [sourceId, items] of groups) {
          attempts++;
          try {
            const got = await this.sources[sourceId]!.quotes(
              items.map((x) => x.ref.ref),
              this.http,
            );
            if (got.throttled) this.fail(sourceId, got.throttled);
            else this.ok(sourceId);
            for (const { inst, ref } of items) {
              const q = got.get(ref.ref);
              if (q) quotes.set(inst.id, { ...derive(q, ref, quotes), source: sourceId });
              else pending.push(inst);
            }
          } catch (e) {
            if (e instanceof MarketError && e.kind === 'network') networkFailures++;
            this.fail(sourceId, e);
            for (const { inst } of items) {
              pending.push(inst);
              failed.set(inst.id, e instanceof Error ? e.message : String(e));
            }
          }
        }
      }
      for (const inst of pending) if (!failed.has(inst.id)) failed.set(inst.id, 'Fiyat bulunamadı');
    };

    await run([...deps.values()]);
    await run(instruments.filter((i) => !deps.has(i.id)));
    for (const id of quotes.keys()) failed.delete(id);
    for (const id of deps.keys()) if (!instruments.some((i) => i.id === id)) quotes.delete(id);
    return { quotes, failed, offline: attempts > 0 && networkFailures === attempts };
  }

  /**
   * Daily closes from the first source that has any, with that source's splits.
   *
   * `whole`: the whole history is wanted. Each source is asked from its own oldest day
   * (`earliest`), and when the first one's prices start later than asked, the days before
   * come from the sources behind it and the instrument's `olderSources`, kept only where their
   * price meets the first source's where they join (`joins`).
   */
  async history(
    inst: Instrument,
    from: string,
    to: string,
    { whole = false }: { whole?: boolean } = {},
  ): Promise<SourceHistory & { source: SourceId }> {
    let last: unknown = new MarketError('not_found', `${inst.name}: kaynak yok`);
    for (const ref of inst.sources) {
      if (!this.available(ref.source)) {
        const resting = this.health.get(ref.source);
        if (resting?.lastError) last = new MarketError('http', resting.lastError);
        continue;
      }
      try {
        const src = this.sources[ref.source]!;
        const floor = src.earliest?.(to, ref.ref);
        const a = floor && floor > from ? floor : from;
        if (a > to) continue;
        const h = await src.history(ref.ref, a, to, this.http);
        this.ok(ref.source);
        if (h.closes.length === 0) continue;
        let closes = h.closes.map((c) => scaleClose(c, ref.scale ?? 1));
        if (inst.market === 'INDEX' && inst.currency === 'TRY') closes = redenominated(closes);
        if (ref.times) {
          const dep = instrumentFor(ref.times);
          if (!dep) continue;
          // The multiplier needs its own history, from a week earlier to carry a close in.
          const m = await this.history(dep, addDays(from, -7), to);
          closes = multiply(closes, m.closes);
        }
        // An exchange lists a coin later than CoinGecko tracks it: the days before its first
        // candle come from the sources behind it.
        const rest = inst.sources.slice(inst.sources.indexOf(ref) + 1);
        if (whole && closes[0].date > from) {
          // Each source behind, on its own; the one reaching furthest back that joins wins.
          const first = closes[0];
          let best: DailyClose[] = [];
          for (const b of [...rest, ...(inst.olderSources ?? [])]) {
            // A source that cannot go back before the first close is not asked.
            const reach = this.sources[b.source]?.earliest?.(first.date, b.ref);
            if (reach && reach >= first.date) continue;
            const o = await this.history(
              { ...inst, sources: [b], olderSources: undefined },
              from,
              first.date,
            ).catch(() => null);
            const upTo = o?.closes.filter((c) => c.date <= first.date) ?? [];
            if (!joins(upTo, first)) continue;
            const older = upTo.filter((c) => c.date < first.date);
            if (older.length && (!best.length || older[0].date < best[0].date)) best = older;
          }
          closes = [...best, ...closes];
        } else if (PARTIAL_SOURCES.has(ref.source) && closes[0].date > from && rest.length) {
          const older = await this.history(
            { ...inst, sources: rest },
            from,
            addDays(closes[0].date, -1),
          )
            .then((o) => o.closes.filter((c) => c.date < closes[0].date))
            .catch(() => []);
          closes = [...older, ...closes];
        }
        return { ...h, closes, source: ref.source };
      } catch (e) {
        last = e;
        if (!(e instanceof MarketError && e.kind === 'not_found')) this.fail(ref.source, e);
      }
    }
    throw last;
  }

  /**
   * Intraday bars from `from` on, from the first source that has intraday data. No bars
   * from a source that answered (a market that has not opened today) is a valid answer.
   * Funds have no intraday prices: an empty list.
   */
  async bars(
    inst: Instrument,
    span: BarSpan,
    from: number,
  ): Promise<{ bars: Bar[]; source: SourceId | null; four?: Bar[] }> {
    if (venueOf(inst) === 'TEFAS') return { bars: [], source: null };
    let last: unknown = null;
    let answered: SourceId | null = null;
    for (const ref of inst.sources) {
      const src = this.sources[ref.source];
      if (!src?.bars || !this.available(ref.source)) continue;
      try {
        let bars = await src.bars(ref.ref, span, from, this.http);
        this.ok(ref.source);
        answered ??= ref.source;
        if (bars.length === 0) continue;
        // Real 4-hour candles where the hourly bars are only prices (a failure keeps those).
        // (Its source gives 30 days at most, however far back the bars go.)
        let four =
          span !== 'day' && src.candles4h
            ? await src
                .candles4h(ref.ref, Math.max(from, Date.now() - 30 * 86_400_000), this.http)
                .catch(() => undefined)
            : undefined;
        if (ref.scale) {
          bars = bars.map((b) => scaleBar(b, ref.scale!));
          four = four?.map((b) => scaleBar(b, ref.scale!));
        }
        if (ref.times) {
          const dep = instrumentFor(ref.times);
          if (!dep) continue;
          const m = await this.bars(dep, span, from - 24 * 3_600_000);
          bars = multiplyBars(bars, m.bars);
          four = four && multiplyBars(four, m.bars);
          if (bars.length === 0) continue;
        }
        if (four?.length) return { bars, source: ref.source, four: withTail(four, bars) };
        return { bars, source: ref.source };
      } catch (e) {
        last = e;
        if (!(e instanceof MarketError && e.kind === 'not_found')) this.fail(ref.source, e);
      }
    }
    if (answered) return { bars: [], source: answered };
    if (last) throw last;
    return { bars: [], source: null };
  }
}

const FOUR_HOURS = 4 * 3_600_000;

/**
 * The 4-hour candles followed by the one still forming, made from the hourly bars after the
 * last finished candle (a source lists only finished ones).
 */
export function withTail(four: readonly Bar[], hourly: readonly Bar[]): Bar[] {
  const out = four.map((b) => ({ ...b }));
  const end = out.length ? out[out.length - 1].t + FOUR_HOURS : -Infinity;
  for (const b of hourly) {
    if (b.t < end) continue;
    const t = Math.floor(b.t / FOUR_HOURS) * FOUR_HOURS;
    const cur = out[out.length - 1];
    if (cur && cur.t === t) {
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
    } else out.push({ ...b, t });
  }
  return out;
}

/** The day Borsa İstanbul's indices lost two zeros (BIST 100: 119.267 → 1.192,67). */
export const INDEX_REDENOMINATION = '2020-07-27';

/**
 * A lira index's days before 27 July 2020 written in the new points: a source that kept the
 * old ones (a hundred times larger) jumps down a hundredfold across that day. Untouched when
 * there is no such jump.
 */
export function redenominated(closes: DailyClose[]): DailyClose[] {
  const k = closes.findIndex((c) => c.date >= INDEX_REDENOMINATION);
  if (k <= 0) return closes;
  if (!(closes[k - 1].close / closes[k].close > 30)) return closes;
  return closes.map((c, i) => (i < k ? scaleClose(c, 0.01) : c));
}

function scaleClose(c: DailyClose, f: number): DailyClose {
  if (f === 1) return c;
  const out: DailyClose = { date: c.date, close: c.close * f };
  if (c.open !== undefined) out.open = c.open * f;
  if (c.high !== undefined) out.high = c.high * f;
  if (c.low !== undefined) out.low = c.low * f;
  return out;
}

function scaleBar(b: Bar, f: number): Bar {
  return { t: b.t, open: b.open * f, high: b.high * f, low: b.low * f, close: b.close * f };
}

/**
 * Multiplies each bar by the other series' close at that moment (the last bar at or before
 * it; the first one for bars before it starts). An index in USD × USD/TRY.
 */
export function multiplyBars(bars: readonly Bar[], by: readonly Bar[]): Bar[] {
  if (by.length === 0) return [];
  let j = 0;
  return bars.map((b) => {
    while (j + 1 < by.length && by[j + 1].t <= b.t) j++;
    return scaleBar(b, by[j].close);
  });
}

function derive(q: SourceQuote, ref: SourceRef, known: Map<string, Quote>): SourceQuote {
  const scale = ref.scale ?? 1;
  const m = ref.times ? known.get(ref.times) : undefined;
  const f = m?.price ?? 1;
  const fPrev = m ? (m.prevClose ?? m.price) : 1;
  return {
    price: q.price * scale * f,
    prevClose: q.prevClose === null ? null : q.prevClose * scale * fPrev,
    time: m ? Math.min(q.time, m.time) : q.time,
    delayMinutes: Math.max(q.delayMinutes, m?.delayMinutes ?? 0),
    endOfDay: q.endOfDay || m?.endOfDay,
  };
}

/**
 * Multiplies each close by the other series' close on that day (or the last one before).
 * The day's open, high and low are left out: the product's own extremes are unknown.
 */
export function multiply(closes: DailyClose[], by: DailyClose[]): DailyClose[] {
  const sorted = [...by].sort((a, b) => (a.date < b.date ? -1 : 1));
  let j = 0;
  let last: number | null = null;
  const out: DailyClose[] = [];
  for (const c of [...closes].sort((a, b) => (a.date < b.date ? -1 : 1))) {
    while (j < sorted.length && sorted[j].date <= c.date) last = sorted[j++].close;
    if (last !== null) out.push({ date: c.date, close: c.close * last });
  }
  return out;
}

/** How far two sources' closes may differ where they join (the same day, or a day apart). */
const JOIN_TOLERANCE = 0.08;

/**
 * Whether older closes from another source meet `first` (the first close of the source in
 * front): the same day's close, or the last one before it, within 8%. Days that do not meet
 * are a different instrument behind the same symbol (or a different quote), so they are
 * dropped rather than joined.
 */
export function joins(older: readonly DailyClose[], first: DailyClose): boolean {
  let at: DailyClose | undefined;
  for (const c of older) if (c.date <= first.date) at = c;
  if (!at || !(at.close > 0) || !(first.close > 0)) return false;
  if (Date.parse(first.date) - Date.parse(at.date) > 7 * 86_400_000) return false;
  return Math.abs(at.close / first.close - 1) <= JOIN_TOLERANCE;
}
