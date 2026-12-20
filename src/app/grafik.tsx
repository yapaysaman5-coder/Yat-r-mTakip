/**
 * Tam ekran grafik (docs/01-PROJE-DOKUMANI.md §6.17, docs/02-HESAPLAMA-MOTORU.md §18.9): the
 * portfolio (or, with `?varlik=<id>`, one asset) on our own engine in navigate mode.
 *
 * - One finger moves the window, two fingers zoom, a double tap shows everything.
 * - A long press brings up the crosshair; with the ruler on, one finger measures.
 * - Çizgi / Alan / Mum, day-week-month candles, linear / log / % scale.
 * - Indicators (moving averages, bands, the fall from the peak, RSI), comparisons in Getiri
 *   mode, the goal line in Değer mode. The last choices are remembered.
 * - The screen follows the phone's rotation; the rotate button turns it by hand.
 */
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import {
  ChevronLeft,
  Info,
  PenLine,
  Ruler,
  RotateCw,
  SlidersHorizontal,
  type LucideIcon,
} from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isIntradayPeriod, type CandlePeriod } from '@/chart/core/candles';
import type { Drawing, DrawingKind } from '@/chart/core/drawings';
import { INDICATORS } from '@/chart/core/indicators';
import type { ScaleMode, Viewport } from '@/chart/core/types';
import {
  candlesAllowed,
  drawsBars,
  eventsOn,
  fullAssetModel,
  fullPortfolioModel,
  pointOf,
  scalesFor,
  type ChartType,
  type FullChart,
  type FullPalette,
  type IndicatorChoice,
  type LegendItem,
} from '@/chart/models/full';
import { priceSpan, sourceIndex, sourceRange, visibleRange } from '@/chart/models/fullReading';
import { markerId } from '@/chart/models/portfolio';
import { ChartView, NO_SELECTION, type ChartSelection } from '@/chart/render/ChartView';
import { pricesOf } from '@/chart/render/drawLayer';
import { chartTheme } from '@/chart/render/theme';
import { DrawingPanel, DrawToolbar, QtySheet, toolOf } from '@/components/chart/DrawingBar';
import { TxnRow } from '@/components/history/TxnRow';
import { useIntraday } from '@/components/home/useIntraday';
import { TxnDetailSheet } from '@/components/TxnDetailSheet';
import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import { instrumentFor } from '@/data/market/instruments';
import type { DailyClose } from '@/data/market/types';
import { loadDays } from '@/data/repo/prices';
import { loadAssetBars, type AssetBars } from '@/data/service/assetBars';
import {
  chartEvents,
  dayTime,
  homeChart,
  measure,
  type ChartEvent,
  type ChartMode,
  type HomeRange,
} from '@/data/view/chart';
import { rangeStartIndex, type HistoryItem } from '@/data/view/portfolioView';
import { trDay } from '@/domain';
import { longDate } from '@/chart/core/timeAxis';
import { dollarsAvailable, useDisplayView, usePortfolioView } from '@/state/portfolio';
import {
  DEFAULT_ASSET_CHART,
  DEFAULT_PORTFOLIO_CHART,
  useSettings,
  type FullChartPrefs,
} from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { alpha } from '@/theme/themes';
import type { ThemeColors } from '@/theme/types';
import { GUTTER, radius, space } from '@/theme/tokens';
import {
  AmountCurrency,
  ChangeBadge,
  Chip,
  IconButton,
  ListRow,
  Money,
  PressableScale,
  SegmentedControl,
  Sheet,
  Text,
  toast,
  Toggle,
} from '@/ui';
import {
  CURRENCY_SYMBOL,
  formatDate,
  formatDayMonthShort,
  formatPercent,
  formatTime,
  upperTR,
  type CurrencyCode,
} from '@/utils/format';

const NO_DRAWINGS: Drawing[] = [];

/** The asset chart's drawings (§6.17.1): kept per asset, the screen edits them. */
interface DrawSetup {
  drawings: Drawing[];
  setDrawings: (list: Drawing[]) => void;
  /** Units held now: a new position starts with this quantity. */
  holdingQty: number | null;
  currency: CurrencyCode;
  last: number | null;
}

const RANGES: HomeRange[] = ['1G', '1H', '1A', '3A', '6A', '1Y', 'YB', 'Tümü'];
const ASSET_RANGES: HomeRange[] = ['1A', '3A', '6A', '1Y', 'YB', 'Tümü'];
/** With hourly candles: the last day, week or month in view (30 days are loaded). */
const HOURLY_RANGES: HomeRange[] = ['1G', '1H', '1A'];
const HOURLY_SPAN: Partial<Record<HomeRange, number>> = {
  '1G': 86_400_000,
  '1H': 7 * 86_400_000,
  '1A': 30 * 86_400_000,
};

const MODES = [
  { key: 'value', label: 'Değer' },
  { key: 'pnl', label: 'K/Z' },
  { key: 'return', label: 'Getiri %' },
] as const;

const TYPES: { key: ChartType; label: string }[] = [
  { key: 'line', label: 'Çizgi' },
  { key: 'area', label: 'Alan' },
  { key: 'candles', label: 'Mum' },
];
const PERIODS: { key: CandlePeriod; label: string }[] = [
  { key: 'day', label: 'Gün' },
  { key: 'week', label: 'Hafta' },
  { key: 'month', label: 'Ay' },
];
/** An asset can also be read in hourly and four-hour candles (the last 30 days). */
const ASSET_PERIODS: { key: CandlePeriod; label: string }[] = [
  { key: 'hour', label: '1 sa' },
  { key: 'hour4', label: '4 sa' },
  { key: 'day', label: 'Gün' },
  { key: 'week', label: 'Hafta' },
  { key: 'month', label: 'Ay' },
];
const SCALES: Record<ScaleMode, string> = { linear: 'Doğrusal', log: 'Log', percent: '%' };

