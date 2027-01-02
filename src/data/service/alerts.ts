import { tradingDay, venueOf } from '../market/session';
import { firedAlarms, summaryDue, type AlarmPrice, type AlarmRule } from '@/domain/alerts';
import { trDay } from '@/domain/order';
import {
  formatMoney,
  formatPercent,
  formatPrice,
  type CurrencyCode,
  formatNumber,
} from '@/utils/format';

import type { SqlDriver } from '../db/driver';
import type { EngineOptions } from '../engine';
import { instrumentFor, type Instrument } from '../market/instruments';
import { getAssets } from '../repo/assets';
import {
  getNotifyState,
  loadAlerts,
  markFired,
  setNotifyState,
  type Alert,
  saveAlert,
} from '../repo/alerts';
import { loadQuotes, loadSplits } from '../repo/market';
import { getPortfolio, listPortfolios } from '../repo/portfolios';
import { buildPortfolioView, type PortfolioView } from '../view/portfolioView';
import { loadPortfolioData } from './load';
import { quoteNeeds } from './quoteNeeds';

/**
 * Checks the alarms and the other notifications (docs/01 §6.20): in the background every
 * ~15 minutes (Android decides the exact moment) and in the foreground after price updates.
 *
 * Nothing here talks to the phone: notes are handed to `send`, so the checks are tested in Node.
 */
export interface NotifyPrefs {
  /** New KAP filings about held or watched instruments. */
  kap: boolean;
  /** Routine filings too (weekly reports, repo contracts). */
  kapRoutine: boolean;
  /** The day's summary, and when (minutes after midnight, Türkiye). */
  summary: boolean;
  summaryAt: number;
  /** The portfolio the summary is about (null: the first own one). */
  portfolioId: string | null;
  /** Tutarları gizle: notes carry percentages only. */
  privacy: boolean;
}

export interface Note {
  /** Stable per subject, so a newer note replaces an older one of the same alarm. */
  id: string;
  channel: 'alarm' | 'summary' | 'kap';
  title: string;
  body: string;
  /** The screen a tap opens. */
  url: string;
}

export interface CheckDeps {
  now?: number;
  engine?: EngineOptions;
  depositRate?: number;
  /** Fetches fresh quotes for these instruments (background); absent: stored prices only. */
  refresh?: (instruments: Instrument[]) => Promise<void>;
  send: (note: Note) => Promise<void>;
  /** False when the phone does not let the app notify: nothing is marked as told. */
  canNotify?: boolean;
}

export interface CheckReport {
  fired: string[];
  notes: number;
}

const KAP_SINCE = 'kap_since';
const SUMMARY_DAY = 'summary_day';
/** At most this many KAP notes at once; more are folded into one. */
const KAP_NOTES = 3;

const pctText = (r: number) => formatPercent(r, { decimals: 1, sign: 'always' });

/** Whether there is anything to check (the background task is registered only then). */
export function wantsChecks(alerts: readonly Alert[], prefs: NotifyPrefs): boolean {
  return prefs.kap || prefs.summary || alerts.some((a) => a.enabled);
}

