/**
 * Ucuzluk on an asset's chart: finds the tested system for the asset, reads the dollar rate for
 * BIST, and computes the weekly answers in slices (newest first) so the screen stays responsive.
 * Answers are kept for the session: an asset's past weeks never change.
 */
import { useEffect, useMemo, useState } from 'react';

import { getDatabase } from '@/data/database';
import { getMarketRouter } from '@/data/market';
import { fxInstrumentId } from '@/data/market/instruments';
import type { DailyClose } from '@/data/market/types';
import { loadDays } from '@/data/repo/prices';
import { syncWholeHistory } from '@/data/service/market';
import type { Market } from '@/domain/types';
import { dayNumber } from '@/science/ucuzluk/features';
import {
  levelsByDay,
  poolOf,
  prepareSeries,
  seriesFor,
  supportFor,
  type Prices,
  type Support,
  type UcuzlukSeries,
} from '@/science/ucuzluk';
import { walkSteps, type WeekAnswer } from '@/science/ucuzluk/model';
import type { Pool } from '@/science/ucuzluk/pool';

export interface Ucuzluk {
  support: Support;
  /** Waiting for the dollar rate, computing, done, or the rate could not be had. */
  status: 'off' | 'loading' | 'computing' | 'ready' | 'noRate';
  pool: Pool | null;
  series: UcuzlukSeries | null;
  /** Answered weeks, oldest first. */
  answers: WeekAnswer[];
  /** Level 1…4 per chart date (missing: no answer). */
  byDate: Map<string, number>;
  /** Said in the legend where there is no level. */
  note: string;
}

const done = new Map<string, WeekAnswer[]>();

const toPrices = (list: readonly DailyClose[]): Prices => ({
  days: list.map((d) => dayNumber(d.date)),
  closes: list.map((d) => d.close),
});

/** Runs the walk for about `budget` ms per slice, then lets the screen breathe. */
const SLICE_MS = 40;
const PUBLISH_MS = 500;

export function useUcuzluk(
  on: boolean,
  id: string,
  market: Market,
  list: readonly DailyClose[],
  { offline = false }: { offline?: boolean } = {},
): Ucuzluk {
  const support = useMemo(() => supportFor(market, id), [market, id]);
  const [usd, setUsd] = useState<{ prices: Prices | null } | null>(null);
  const [run, setRun] = useState<{ key: string; answers: WeekAnswer[]; finished: boolean } | null>(
    null,
  );
  const needsRate = on && support.ok && support.dollars;

  // The dollar rate (BIST is read in dollars): what is stored, then the whole history once.
  useEffect(() => {
    if (!needsRate) return;
    let alive = true;
    (async () => {
      const db = await getDatabase();
      const rate = fxInstrumentId('USD');
      let rows = await loadDays(db, rate);
      if (alive && rows.length) setUsd({ prices: toPrices(rows) });
      if (!offline) {
        const added = await syncWholeHistory(db, getMarketRouter(), rate).catch(() => 0);
        if (added > 0 || rows.length === 0) rows = await loadDays(db, rate);
      }
      if (alive) setUsd({ prices: rows.length ? toPrices(rows) : null });
    })().catch(() => {
      if (alive) setUsd({ prices: null });
    });
    return () => {
      alive = false;
    };
  }, [needsRate, offline]);

  const own = useMemo(() => toPrices(list), [list]);
  const series = useMemo(() => {
    if (!on || !support.ok || own.days.length < 2) return null;
    if (support.dollars && !usd?.prices) return null;
    const prices = seriesFor(support, own, usd?.prices ?? undefined);
    return prices && prices.days.length > 1 ? prepareSeries(support.group, prices) : null;
  }, [on, support, own, usd]);

  const key = series
    ? `${id}|${series.group}|${series.prices.days.length}|${series.prices.days[series.prices.days.length - 1]}|${series.prices.closes[series.prices.closes.length - 1]}`
    : '';

  useEffect(() => {
    if (!series || !support.ok) return;
    if (done.has(key)) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const answers: WeekAnswer[] = [];
    const steps = walkSteps(poolOf(series.group), series.prices.days, series.measures, {
      newestFirst: true,
      chunk: 8,
    });
    let published = Date.now();
    const tick = () => {
      if (!alive) return;
      const until = Date.now() + SLICE_MS;
      let finished = false;
      while (Date.now() < until) {
        const r = steps.next();
        if (r.done) {
          finished = true;
          break;
        }
        answers.push(...r.value);
      }
      if (finished) {
        const sorted = [...answers].sort((a, b) => a.day - b.day);
        done.set(key, sorted);
        setRun({ key, answers: sorted, finished: true });
        return;
      }
      if (Date.now() - published > PUBLISH_MS) {
        published = Date.now();
        setRun({ key, answers: [...answers].sort((a, b) => a.day - b.day), finished: false });
      }
      timer = setTimeout(tick, 0);
    };
    timer = setTimeout(tick, 0);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [key, series, support.ok]);

  const cached = key ? done.get(key) : undefined;
  const current = cached
    ? { key, answers: cached, finished: true }
    : run?.key === key && key
      ? run
      : null;
  const answers = current?.answers ?? NO_ANSWERS;
  const byDate = useMemo(() => {
    const out = new Map<string, number>();
    if (!answers.length) return out;
    const levels = levelsByDay(own.days, answers);
    list.forEach((d, i) => {
      if (Number.isFinite(levels[i])) out.set(d.date, levels[i]);
    });
    return out;
  }, [answers, own, list]);

  let status: Ucuzluk['status'];
  if (!on || !support.ok) status = 'off';
  else if (support.dollars && usd && !usd.prices) status = 'noRate';
  else if (!series) status = 'loading';
  else status = current?.finished ? 'ready' : 'computing';

  const note = !support.ok
    ? 'Yeterli bilgi yok'
    : status === 'noRate'
      ? 'Dolar kuru alınamadı'
      : status === 'ready'
        ? 'Yeterli bilgi yok'
        : 'Hesaplanıyor…';

  return {
    support,
    status,
    pool: support.ok ? poolOf(support.group) : null,
    series,
    answers,
    byDate,
    note,
  };
}

const NO_ANSWERS: WeekAnswer[] = [];