/** Indicator presets offered in the sheet. */
const PRESETS: { key: string; choice: IndicatorChoice; assetOnly?: boolean }[] = [
  { key: 'sma:20', choice: { id: 'sma', params: { n: 20 } } },
  { key: 'sma:50', choice: { id: 'sma', params: { n: 50 } } },
  { key: 'sma:200', choice: { id: 'sma', params: { n: 200 } } },
  { key: 'ema:20', choice: { id: 'ema', params: { n: 20 } } },
  { key: 'bollinger:20', choice: { id: 'bollinger', params: { n: 20, k: 2 } } },
  { key: 'drawdown', choice: { id: 'drawdown' } },
  { key: 'rsi:14', choice: { id: 'rsi', params: { n: 14 } }, assetOnly: true },
];
const keyOf = (c: IndicatorChoice) => (c.params?.n ? `${c.id}:${c.params.n}` : c.id);

function fullPalette(colors: ThemeColors, dark: boolean): FullPalette {
  return {
    up: colors.up,
    down: colors.down,
    upFill: alpha(colors.up, dark ? 0.28 : 0.2),
    downFill: alpha(colors.down, dark ? 0.28 : 0.2),
    base: colors.textTertiary,
    reference: colors.textTertiary,
    events: {
      deposit: colors.accent,
      withdraw: colors.warning,
      buy: colors.up,
      sell: colors.down,
      dividend: colors.accent2,
      fee: colors.textSecondary,
    },
    line: colors.accent,
    lineFill: alpha(colors.accent, dark ? 0.32 : 0.22),
    overlays: [colors.market.crypto, colors.market.fund, colors.market.fx, colors.market.cash],
    compare: [colors.market.bist, colors.market.crypto, colors.market.fund, colors.market.cash],
    goal: colors.accent2,
    cost: colors.textSecondary,
  };
}

/** Follow the phone's rotation here; back to portrait on the way out. */
function useRotation() {
  useEffect(() => {
    ScreenOrientation.unlockAsync().catch(() => undefined);
    return () => {
      ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(
        () => undefined,
      );
    };
  }, []);
  return async (landscape: boolean) => {
    try {
      await ScreenOrientation.lockAsync(
        landscape
          ? ScreenOrientation.OrientationLock.PORTRAIT_UP
          : ScreenOrientation.OrientationLock.LANDSCAPE,
      );
    } catch {
      // Not every platform can turn the screen (the web preview).
    }
  };
}

export default function FullChartScreen() {
  const { varlik } = useLocalSearchParams<{ varlik?: string }>();
  const id = varlik ? decodeURIComponent(varlik) : null;
  return id ? <AssetFull id={id} /> : <PortfolioFull />;
}

// ── Portfolio ────────────────────────────────────────────────────────────────