export async function checkNotifications(
  db: SqlDriver,
  prefs: NotifyPrefs,
  deps: CheckDeps,
): Promise<CheckReport> {
  const now = deps.now ?? Date.now();
  const alerts = (await loadAlerts(db)).filter((a) => a.enabled);
  const today = trDay(now);
  const lastSummary = await getNotifyState(db, SUMMARY_DAY);
  const wantSummary = prefs.summary && summaryDue(prefs.summaryAt, lastSummary, now);

  // Which portfolios must be valued: those with a move alarm, and the summary's.
  // The summary's portfolio: the one chosen on the Portföy screen, else the first own one.
  const all = await listPortfolios(db);
  const summaryId =
    (prefs.portfolioId && all.some((p) => p.id === prefs.portfolioId)
      ? prefs.portfolioId
      : all.find((p) => p.kind === 'user')?.id) ?? null;
  const portfolioIds = new Set(
    alerts.flatMap((a) => (a.kind === 'portfolio' && a.portfolioId ? [a.portfolioId] : [])),
  );
  if (wantSummary && summaryId) portfolioIds.add(summaryId);
  const assetIds = [
    ...new Set(alerts.flatMap((a) => (a.kind !== 'portfolio' && a.assetId ? [a.assetId] : []))),
  ];

  const loadView = async (id: string): Promise<PortfolioView | null> => {
    const data = await loadPortfolioData(db, id, {
      now: new Date(now),
      engine: deps.engine,
      depositRate: deps.depositRate,
    });
    return data ? buildPortfolioView(data) : null;
  };

  // Fresh prices first (background): the alarms' assets, and what the portfolios hold.
  if (deps.refresh && (assetIds.length || portfolioIds.size)) {
    const held: (PortfolioView | null)[] = [];
    for (const pid of portfolioIds) held.push(await loadView(pid));
    const instruments = quoteNeeds(held, assetIds);
    if (instruments.length) await deps.refresh(instruments).catch(() => undefined);
  }

  // Without the permission a note would be lost: the alarms stay for when it is given.
  if (deps.canNotify === false) return { fired: [], notes: 0 };

  const views = new Map<string, PortfolioView>();
  for (const pid of portfolioIds) {
    const v = await loadView(pid);
    if (v) views.set(pid, v);
  }

  let notes = 0;
  const send = async (n: Note) => {
    await deps.send(n);
    notes++;
  };

  // ── Alarms ──
  // A split changes the price's scale: the level set before it moves with it.
  const splits = await loadSplits(db, assetIds);
  for (const a of alerts) {
    if (a.kind !== 'price' || !a.assetId) continue;
    const since = trDay(a.createdAt);
    const ratio = splits
      .filter((x) => x.assetId === a.assetId && x.date > since && x.date <= today)
      .reduce((r, x) => r * (Number(x.ratio) > 0 ? Number(x.ratio) : 1), 1);
    if (ratio === 1) continue;
    const before = a.value;
    a.value = Number((before / ratio).toPrecision(8));
    a.createdAt = now;
    await saveAlert(db, a);
    const symbol = symbolOf(a.assetId);
    await send({
      id: `split-${a.id}`,
      channel: 'alarm',
      title: `${symbol} bölündü: alarm seviyesi güncellendi`,
      body: `Seviye ${formatNumber(before)} → ${formatNumber(a.value)}`,
      url: `/varlik/${encodeURIComponent(a.assetId)}`,
    });
  }

  const quotes = await loadQuotes(db, assetIds);
  const prices = new Map<string, AlarmPrice>();
  for (const [id, q] of quotes) {
    const venue = venueOf(instrumentFor(id) ?? { id, market: 'FX' });
    prices.set(id, {
      price: q.price,
      prevClose: q.prevClose,
      time: q.time,
      day: tradingDay(venue, q.time),
      today: tradingDay(venue, now),
    });
  }
  const portfolioChange = new Map<string, number>();
  for (const [id, v] of views) {
    if (v.summary.dailyChangeRatio !== null && v.holdings.some((h) => h.quantity > 0))
      portfolioChange.set(id, v.summary.dailyChangeRatio);
  }
  const rules: AlarmRule[] = alerts.map((a) => ({
    id: a.id,
    kind: a.kind,
    target: (a.kind === 'portfolio' ? a.portfolioId : a.assetId) ?? '',
    direction: a.direction,
    value: a.value,
    repeat: a.repeat,
    enabled: a.enabled,
    firedDay: a.firedDay,
  }));
  const fired = firedAlarms(rules, prices, portfolioChange, now);
  if (fired.length) {
    const assets = await getAssets(db, assetIds);
    for (const f of fired) {
      const a = alerts.find((x) => x.id === f.id)!;
      if (a.kind === 'portfolio') {
        const v = views.get(a.portfolioId ?? '');
        const p = await getPortfolio(db, a.portfolioId ?? '');
        const name = p?.name ?? 'Portföy';
        const money = prefs.privacy
          ? ''
          : `${formatMoney(v?.summary.dailyChange ?? 0, { decimals: 0, sign: 'always' })} · toplam ${formatMoney(v?.summary.totalValue ?? 0, { decimals: 0 })}`;
        await send({
          id: `alert-${a.id}`,
          channel: 'alarm',
          title: `${name} bugün ${pctText(f.change ?? 0)}`,
          body: [money, `Alarmın: günlük %${formatPercentPlain(a.value)} hareket`]
            .filter(Boolean)
            .join(' · '),
          url: '/',
        });
        continue;
      }
      const asset = assets.get(a.assetId ?? '');
      const symbol = asset?.symbol ?? symbolOf(a.assetId ?? '');
      const currency = (asset?.currency ?? 'TRY') as CurrencyCode;
      const price = formatPrice(f.price ?? 0, currency);
      const day = f.change !== null ? ` · bugün ${pctText(f.change)}` : '';
      const url = `/varlik/${encodeURIComponent(a.assetId ?? '')}`;
      if (a.kind === 'price') {
        const level = formatPrice(a.value, currency);
        await send({
          id: `alert-${a.id}`,
          channel: 'alarm',
          title: `${symbol} ${level} ${a.direction === 'down' ? 'altına indi' : 'üstüne çıktı'}`,
          body: `Şu an ${price}${day}`,
          url,
        });
      } else {
        await send({
          id: `alert-${a.id}`,
          channel: 'alarm',
          title: `${symbol} bugün ${pctText(f.change ?? 0)}`,
          body: `Fiyat ${price} · alarmın: günlük %${formatPercentPlain(a.value)} hareket`,
          url,
        });
      }
    }
    await markFired(
      db,
      fired.map((f) => ({ id: f.id, at: now, day: f.day, off: f.off })),
    );
  }

  // ── The day's summary ──
  if (wantSummary && summaryId) {
    const v = views.get(summaryId);
    const held = v?.holdings.filter((h) => h.quantity > 0) ?? [];
    if (v && held.length) {
      const p = await getPortfolio(db, summaryId);
      const ranked = held
        .map((h) => {
          const before = h.valueTRY - h.dailyChangeTRY;
          return { symbol: h.symbol, r: before > 0 ? h.dailyChangeTRY / before : 0 };
        })
        .sort((x, y) => y.r - x.r);
      const best = ranked[0];
      const worst = ranked[ranked.length - 1];
      const ratio = v.summary.dailyChangeRatio ?? 0;
      const parts = [
        prefs.privacy
          ? null
          : `${formatMoney(v.summary.dailyChange, { decimals: 0, sign: 'always' })} · toplam ${formatMoney(v.summary.totalValue, { decimals: 0 })}`,
        best ? `en iyi ${best.symbol} ${pctText(best.r)}` : null,
        worst && worst !== best ? `en zayıf ${worst.symbol} ${pctText(worst.r)}` : null,
      ];
      await send({
        id: 'summary',
        channel: 'summary',
        title: `Günün özeti · ${p?.name ?? 'Portföy'} ${pctText(ratio)}`,
        body: parts.filter(Boolean).join(' · '),
        url: '/',
      });
    }
    await setNotifyState(db, SUMMARY_DAY, today);
  }

  // ── KAP ──
  if (prefs.kap) {
    const since = Number((await getNotifyState(db, KAP_SINCE)) ?? NaN);
    if (!Number.isFinite(since)) {
      // Switched on just now: from here on, not the filings already on the phone.
      await setNotifyState(db, KAP_SINCE, String(now));
    } else {
      const rows = await db.all<{
        id: string;
        title: string;
        fetched_at: number;
        symbol: string | null;
      }>(
        `SELECT n.id, n.title, n.fetched_at,
                (SELECT a.symbol FROM news_asset na JOIN asset a ON a.id = na.asset_id
                  WHERE na.news_id = n.id ORDER BY na.strength DESC LIMIT 1) AS symbol
           FROM news n
          WHERE n.source IN ('kap', 'kapfund') AND n.fetched_at > ?
            ${prefs.kapRoutine ? '' : 'AND n.routine = 0'}
            AND EXISTS (SELECT 1 FROM news_asset na WHERE na.news_id = n.id)
          ORDER BY n.published_at DESC`,
        [since],
      );
      if (rows.length > KAP_NOTES) {
        const symbols = [...new Set(rows.map((r) => r.symbol).filter(Boolean))].slice(0, 5);
        await send({
          id: 'kap',
          channel: 'kap',
          title: `KAP · ${rows.length} yeni bildirim`,
          body: symbols.join(', '),
          url: '/haberler',
        });
      } else {
        for (const r of rows) {
          await send({
            id: `kap-${r.id}`,
            channel: 'kap',
            title: `KAP · ${r.symbol ?? 'bildirim'}`,
            body: r.title,
            url: '/haberler',
          });
        }
      }
      if (rows.length) {
        const latest = Math.max(...rows.map((r) => r.fetched_at));
        await setNotifyState(db, KAP_SINCE, String(latest));
      }
    }
  }

  return { fired: fired.map((f) => f.id), notes };
}

/** %5, %2,5 (no sign). */
function formatPercentPlain(r: number): string {
  return formatPercent(r, { decimals: r * 100 === Math.round(r * 100) ? 0 : 1 }).replace('%', '');
}

/** BIST:THYAO → THYAO (an asset not stored yet). */
const symbolOf = (id: string) => instrumentFor(id)?.symbol ?? id.split(':').pop() ?? id;