function PortfolioFull() {
  const { colors, dark } = useTheme();
  const lira = usePortfolioView();
  const view = useDisplayView();
  const prefs = useSettings((s) => s.portfolioChart) ?? DEFAULT_PORTFOLIO_CHART;
  const setPrefs = useSettings((s) => s.setChartPrefs);
  const set = (p: Partial<FullChartPrefs>) => setPrefs('portfolioChart', p);
  const mode = useSettings((s) => s.homeChartMode);
  const setMode = useSettings((s) => s.setHomeChartMode);
  const setCurrency = useSettings((s) => s.setDisplayCurrency);
  const privacy = useSettings((s) => s.privacyMode);
  const goals = useSettings((s) => s.goals[view.portfolio.id]);
  const [range, setRange] = useState<HomeRange>('1Y');
  const [sheet, setSheet] = useState(false);
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  const [records, setRecords] = useState<{ title: string; items: HistoryItem[] } | null>(null);

  const intradayRange = range === '1G' || range === '1H';
  const intraday = useIntraday(view, intradayRange ? range : null);
  const c = intradayRange ? homeChart(view, range, undefined, intraday) : homeChart(view, 'Tümü');
  const benchmarks =
    mode === 'return' && !intradayRange
      ? view.data.benchmarks.filter(
          (b) => prefs.compare.includes(b.key) && b.prices.length === c.values.length,
        )
      : [];
  const goal = view.currency === 'TRY' && prefs.goal && goals?.length ? goals[0].target : null;
  const events = chartEvents(c, view.history);
  const palette = fullPalette(colors, dark);
  const full = fullPortfolioModel(c, {
    mode,
    type: prefs.type,
    scale: prefs.scale,
    period: prefs.period,
    indicators: prefs.indicators,
    compare: benchmarks.map((b) => ({ key: b.key, name: b.name, values: b.prices })),
    goal,
    palette,
    events,
    symbol: CURRENCY_SYMBOL[view.currency],
    masked: privacy,
  });

  // The window opens on the chosen range (pan back for older days).
  const startDay = intradayRange ? 0 : rangeStartIndex(view.series.dates, range);
  const initialSpan = intradayRange
    ? undefined
    : full.candles
      ? full.candles.last.filter((i) => i >= startDay).length + 1
      : c.values.length - startDay;

  const onMarkers = (ids: string[]) => {
    const hit = eventsOn({ pointOf: (i) => pointOf(full, i) }, events).filter((e) =>
      ids.includes(markerId(e)),
    );
    const items = hit.flatMap((e) => e.items);
    if (items.length === 1) setDetail(items[0]);
    else if (items.length > 1) setRecords({ title: 'Kayıtlar', items });
  };

  const reading = (sel: ChartSelection, vp: Viewport): Reading | null => {
    const count = full.model.times.length;
    const [a, b] = visibleRange(vp, count);
    let from: number;
    let to: number;
    let label: string;
    let point: number | null = null;
    if (sel.range && sel.range[0] !== sel.range[1]) {
      [from, to] = sourceRange(full, sel.range[0], sel.range[1]);
      label = `ÖLÇÜM · ${spanOf(c.times[from], c.times[to], c.interval)}`;
    } else if (sel.cross !== null) {
      point = sourceIndex(full, sel.cross);
      from = sourceRange(full, a, b)[0];
      to = point;
      label = full.candles
        ? candleLabel(full, sel.cross)
        : upperTR(longDate(c.times[point], c.interval === 'day' ? 'day' : 'intraday'));
    } else {
      [from, to] = sourceRange(full, a, b);
      label = spanOf(c.times[from], c.times[to], c.interval);
    }
    const m = measure(c, from, to, mode);
    if (!m) return null;
    const at = point ?? to;
    const notes: string[] = [];
    if (point === null && m.days > 0) notes.push(`${m.days} gün`);
    if (point === null && m.maxDrawdown < -0.0005) {
      notes.push(`en derin düşüş ${formatPercent(m.maxDrawdown)}`);
    }
    if (sel.range && m.annual !== null) {
      notes.push(`yıllık hızı ${formatPercent(m.annual, { sign: 'always' })}`);
    }
    return {
      label,
      main: (
        <>
          {mode === 'value' ? (
            <Money value={c.values[at]} variant="title1" />
          ) : mode === 'pnl' ? (
            <Money value={m.amount} variant="title1" colorize sign="always" />
          ) : (
            <BigPct value={m.ratio} />
          )}
          {mode !== 'pnl' ? <ChangeBadge value={m.amount} kind="money" size="md" /> : null}
          {mode !== 'return' && m.ratio !== null ? <ChangeBadge value={m.ratio} size="md" /> : null}
          <Text variant="footnote" tone="secondary">
            {point !== null ? 'pencere başından' : sel.range ? 'arası' : 'görünen dönem'}
          </Text>
        </>
      ),
      extra:
        full.candles && sel.cross !== null && point !== null ? (
          <CandleOhlc full={full} k={sel.cross} mode={mode} />
        ) : mode === 'value' && point !== null ? (
          <Text variant="footnote" tone="secondary">
            Net yatırılan <Money value={c.netInvested[at]} variant="numS" tone="primary" />
          </Text>
        ) : notes.length > 0 ? (
          <Text variant="footnote" tone="secondary" numberOfLines={1}>
            {notes.join(' · ')}
          </Text>
        ) : null,
    };
  };

  const benchOptions = view.data.benchmarks.filter(
    (b) => b.prices.length === view.series.dates.length,
  );

  return (
    <AmountCurrency currency={view.currency}>
      <TxnDetailSheet item={detail} onClose={() => setDetail(null)} />
      <RecordsSheet
        value={records}
        onClose={() => setRecords(null)}
        onPick={(item) => {
          setRecords(null);
          setDetail(item);
        }}
      />
      <IndicatorSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        prefs={prefs}
        set={set}
        asset={false}
        compare={
          mode === 'return' && !intradayRange
            ? benchOptions.map((b) => ({ key: b.key, name: b.name }))
            : null
        }
        goal={mode === 'value' && view.currency === 'TRY' && goals?.length ? goals[0].target : null}
      />
      <FullLayout
        title={view.portfolio.name}
        top={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <SegmentedControl
              options={MODES}
              value={mode}
              onChange={(m: ChartMode) => setMode(m)}
              size="sm"
              style={{ flex: 1, maxWidth: 280 }}
            />
            {dollarsAvailable(lira) ? (
              <SegmentedControl
                options={[
                  { key: 'TRY', label: '₺' },
                  { key: 'USD', label: '$' },
                ]}
                value={view.currency}
                onChange={setCurrency}
                size="sm"
                style={{ width: 84 }}
              />
            ) : null}
          </View>
        }
        full={full}
        dataKey={`${view.portfolio.id}|${view.currency}|${range}|${mode}|${full.type}|${prefs.period}|${intraday ? 'i' : 'd'}`}
        initialSpan={initialSpan}
        reading={reading}
        onMarkers={onMarkers}
        ranges={RANGES}
        range={range}
        onRange={setRange}
        prefs={prefs}
        set={set}
        candles={candlesAllowed(c, mode)}
        candlesNote={
          intradayRange
            ? 'Mum günlük aralıklarda çizilir: 1A ve üstü.'
            : 'Değer modunda mum yok: para girişi yükseliş gibi görünürdü. K/Z ya da Getiri % seç.'
        }
        scales={scalesFor(mode)}
        onIndicators={() => setSheet(true)}
        accessibilityLabel={`${view.portfolio.name} tam ekran grafiği`}
      />
    </AmountCurrency>
  );
}

/** What the header reads: the visible window, the crosshair's point or the ruler's two points. */
interface Reading {
  label: string;
  /** The big figure with its badges. */
  main: ReactNode;
  /** One more line: candle prices, notes. */
  extra: ReactNode;
}

/** `12 AĞU 2026 → 25 KAS 2026`, or with times for intraday points. */
function spanOf(a: number, b: number, interval: 'day' | 'intraday'): string {
  const one = (t: number) =>
    interval === 'day'
      ? `${formatDayMonthShort(t)} ${formatDate(t).slice(-4)}`
      : `${formatDayMonthShort(t)} ${formatTime(t)}`;
  return upperTR(`${one(a)} → ${one(b)}`);
}

/** A candle's days: one day, or `7 EYL – 13 EYL 2026` for a week or a month. */
function candleLabel(full: FullChart, k: number): string {
  const c = full.candles!;
  if (c.period === 'hour') return upperTR(longDate(c.times[k], 'intraday'));
  if (c.period === 'hour4') {
    const start = Math.floor(c.times[k] / (4 * 3_600_000)) * 4 * 3_600_000;
    return upperTR(
      `4 saat · ${formatDayMonthShort(start)} ${formatTime(start)}–${formatTime(start + 4 * 3_600_000)}`,
    );
  }
  const to = dayTime(c.toDay[k]);
  if (c.period === 'day') return upperTR(longDate(to, 'day'));
  const from = dayTime(c.fromDay[k]);
  return upperTR(
    `${c.period === 'week' ? 'Hafta' : 'Ay'} · ${formatDayMonthShort(from)} – ${formatDayMonthShort(to)} ${formatDate(to).slice(-4)}`,
  );
}

/** One candle's open, high, low and close; in Getiri mode only the candle's own return. */
function CandleOhlc({ full, k, mode }: { full: FullChart; k: number; mode: ChartMode | 'price' }) {
  const c = full.candles!;
  const open = c.open[k];
  const close = c.close[k];
  const parts: [string, number][] = [
    ['A', open],
    ['Y', c.high[k]],
    ['D', c.low[k]],
    ['K', close],
  ];
  // In K/Z the candle is drawn on the gain itself, so its change is an amount, not a ratio.
  const ratio = mode === 'pnl' || open <= 0 ? null : close / open - 1;
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center', flexWrap: 'wrap' }}>
      {mode === 'return' ? (
        <Text variant="footnote" tone="secondary">
          Mumun getirisi
        </Text>
      ) : (
        parts.map(([l, v]) => (
          <Text key={l} variant="footnote" tone="secondary">
            {l} <Money value={v} variant="numS" tone="primary" sensitive={mode !== 'price'} />
          </Text>
        ))
      )}
      {ratio !== null ? (
        <Text variant="numS" tone={ratio >= 0 ? 'up' : 'down'}>
          {formatPercent(ratio, { sign: 'always' })}
        </Text>
      ) : mode === 'pnl' ? (
        <Money value={close - open} variant="numS" colorize sign="always" />
      ) : null}
    </View>
  );
}

function BigPct({ value }: { value: number | null }) {
  return (
    <Text variant="title1" tone={value === null ? 'secondary' : value >= 0 ? 'up' : 'down'}>
      {value === null ? '—' : formatPercent(value, { sign: 'always' })}
    </Text>
  );
}

// ── Asset ────────────────────────────────────────────────────────────────────

function AssetFull({ id }: { id: string }) {
  const { colors, dark } = useTheme();
  const view = usePortfolioView();
  const prefs = useSettings((s) => s.assetChart) ?? DEFAULT_ASSET_CHART;
  const setPrefs = useSettings((s) => s.setChartPrefs);
  const set = (p: Partial<FullChartPrefs>) => setPrefs('assetChart', p);
  const [range, setRange] = useState<HomeRange>('6A');
  const [sheet, setSheet] = useState(false);
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  const [records, setRecords] = useState<{ title: string; items: HistoryItem[] } | null>(null);
  const [days, setDays] = useState<{ id: string; days: DailyClose[] } | null>(null);
  const drawings = useSettings((s) => s.chartDrawings[id]) ?? NO_DRAWINGS;
  const setDrawings = useSettings((s) => s.setDrawings);
  const [hourlyRange, setHourlyRange] = useState<HomeRange>('1H');
  const [bars, setBars] = useState<{ id: string; data: AssetBars | null } | null>(null);
  const hourly = prefs.type === 'candles' && isIntradayPeriod(prefs.period);
  const market = view.data.assets.get(id)?.market ?? instrumentFor(id)?.market ?? 'BIST';
  const quoted = view.data.quotes[id]?.price;
  const livePrice = quoted !== undefined ? Number(quoted) : null;
  const illustrative = usesMockPrices() || view.data.portfolio.kind === 'demo';

  useEffect(() => {
    let alive = true;
    (async () => {
      const list = await loadDays(await getDatabase(), id);
      if (alive) setDays({ id, days: list });
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, view]);

  // Hourly bars, only while an hourly period is chosen.
  useEffect(() => {
    if (!hourly) return;
    let alive = true;
    (async () => {
      const own = days?.id === id ? days.days : [];
      const data = await loadAssetBars(id, {
        router: getMarketRouter(),
        market,
        illustrative,
        closes: new Map(own.map((d) => [d.date, d.close])),
        price: livePrice,
      });
      if (alive) setBars({ id, data });
    })().catch(() => {
      if (alive) setBars({ id, data: null });
    });
    return () => {
      alive = false;
    };
  }, [id, hourly, market, illustrative, livePrice, days]);

  const stored = view.data.assets.get(id);
  const inst = instrumentFor(id, stored?.name);
  const symbol = inst?.symbol ?? stored?.symbol ?? id;
  const holding = view.holdings.find((h) => h.assetId === id);
  const currency = (inst?.currency ?? stored?.currency ?? 'TRY') as CurrencyCode;
  const list = days?.id === id ? days.days : [];
  const dates = list.map((d) => d.date);
  const index = new Map(dates.map((d, i) => [d, i]));
  const loaded = bars?.id === id ? bars : null;
  const hourBars = hourly && loaded?.data ? loaded.data.bars : null;
  const onBars = drawsBars({ type: prefs.type, period: prefs.period, bars: hourBars });
  // A record's point: its day, or with hourly bars the bar it fell in.
  const pointOfRecord = (ts: string): number | undefined => {
    if (!onBars) return index.get(trDay(ts));
    const b = hourBars!;
    const t = new Date(ts).getTime();
    if (!(t >= b[0].t)) return undefined;
    let k = 0;
    while (k + 1 < b.length && b[k + 1].t <= t) k++;
    return k;
  };
  const history = view.history.filter((h) => h.assetId === id);
  const events: ChartEvent[] = [];
  for (const h of history) {
    const kind =
      h.type === 'BUY'
        ? 'buy'
        : h.type === 'SELL'
          ? 'sell'
          : h.type === 'DIVIDEND'
            ? 'dividend'
            : null;
    const i = pointOfRecord(h.ts);
    if (!kind || i === undefined) continue;
    const same = events.find((e) => e.index === i && e.kind === kind);
    if (same) same.items.push(h);
    else events.push({ index: i, kind, items: [h] });
  }
  const full = fullAssetModel(list, {
    type: prefs.type,
    scale: prefs.scale,
    period: prefs.period,
    indicators: prefs.indicators,
    palette: fullPalette(colors, dark),
    symbol: CURRENCY_SYMBOL[currency],
    cost: holding?.avgCost ?? null,
    events,
    bars: hourBars,
  });
  const close = onBars ? hourBars!.map((b) => b.close) : list.map((d) => d.close);
  const pointTimes = onBars ? hourBars!.map((b) => b.t) : dates.map(dayTime);
  const ranges = onBars ? HOURLY_RANGES : ASSET_RANGES;
  const shownRange = onBars ? hourlyRange : range;
  let initialSpan: number;
  if (onBars) {
    const lastT = pointTimes[pointTimes.length - 1];
    const from = lastT - (HOURLY_SPAN[hourlyRange] ?? 7 * 86_400_000);
    initialSpan = full.candles!.times.filter((t) => t >= from).length + 1;
  } else {
    const startDay = dates.length
      ? rangeStartIndex(dates, range === '1G' || range === '1H' ? '1A' : range)
      : 0;
    initialSpan = full.candles
      ? full.candles.last.filter((i) => i >= startDay).length + 1
      : dates.length - startDay;
  }
  const notice = !hourly
    ? null
    : !loaded
      ? 'Saatlik veriler yükleniyor…'
      : !onBars
        ? market === 'FUND'
          ? 'Fonların gün içi fiyatı yok; günlük mumlar gösteriliyor.'
          : 'Saatlik veriler alınamadı; günlük mumlar gösteriliyor.'
        : loaded.data?.illustrative
          ? 'Örnek portföy: saatlik mumlar temsilidir.'
          : null;

  const onMarkers = (ids: string[]) => {
    const hit = eventsOn({ pointOf: (i) => pointOf(full, i) }, events).filter((e) =>
      ids.includes(markerId(e)),
    );
    const items = hit.flatMap((e) => e.items);
    if (items.length === 1) setDetail(items[0]);
    else if (items.length > 1) setRecords({ title: 'Kayıtlar', items });
  };

  const reading = (sel: ChartSelection, vp: Viewport): Reading | null => {
    const count = full.model.times.length;
    if (count === 0) return null;
    const [a, b] = visibleRange(vp, count);
    let from: number;
    let to: number;
    let label: string;
    let point: number | null = null;
    if (sel.range && sel.range[0] !== sel.range[1]) {
      [from, to] = sourceRange(full, sel.range[0], sel.range[1]);
      label = `ÖLÇÜM · ${spanOf(pointTimes[from], pointTimes[to], onBars ? 'intraday' : 'day')}`;
    } else if (sel.cross !== null) {
      point = sourceIndex(full, sel.cross);
      from = sourceRange(full, a, b)[0];
      to = point;
      label = full.candles
        ? candleLabel(full, sel.cross)
        : upperTR(longDate(pointTimes[point], onBars ? 'intraday' : 'day'));
    } else {
      [from, to] = sourceRange(full, a, b);
      label = spanOf(pointTimes[from], pointTimes[to], onBars ? 'intraday' : 'day');
    }
    const span = priceSpan(
      close,
      from,
      to,
      full.candles
        ? onBars
          ? { high: hourBars!.map((b) => b.high), low: hourBars!.map((b) => b.low) }
          : { high: list.map((d) => d.high ?? d.close), low: list.map((d) => d.low ?? d.close) }
        : undefined,
    );
    if (!span) return null;
    const price = (v: number) => (
      <Money value={v} currency={currency} variant="numS" tone="primary" sensitive={false} />
    );
    return {
      label,
      main: (
        <>
          <Money value={close[to]} currency={currency} variant="title1" sensitive={false} />
          <ChangeBadge value={span.amount} kind="money" currency={currency} size="md" />
          {span.ratio !== null ? <ChangeBadge value={span.ratio} size="md" /> : null}
          <Text variant="footnote" tone="secondary">
            {point !== null ? 'pencere başından' : sel.range ? 'arası' : 'görünen dönem'}
          </Text>
        </>
      ),
      extra:
        full.candles && sel.cross !== null ? (
          <CandleOhlc full={full} k={sel.cross} mode="price" />
        ) : (
          <Text variant="footnote" tone="secondary">
            En yüksek {price(span.high)} · En düşük {price(span.low)}
          </Text>
        ),
    };
  };

  return (
    <AmountCurrency currency={currency}>
      <TxnDetailSheet item={detail} onClose={() => setDetail(null)} />
      <RecordsSheet
        value={records}
        onClose={() => setRecords(null)}
        onPick={(item) => {
          setRecords(null);
          setDetail(item);
        }}
      />
      <IndicatorSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        prefs={prefs}
        set={set}
        asset
        compare={null}
        goal={null}
      />
      <FullLayout
        title={symbol}
        full={full}
        dataKey={`${id}|${shownRange}|${full.type}|${prefs.period}|${list.length > 0}|${onBars}`}
        initialSpan={initialSpan}
        reading={reading}
        onMarkers={onMarkers}
        ranges={ranges}
        range={shownRange}
        onRange={onBars ? setHourlyRange : setRange}
        periods={ASSET_PERIODS}
        notice={notice}
        prefs={prefs}
        set={set}
        candles={list.length > 1}
        candlesNote={null}
        scales={['linear', 'log', 'percent']}
        onIndicators={() => setSheet(true)}
        draw={{
          drawings,
          setDrawings: (next) => setDrawings(id, next),
          holdingQty: holding && holding.quantity > 0 ? holding.quantity : null,
          currency,
          last: close.length ? close[close.length - 1] : null,
        }}
        empty={
          days && list.length < 2
            ? 'Bu varlığın fiyat geçmişi henüz yok; internet bağlantısıyla indirilir.'
            : null
        }
        accessibilityLabel={`${symbol} tam ekran fiyat grafiği`}
      />
    </AmountCurrency>
  );
}

// ── Shared parts ─────────────────────────────────────────────────────────────

function FullLayout({
  title,
  top,
  full,
  dataKey,
  initialSpan,
  reading,
  onMarkers,
  ranges,
  range,
  onRange,
  prefs,
  set,
  candles,
  candlesNote,
  scales,
  onIndicators,
  draw,
  periods = PERIODS,
  notice,
  empty,
  accessibilityLabel,
}: {
  title: string;
  top?: ReactNode;
  full: FullChart;
  dataKey: string;
  initialSpan?: number;
  reading: (sel: ChartSelection, vp: Viewport) => Reading | null;
  onMarkers: (ids: string[]) => void;
  ranges: HomeRange[];
  range: HomeRange;
  onRange: (r: HomeRange) => void;
  prefs: FullChartPrefs;
  set: (p: Partial<FullChartPrefs>) => void;
  candles: boolean;
  candlesNote: string | null;
  scales: ScaleMode[];
  onIndicators: () => void;
  draw?: DrawSetup;
  periods?: { key: CandlePeriod; label: string }[];
  /** A note under the legend (hourly data loading, illustrative…). */
  notice?: string | null;
  empty?: string | null;
  accessibilityLabel: string;
}) {
  const { colors, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const rotate = useRotation();
  const [ruler, setRuler] = useState(false);
  // Drawing: the tools row is open, the tool in hand, the selected drawing, the quantity
  // sheet's drawing, and the colour new drawings take (the last one picked).
  const [drawMode, setDrawMode] = useState(false);
  const [tool, setTool] = useState<DrawingKind | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [qtyFor, setQtyFor] = useState<string | null>(null);
  const [color, setColor] = useState(0);
  const magnet = useSettings((s) => s.drawingMagnet);
  const setMagnet = useSettings((s) => s.setDrawingMagnet);
  const [chartHeight, setChartHeight] = useState(0);
  const [selState, setSelState] = useState<{ key: string; sel: ChartSelection }>({
    key: '',
    sel: NO_SELECTION,
  });
  const [vp, setVp] = useState<Viewport>({ from: 0, to: full.model.times.length - 1 });
  const sel = selState.key === dataKey ? selState.sel : NO_SELECTION;
  // Dots and badges sit on the screen background here, not on a card.
  const theme = { ...chartTheme(colors, dark), surface: colors.bg };

  const drawings = draw?.drawings ?? NO_DRAWINGS;
  const picked = drawings.find((d) => d.id === selected) ?? null;
  const replace = (d: Drawing) =>
    draw?.setDrawings(
      drawings.some((x) => x.id === d.id)
        ? drawings.map((x) => (x.id === d.id ? d : x))
        : [...drawings, d],
    );
  const onDrawingCommit = (d: Drawing, created: boolean) => {
    if (!draw) return;
    let next = d;
    if (created) {
      // A new position is for what is held now; the tool is put down after one drawing.
      if ((d.kind === 'long' || d.kind === 'short') && d.qty === undefined && draw.holdingQty)
        next = { ...d, qty: draw.holdingQty };
      setTool(null);
      setSelected(d.id);
    }
    replace(next);
  };
  const removeDrawings = (ids: string[]) => {
    if (!draw || ids.length === 0) return;
    const before = drawings;
    draw.setDrawings(drawings.filter((d) => !ids.includes(d.id)));
    setSelected(null);
    toast.show({
      message: ids.length === 1 ? 'Çizim silindi' : `${ids.length} çizim silindi`,
      actionLabel: 'GERİ AL',
      onAction: () => draw.setDrawings(before),
    });
  };
  const pickTool = (k: DrawingKind | null) => {
    setTool(k);
    if (k) {
      setRuler(false);
      setSelected(null);
    }
  };

  const rangeChips = ranges.map((r) => (
    <PressableScale
      key={r}
      onPress={() => onRange(r)}
      haptic="selection"
      accessibilityRole="button"
      accessibilityState={{ selected: r === range }}
      accessibilityLabel={r}
      style={{
        paddingHorizontal: space.sm,
        height: 30,
        borderRadius: radius.pill,
        justifyContent: 'center',
        backgroundColor: r === range ? colors.accentSoft : 'transparent',
      }}>
      <Text variant="subhead" color={r === range ? colors.accent : colors.textSecondary}>
        {r}
      </Text>
    </PressableScale>
  ));
  const tools = (
    <>
      {TYPES.map((t) => (
        <Chip
          key={t.key}
          size="sm"
          label={t.label}
          selected={full.type === t.key}
          onPress={() => {
            if (t.key === 'candles' && !candles) {
              if (candlesNote) toast.show({ message: candlesNote });
              return;
            }
            set({ type: t.key });
          }}
          accessibilityLabel={
            t.key === 'candles' && !candles
              ? `Mum: ${candlesNote ?? 'yok'}`
              : `Grafik türü: ${t.label}`
          }
        />
      ))}
      <Divider />
      {full.type === 'candles'
        ? periods.map((p) => (
            <Chip
              key={p.key}
              size="sm"
              label={p.label}
              selected={prefs.period === p.key}
              onPress={() => set({ period: p.key })}
              accessibilityLabel={`Mum süresi: ${p.label}`}
            />
          ))
        : null}
      {full.type === 'candles' ? <Divider /> : null}
      {scales.length > 1
        ? scales.map((s) => (
            <Chip
              key={s}
              size="sm"
              label={SCALES[s]}
              selected={full.scale === s}
              onPress={() => set({ scale: s })}
              accessibilityLabel={`Ölçek: ${SCALES[s]}`}
            />
          ))
        : null}
      {scales.length > 1 ? <Divider /> : null}
      <Chip
        size="sm"
        icon={Ruler}
        label="Cetvel"
        selected={ruler}
        onPress={() => setRuler((r) => !r)}
        accessibilityLabel={ruler ? 'Cetveli kapat' : 'Cetvel: tek parmakla ölç'}
      />
      {draw ? (
        <Chip
          size="sm"
          icon={PenLine}
          label={drawings.length ? `Çiz (${drawings.length})` : 'Çiz'}
          onPress={() => {
            setDrawMode(true);
            setRuler(false);
          }}
          accessibilityLabel="Çizim araçları: yatay, trend, kanal, uzun ve kısa pozisyon"
        />
      ) : null}
    </>
  );
  const drawRow = draw ? (
    <DrawToolbar
      tool={tool}
      onTool={pickTool}
      magnet={magnet}
      onMagnet={setMagnet}
      count={drawings.length}
      onClearAll={() => removeDrawings(drawings.map((d) => d.id))}
      onDone={() => {
        setDrawMode(false);
        setTool(null);
      }}
    />
  ) : null;
  const drawing = draw && drawMode;
  const row = (children: ReactNode) => (
    <ScrollView
      horizontal
      style={{ flexGrow: 0, flexShrink: 0 }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.xs, alignItems: 'center', paddingHorizontal: GUTTER }}>
      {children}
    </ScrollView>
  );
  const read = full.model.times.length > 0 ? reading(sel, vp) : null;

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.bg,
        paddingTop: insets.top,
        paddingBottom: insets.bottom + space.xs,
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingHorizontal: GUTTER,
          paddingVertical: space.xs,
        }}>
        <BackButton />
        <Text
          variant="title3"
          numberOfLines={1}
          style={landscape ? { flexShrink: 1, maxWidth: 220 } : { flex: 1 }}>
          {title}
        </Text>
        {/* On its side the modes sit in the title row, to leave the height to the chart. */}
        {landscape ? <View style={{ flex: 1 }}>{top}</View> : null}
        <IconButton
          icon={SlidersHorizontal}
          accessibilityLabel="Göstergeler ve karşılaştırma"
          onPress={onIndicators}
        />
        <IconButton
          icon={RotateCw}
          accessibilityLabel={landscape ? 'Dikey çevir' : 'Yatay çevir'}
          onPress={() => void rotate(landscape)}
        />
      </View>
      {!landscape && top ? (
        <View style={{ paddingHorizontal: GUTTER, paddingBottom: space.sm }}>{top}</View>
      ) : null}
      <View style={{ paddingHorizontal: GUTTER, minHeight: landscape ? 0 : 92, gap: 2 }}>
        {read ? (
          <>
            <Text variant="overline" tone="secondary" numberOfLines={1}>
              {read.label}
            </Text>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                flexWrap: landscape ? 'nowrap' : 'wrap',
              }}>
              {read.main}
              {landscape ? read.extra : null}
            </View>
            {landscape ? null : read.extra}
          </>
        ) : null}
      </View>
      <Legend items={full.legend} />
      {notice ? (
        <Text
          variant="caption"
          tone="tertiary"
          numberOfLines={1}
          style={{ paddingHorizontal: GUTTER, paddingTop: 2 }}>
          {notice}
        </Text>
      ) : null}
      <View
        style={{ flex: 1, marginTop: space.xs }}
        onLayout={(e: LayoutChangeEvent) =>
          setChartHeight(Math.floor(e.nativeEvent.layout.height))
        }>
        {empty ? (
          <Text variant="footnote" tone="tertiary" style={{ padding: space.lg }}>
            {empty}
          </Text>
        ) : chartHeight > 80 && full.model.times.length > 1 ? (
          <ChartView
            model={full.model}
            height={chartHeight}
            theme={theme}
            mode="navigate"
            ruler={ruler && !tool}
            dataKey={dataKey}
            initialSpan={initialSpan}
            selection={sel}
            onSelection={(s) => setSelState({ key: dataKey, sel: s })}
            onMarkers={onMarkers}
            onViewport={setVp}
            drawings={draw ? drawings : undefined}
            tool={tool}
            magnet={magnet}
            selectedDrawing={selected}
            drawingColor={color}
            onDrawingSelect={setSelected}
            onDrawingCommit={onDrawingCommit}
            verticalGrid
            layout={{ timeAxis: 22 }}
            accessibilityLabel={accessibilityLabel}
            accessibilityHint={
              tool
                ? toolOf(tool).hint
                : ruler
                  ? 'Tek parmakla iki nokta arasını ölç.'
                  : 'Kaydırarak geçmişe git, iki parmakla yakınlaştır, basılı tutarak oku, çift dokunarak hepsini gör.'
            }
          />
        ) : null}
      </View>
      {picked && draw ? (
        <DrawingPanel
          drawing={picked}
          times={full.model.times}
          prices={pricesOf(full.model)}
          last={draw.last}
          currency={draw.currency}
          palette={theme.drawings}
          onChange={(d) => {
            setColor(d.color);
            replace(d);
          }}
          onDelete={() => removeDrawings([picked.id])}
          onClose={() => setSelected(null)}
          onQty={() => setQtyFor(picked.id)}
        />
      ) : drawing && tool ? (
        <Text
          variant="footnote"
          tone="secondary"
          numberOfLines={2}
          style={{ paddingHorizontal: GUTTER, paddingTop: space.xs }}>
          {toolOf(tool).hint}
        </Text>
      ) : null}
      <QtySheet
        drawing={drawings.find((d) => d.id === qtyFor) ?? null}
        holding={draw?.holdingQty ?? null}
        onClose={() => setQtyFor(null)}
        onSave={(qty) => {
          const d = drawings.find((x) => x.id === qtyFor);
          if (d) {
            const { qty: _old, ...rest } = d;
            replace(qty === undefined ? rest : { ...rest, qty });
          }
          setQtyFor(null);
        }}
      />
      {landscape ? (
        <View style={{ paddingTop: space.xs }}>
          {drawing
            ? drawRow
            : row(
                <>
                  {rangeChips}
                  <Divider />
                  {tools}
                </>,
              )}
        </View>
      ) : (
        <View style={{ gap: space.xs, paddingTop: space.xs }}>
          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              paddingHorizontal: space.sm,
            }}>
            {rangeChips}
          </View>
          {drawing ? drawRow : row(tools)}
        </View>
      )}
    </View>
  );
}

function Divider() {
  const { colors } = useTheme();
  return (
    <View style={{ width: 1, height: 18, backgroundColor: colors.border, marginHorizontal: 2 }} />
  );
}

function BackButton() {
  const router = useRouter();
  return (
    <IconButton
      icon={ChevronLeft}
      accessibilityLabel="Geri"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
    />
  );
}

function Legend({ items }: { items: LegendItem[] }) {
  if (items.length === 0) return null;
  return (
    <ScrollView
      horizontal
      style={{ flexGrow: 0, flexShrink: 0 }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.md, paddingHorizontal: GUTTER, paddingTop: space.xs }}>
      {items.map((l) => (
        <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{
              width: 14,
              height: l.dash ? 0 : 3,
              borderRadius: 2,
              backgroundColor: l.dash ? 'transparent' : l.color,
              borderTopWidth: l.dash ? 2 : 0,
              borderStyle: 'dashed',
              borderColor: l.color,
            }}
          />
          <Text variant="caption" tone="secondary">
            {l.name}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

/** The records under one badge (a candle can hold several days of them); always in lira. */
function RecordsSheet({
  value,
  onClose,
  onPick,
}: {
  value: { title: string; items: HistoryItem[] } | null;
  onClose: () => void;
  onPick: (item: HistoryItem) => void;
}) {
  const { colors } = useTheme();
  return (
    <AmountCurrency currency="TRY">
      <Sheet
        visible={!!value}
        onClose={onClose}
        title={value?.title ?? ''}
        subtitle={`${value?.items.length ?? 0} kayıt`}
        scroll>
        <View>
          {value?.items.map((item) => (
            <TxnRow
              key={item.id}
              txn={item}
              background={colors.surface}
              onPress={() => onPick(item)}
            />
          ))}
        </View>
      </Sheet>
    </AmountCurrency>
  );
}

function IndicatorSheet({
  visible,
  onClose,
  prefs,
  set,
  asset,
  compare,
  goal,
}: {
  visible: boolean;
  onClose: () => void;
  prefs: FullChartPrefs;
  set: (p: Partial<FullChartPrefs>) => void;
  asset: boolean;
  /** Benchmarks that can be drawn (Getiri mode), or null when not offered. */
  compare: { key: string; name: string }[] | null;
  /** The first goal's target (Değer mode), or null. */
  goal: number | null;
}) {
  const [about, setAbout] = useState<string | null>(null);
  const on = new Set(prefs.indicators.map(keyOf));
  const toggle = (key: string, choice: IndicatorChoice) =>
    set({
      indicators: on.has(key)
        ? prefs.indicators.filter((c) => keyOf(c) !== key)
        : [...prefs.indicators, choice],
    });
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Göstergeler"
      subtitle="Seçimler hatırlanır"
      scroll>
      <View style={{ gap: space.md }}>
        <View>
          {PRESETS.filter((p) => asset || !p.assetOnly).map((p) => {
            const def = INDICATORS[p.choice.id];
            const name = def.short({ ...p.choice.params });
            return (
              <ListRow
                key={p.key}
                title={p.choice.id === 'drawdown' ? name : `${def.name} · ${name}`}
                subtitle={about === p.key ? def.about : undefined}
                leading={
                  <IconButton
                    icon={Info as LucideIcon}
                    size={32}
                    variant="plain"
                    accessibilityLabel={`${def.name} nedir?`}
                    onPress={() => setAbout((a) => (a === p.key ? null : p.key))}
                  />
                }
                trailing={
                  <Toggle
                    value={on.has(p.key)}
                    onValueChange={() => toggle(p.key, p.choice)}
                    accessibilityLabel={name}
                  />
                }
              />
            );
          })}
        </View>
        {!asset ? (
          <Text variant="footnote" tone="tertiary">
            Zirveden düşüş, portföyde getiri endeksiyle ölçülür: para yatırmak yükseliş sayılmaz.
          </Text>
        ) : null}
        {compare ? (
          <View style={{ gap: space.xs }}>
            <Text variant="overline" tone="secondary">
              {'KARŞILAŞTIR · AYNI GÜN %0’DAN'}
            </Text>
            {compare.map((b) => (
              <ListRow
                key={b.key}
                title={b.name}
                trailing={
                  <Toggle
                    value={prefs.compare.includes(b.key)}
                    onValueChange={(v) =>
                      set({
                        compare: v
                          ? [...prefs.compare, b.key]
                          : prefs.compare.filter((k) => k !== b.key),
                      })
                    }
                    accessibilityLabel={`${b.name} ile karşılaştır`}
                  />
                }
              />
            ))}
          </View>
        ) : !asset ? (
          <Text variant="footnote" tone="tertiary">
            Karşılaştırma Getiri % modunda, günlük aralıklarda çizilir.
          </Text>
        ) : null}
        {goal !== null ? (
          <ListRow
            title="Hedef çizgisi"
            subtitle={`İlk hedefin: Plan › Hedefler`}
            trailing={
              <Toggle
                value={prefs.goal}
                onValueChange={(v) => set({ goal: v })}
                accessibilityLabel="Hedef çizgisi"
              />
            }
          />
        ) : null}
      </View>
    </Sheet>
  );
}
