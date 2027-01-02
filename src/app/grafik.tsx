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
import { loadSplitMap } from '@/data/repo/market';
import { adjustDays, splitFactor, type Split } from '@/domain/splits';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import {
  Bell,
  BellRing,
  ChevronDown,
  ChevronLeft,
  ChevronUp,
  RotateCw,
  SlidersHorizontal,
} from 'lucide-react-native';
import { useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import {
  Pressable,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isIntradayPeriod, type CandlePeriod } from '@/chart/core/candles';
import { crossPaint, DEFAULT_CROSSHAIR } from '@/chart/core/crosshair';
import { ALERT_PREFIX, WATCH_MARK_ID, type Drawing, type DrawingKind } from '@/chart/core/drawings';
import type { ScaleMode, Viewport } from '@/chart/core/types';
import {
  candlesAllowed,
  choiceKey,
  drawsBars,
  eventsOn,
  fullAssetModel,
  type TradeInput,
  fullPortfolioModel,
  pointOf,
  scalesFor,
  type ChartType,
  type FullChart,
  type FullPalette,
  type IndicatorChoice,
} from '@/chart/models/full';
import { priceSpan, sourceIndex, sourceRange, visibleRange } from '@/chart/models/fullReading';
import { markerId } from '@/chart/models/portfolio';
import { ChartView, NO_SELECTION, type ChartSelection } from '@/chart/render/ChartView';
import { pricesOf } from '@/chart/render/drawLayer';
import { chartTheme } from '@/chart/render/theme';
import { AlertSheet } from '@/components/alerts/AlertSheet';
import { ChartDock } from '@/components/chart/ChartDock';
import { ChartSettingsSheet } from '@/components/chart/ChartSettings';
import {
  DrawingPanel,
  DrawToolbar,
  QtySheet,
  toolOf,
  WatchMarkPanel,
  AlertMarkPanel,
} from '@/components/chart/DrawingBar';
import {
  ChartLegend,
  IndicatorEditSheet,
  IndicatorSheet,
  labelOf,
  offeredOn,
} from '@/components/chart/IndicatorUi';
import { TxnRow } from '@/components/history/TxnRow';
import { FULL_HOURLY_DAYS, useIntraday } from '@/components/home/useIntraday';
import { TxnDetailSheet } from '@/components/TxnDetailSheet';
import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import { fxAssetId } from '@/data/engine';
import { barClosesAt, countdownText, venueOf } from '@/data/market/session';
import { fxInstrumentId, instrumentFor } from '@/data/market/instruments';
import { syncWholeHistory } from '@/data/service/market';
import type { DailyClose } from '@/data/market/types';
import { loadDays } from '@/data/repo/prices';
import { amountInDollars, barsInDollars, daysInDollars } from '@/data/view/priceInDollars';
import { dayNumber } from '@/science/ucuzluk/features';
import { LevelSheet } from '@/components/chart/LevelEditor';
import { UcuzlukSheet } from '@/components/chart/UcuzlukSheet';
import { useUcuzluk } from '@/components/chart/useUcuzluk';
import { loadAssetBars, type AssetBars } from '@/data/service/assetBars';
import {
  chartEvents,
  dayTime,
  drawsHourly,
  homeChart,
  hourlyChart,
  measure,
  rangeBaseDay,
  type ChartEvent,
  type ChartMode,
  type HomeRange,
} from '@/data/view/chart';
import { rangeStartIndex, type HistoryItem } from '@/data/view/portfolioView';
import { trDay, trDayEnd } from '@/domain';
import { longDate } from '@/chart/core/timeAxis';
import { useAlerts } from '@/state/alerts';
import { useMarketStore } from '@/state/market';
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
import { GUTTER, space } from '@/theme/tokens';
import { INDICATORS } from '@/chart/core/indicators';
import {
  AmountCurrency,
  Button,
  ChangeBadge,
  IconButton,
  ListRow,
  Money,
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
  formatQuantity,
  formatTime,
  upperTR,
  type CurrencyCode,
} from '@/utils/format';

const NO_DRAWINGS: Drawing[] = [];
const NO_WEIGHTS: Record<string, number> = {};
const NO_DAYS: DailyClose[] = [];

/** The asset chart's drawings (§6.17.1): kept per asset, the screen edits them. */
interface DrawSetup {
  drawings: Drawing[];
  setDrawings: (list: Drawing[]) => void;
  /** Units held now: a new position starts with this quantity. */
  holdingQty: number | null;
  currency: CurrencyCode;
  last: number | null;
  /** On the watchlist: where its mark is, and saving a dragged one. */
  watch?: { t: number; p: number; move: (t: number, p: number) => void } | null;
  /** Price alarms as lines: dragged to a new level, or removed. */
  alarms?: {
    levels: { id: string; p: number }[];
    move: (id: string, p: number) => void;
    remove: (id: string) => void;
  };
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
    signal: {
      blue: colors.market.us,
      red: colors.down,
      green: colors.up,
      yellow: colors.market.crypto,
      orange: colors.warning,
      purple: colors.market.fund,
      aqua: colors.market.cash,
      // MATEA's own olive and maroon (TradingView's), a little brighter on a dark screen.
      olive: dark ? '#A8A832' : '#808000',
      maroon: dark ? '#C2185B' : '#880E4F',
      ink: colors.textSecondary,
    },
    cloudUp: alpha(colors.up, dark ? 0.16 : 0.14),
    cloudDown: alpha(colors.down, dark ? 0.16 : 0.14),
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
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  const [records, setRecords] = useState<{ title: string; items: HistoryItem[] } | null>(null);

  // "1G" and "1H" are inside the day; the others are days, unless drawn hourly.
  const short = range === '1G' || range === '1H';
  const allDays = homeChart(view, 'Tümü');
  // Candles and comparisons are made of days.
  const byDays =
    !short &&
    ((prefs.type === 'candles' && candlesAllowed(allDays, mode)) ||
      (mode === 'return' && prefs.compare.length > 0));
  const hourly = range !== '1G' && drawsHourly(view, range) && !byDays;
  const intraday = useIntraday(view, range === '1G' || hourly ? range : null, FULL_HOURLY_DAYS);
  // The hourly line is the whole series: the window opens on the range and pans back.
  const hours =
    hourly && intraday?.span === 'week' ? hourlyChart(view, intraday, intraday.baseDay) : null;
  const c =
    hours && hours.times.length > 1
      ? hours
      : short
        ? homeChart(view, range, undefined, intraday)
        : allDays;
  const benchmarks =
    mode === 'return' && c.interval === 'day'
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
  const startDay = rangeStartIndex(view.series.dates, range);
  let initialSpan: number | undefined;
  if (c.span === 'week') {
    const t0 = trDayEnd(rangeBaseDay(view, range));
    initialSpan = c.times.filter((t) => t > t0).length;
  } else if (c.interval === 'day') {
    initialSpan = full.candles
      ? full.candles.last.filter((i) => i >= startDay).length + 1
      : c.values.length - startDay;
  }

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
        </>
      ),
      note: point !== null ? 'pencere başından' : sel.range ? 'arası' : 'görünen dönem',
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
        dataKey={`${view.portfolio.id}|${view.currency}|${range}|${mode}|${full.type}|${prefs.period}|${c.interval}|${intraday ? 'i' : 'd'}`}
        initialSpan={initialSpan}
        reading={reading}
        onMarkers={onMarkers}
        ranges={RANGES}
        range={range}
        onRange={setRange}
        prefs={prefs}
        set={set}
        candles={!short && candlesAllowed(allDays, mode)}
        candlesNote={
          short
            ? 'Mum günlük aralıklarda çizilir: 1A ve üstü.'
            : 'Değer modunda mum yok: para girişi yükseliş gibi görünürdü. K/Z ya da Getiri % seç.'
        }
        scales={scalesFor(mode)}
        asset={false}
        notice={
          c.span === 'week' && prefs.indicators.length > 0
            ? 'Saatlik noktalarla çiziliyor: göstergeler gün değil saat sayar.'
            : null
        }
        rangeNote="Portföy grafiğinde gün içi tepe ve dip yok: göstergenin yüksek ve düşük değerleri mumun kapanışlarından alınır."
        sheetFooter={
          <PortfolioExtras
            prefs={prefs}
            set={set}
            compare={
              mode === 'return' && !short
                ? benchOptions.map((b) => ({ key: b.key, name: b.name }))
                : null
            }
            goal={
              mode === 'value' && view.currency === 'TRY' && goals?.length ? goals[0].target : null
            }
          />
        }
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
  /** What the change is measured over ("görünen dönem"); left out when the reading is folded. */
  note?: string;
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
/** Decimals for a price: 2 from 1 up, 4 down to 0,01, below that four significant digits. */
function priceDigits(v: number): number {
  if (!(v > 0) || v >= 1) return 2;
  if (v >= 0.01) return 4;
  return Math.min(10, Math.ceil(-Math.log10(v)) + 3);
}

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
            {l}{' '}
            <Money
              value={v}
              variant="numS"
              tone="primary"
              sensitive={mode !== 'price'}
              decimals={mode === 'price' ? priceDigits(Math.abs(close)) : undefined}
            />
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
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  const [records, setRecords] = useState<{ title: string; items: HistoryItem[] } | null>(null);
  const [showTrades, setShowTrades] = useState(false);
  const privacy = useSettings((s) => s.privacyMode);
  const [days, setDays] = useState<{ id: string; days: DailyClose[]; splits: Split[] } | null>(
    null,
  );
  // Dolar/TL days, for a lira asset drawn in dollars.
  const [rates, setRates] = useState<{ id: string; days: DailyClose[] } | null>(null);
  const drawings = useSettings((s) => s.chartDrawings[id]) ?? NO_DRAWINGS;
  const setDrawings = useSettings((s) => s.setDrawings);
  const watched = useMarketStore((s) => s.watchlist).find((w) => w.instrument.id === id);
  const setWatchMark = useMarketStore((s) => s.setWatchMark);
  const allAlarms = useAlerts((s) => s.alerts);
  const priceAlarms = allAlarms.filter((a) => a.assetId === id && a.kind === 'price' && a.enabled);
  const [alarmOpen, setAlarmOpen] = useState(false);
  const [hourlyRange, setHourlyRange] = useState<HomeRange>('1H');
  // Hourly bars and whether they are the whole history yet, per asset and candle period.
  const [bars, setBars] = useState<{ key: string; data: AssetBars | null; full: boolean } | null>(
    null,
  );
  const hourly = prefs.type === 'candles' && isIntradayPeriod(prefs.period);
  const market = view.data.assets.get(id)?.market ?? instrumentFor(id)?.market ?? 'BIST';
  const quoted = view.data.quotes[id]?.price;
  const livePrice = quoted !== undefined ? Number(quoted) : null;
  const illustrative = usesMockPrices() || view.data.portfolio.kind === 'demo';

  // Bumped when the whole history arrived (the days are read again).
  const [wholeLoaded, setWholeLoaded] = useState(0);
  useEffect(() => {
    let alive = true;
    (async () => {
      const db = await getDatabase();
      const splits = (await loadSplitMap(db, [id])).get(id) ?? [];
      // In today's units: a split is not a fall on the chart or in the indicators.
      const list = adjustDays(await loadDays(db, id), splits);
      if (alive) setDays({ id, days: list, splits });
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, view, wholeLoaded]);

  // The whole history, as far back as the sources go, once per asset (its currency's rate too,
  // for the lira view).
  const assetName = view.data.assets.get(id)?.name;
  const assetCurrency = view.data.assets.get(id)?.currency ?? instrumentFor(id)?.currency;
  useEffect(() => {
    if (illustrative) return;
    let alive = true;
    (async () => {
      const db = await getDatabase();
      const router = getMarketRouter();
      let added = await syncWholeHistory(db, router, id, { name: assetName });
      if (assetCurrency && assetCurrency !== 'TRY')
        added += await syncWholeHistory(db, router, fxInstrumentId(assetCurrency)).catch(() => 0);
      if (alive && added > 0) setWholeLoaded((n) => n + 1);
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, illustrative, assetName, assetCurrency]);

  // Hourly bars, only while an hourly period is chosen: the last 30 days first, then the whole
  // history.
  const barPeriod = prefs.period === 'hour4' ? 'hour4' : 'hour';
  const barsKey = `${id}|${barPeriod}`;
  useEffect(() => {
    if (!hourly) return;
    let alive = true;
    (async () => {
      const own = days?.id === id ? days.days : [];
      const ask = (full: boolean) =>
        loadAssetBars(id, {
          router: getMarketRouter(),
          market,
          illustrative,
          closes: new Map(own.map((d) => [d.date, d.close])),
          price: livePrice,
          period: barPeriod,
          full,
        });
      const recent = await ask(false).catch(() => null);
      // A whole history already drawn stays while the recent days are read again.
      if (alive)
        setBars((prev) =>
          prev?.key === barsKey && prev.full ? prev : { key: barsKey, data: recent, full: false },
        );
      const all = await ask(true).catch(() => null);
      if (alive && all && all.bars.length > 0) setBars({ key: barsKey, data: all, full: true });
      else if (alive) setBars((prev) => (prev ? { ...prev, full: true } : prev));
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, hourly, barPeriod, barsKey, market, illustrative, livePrice, days]);

  const stored = view.data.assets.get(id);
  const inst = instrumentFor(id, stored?.name);
  const symbol = inst?.symbol ?? stored?.symbol ?? id;
  const holding = view.holdings.find((h) => h.assetId === id);
  const ownCurrency = (inst?.currency ?? stored?.currency ?? 'TRY') as CurrencyCode;
  // Turkish shares, BIST 100 and BIST 30 can be drawn in dollars: each day at its own rate.
  const dollarable =
    ownCurrency === 'TRY' && (market === 'BIST' || id === 'INDEX:XU100' || id === 'INDEX:XU030');
  const inUsd = dollarable && !!prefs.dollars;
  const currency: CurrencyCode = inUsd ? 'USD' : ownCurrency;
  const rateId = fxAssetId(view.portfolio.kind, 'USD');
  useEffect(() => {
    if (!inUsd) return;
    let alive = true;
    (async () => {
      const db = await getDatabase();
      let rows = await loadDays(db, rateId);
      if (alive && rows.length) setRates({ id: rateId, days: rows });
      if (!illustrative) {
        const added = await syncWholeHistory(db, getMarketRouter(), rateId).catch(() => 0);
        if (added > 0 || rows.length === 0) rows = await loadDays(db, rateId);
      }
      if (alive) setRates({ id: rateId, days: rows });
    })().catch(() => {
      if (alive) setRates({ id: rateId, days: [] });
    });
    return () => {
      alive = false;
    };
  }, [inUsd, rateId, illustrative]);
  const rateQuote = view.data.quotes[rateId]?.price;
  const liveRate = rateQuote !== undefined ? Number(rateQuote) : null;
  const usdDays = rates?.id === rateId ? rates.days : null;
  // Today's rate from the live quote, where it is newer than the stored days.
  const rateDays = useMemo(() => {
    if (!usdDays || liveRate === null || !(liveRate > 0)) return usdDays;
    const today = trDay(new Date());
    return [...usdDays.filter((d) => d.date < today), { date: today, close: liveRate }];
  }, [usdDays, liveRate]);
  const own = days?.id === id ? days.days : NO_DAYS;
  const list = useMemo(
    () => (!inUsd ? own : rateDays ? daysInDollars(own, rateDays) : NO_DAYS),
    [inUsd, own, rateDays],
  );
  const dates = list.map((d) => d.date);
  // Ucuzluk: computed here, from the lira prices (it reads BIST in dollars on its own).
  const ucuzlukOn = prefs.indicators.some((c) => c.id === 'ucuzluk');
  const ucuzluk = useUcuzluk(ucuzlukOn, id, market, own, { offline: illustrative });
  const [why, setWhy] = useState<{ day: number | null } | null>(null);
  const index = new Map(dates.map((d, i) => [d, i]));
  const loaded = bars?.key === barsKey ? bars : null;
  const fourBars = prefs.period === 'hour4' ? loaded?.data?.four : undefined;
  const liraBars = hourly && loaded?.data ? (fourBars?.length ? fourBars : loaded.data.bars) : null;
  const hourBars =
    liraBars && inUsd ? (rateDays ? barsInDollars(liraBars, rateDays) : null) : liraBars;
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
  // The cost line tapped: each purchase and sale at its price and time.
  const trades: TradeInput[] = [];
  if (showTrades) {
    for (const h of history) {
      if ((h.type !== 'BUY' && h.type !== 'SELL') || !h.price || !h.quantity) continue;
      const i = pointOfRecord(h.ts);
      if (i === undefined) continue;
      const word = h.type === 'BUY' ? 'A' : 'S';
      const price = inUsd
        ? rateDays
          ? amountInDollars(h.price, trDay(h.ts), rateDays)
          : null
        : h.price;
      if (price === null) continue;
      const split = splitFactor(days?.id === id ? days.splits : [], trDay(h.ts));
      trades.push({
        index: i,
        price: price / split,
        side: h.type === 'BUY' ? 'buy' : 'sell',
        label: privacy ? word : `${word} ${formatQuantity(h.quantity * split, 4)}`,
      });
    }
  }
  // The last price's tag, tapped: the time left in the forming candle (the day's for a line).
  const venue = venueOf({ id, market });
  const countable = venue !== 'TEFAS' && !!inst;
  const notePeriod: CandlePeriod =
    prefs.type !== 'candles' || (isIntradayPeriod(prefs.period) && !onBars) ? 'day' : prefs.period;
  const lastNote =
    countable && prefs.countdown
      ? (now: number) => {
          const end = barClosesAt(venue, notePeriod, now);
          return end === null ? 'kapalı' : countdownText(end - now);
        }
      : undefined;
  const full = fullAssetModel(list, {
    type: prefs.type,
    scale: prefs.scale,
    period: prefs.period,
    indicators: prefs.indicators,
    palette: fullPalette(colors, dark),
    symbol: CURRENCY_SYMBOL[currency],
    // The cost is in lira: no cost line in dollars.
    cost: inUsd ? null : (holding?.avgCost ?? null),
    events,
    trades,
    bars: hourBars,
    external: ucuzlukOn ? { ucuzluk: { byDate: ucuzluk.byDate, note: ucuzluk.note } } : undefined,
  });
  // The day under a chart point (the legend's point), for the "Neden?" page.
  const dayOfPoint = (point: number): number | null => {
    if (full.model.times.length === 0) return null;
    const i = sourceIndex(full, point);
    const date = onBars ? (hourBars![i] ? trDay(hourBars![i].t) : undefined) : dates[i];
    return date ? dayNumber(date) : null;
  };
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
  const hiddenDrawings = inUsd && drawings.length > 0 ? 'Çizimlerin TL görünümünde duruyor.' : null;
  const notice = !hourly
    ? hiddenDrawings
    : !loaded
      ? 'Saatlik veriler yükleniyor…'
      : !onBars
        ? market === 'FUND'
          ? 'Fonların gün içi fiyatı yok; günlük mumlar gösteriliyor.'
          : 'Saatlik veriler alınamadı; günlük mumlar gösteriliyor.'
        : loaded.data?.illustrative
          ? 'Örnek portföy: saatlik mumlar temsilidir.'
          : !loaded.full
            ? 'Daha eski saatlik veriler yükleniyor…'
            : loaded.data?.pricesOnly && prefs.period === 'hour'
              ? 'Bu coinin kaynağı saatlik fiyat verir: 1 saatlik mumların fitili yok. 4 saatlik mumlar tam.'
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
    let firstShown = a;
    if (sel.range && sel.range[0] !== sel.range[1]) {
      firstShown = Math.min(sel.range[0], sel.range[1]);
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
      // The first candle's whole range, as the labels on the chart read it.
      full.candles ? full.candles.first[firstShown] : from,
    );
    if (!span) return null;
    // Small prices (many coins) need more than two decimals: $0,004615, not $0,00.
    const decimals = priceDigits(Math.abs(close[to]));
    const price = (v: number) => (
      <Money
        value={v}
        currency={currency}
        variant="numS"
        tone="primary"
        sensitive={false}
        decimals={decimals}
      />
    );
    return {
      label,
      main: (
        <>
          <Money
            value={close[to]}
            currency={currency}
            variant="title1"
            sensitive={false}
            decimals={decimals}
          />
          <ChangeBadge
            value={span.amount}
            kind="money"
            currency={currency}
            size="md"
            decimals={decimals}
          />
          {span.ratio !== null ? <ChangeBadge value={span.ratio} size="md" /> : null}
        </>
      ),
      note: point !== null ? 'pencere başından' : sel.range ? 'arası' : 'görünen dönem',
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
      <UcuzlukSheet
        visible={!!why}
        onClose={() => setWhy(null)}
        ucuzluk={ucuzluk}
        day={why?.day ?? null}
        name={stored?.name ?? inst?.name ?? symbol}
      />
      <AlertSheet
        visible={alarmOpen}
        onClose={() => setAlarmOpen(false)}
        assetId={id}
        symbol={symbol}
        currency={currency}
        price={livePrice ?? own.at(-1)?.close ?? null}
      />
      <FullLayout
        title={symbol}
        top={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            {dollarable ? (
              <>
                <SegmentedControl
                  options={[
                    { key: 'TRY', label: 'TL' },
                    { key: 'USD', label: 'USD' },
                  ]}
                  value={inUsd ? 'USD' : 'TRY'}
                  onChange={(k) => set({ dollars: k === 'USD' || undefined })}
                  size="sm"
                  style={{ width: 128 }}
                />
                {inUsd ? (
                  <Text variant="caption" tone="tertiary" style={{ flex: 1 }} numberOfLines={2}>
                    Her gün o günün Dolar/TL kuruyla
                  </Text>
                ) : null}
              </>
            ) : null}
            {view.data.portfolio.kind === 'demo' ? null : (
              <Button
                label={priceAlarms.length ? `Alarm · ${priceAlarms.length}` : 'Alarm'}
                icon={priceAlarms.length ? BellRing : Bell}
                size="sm"
                variant="secondary"
                onPress={() => setAlarmOpen(true)}
                style={{ marginLeft: 'auto' }}
              />
            )}
          </View>
        }
        full={full}
        indicatorPages={{ ucuzluk: (point) => setWhy({ day: dayOfPoint(point) }) }}
        lastNote={lastNote}
        onLastTag={countable ? () => set({ countdown: !prefs.countdown || undefined }) : undefined}
        dataKey={`${id}|${currency}|${shownRange}|${full.type}|${prefs.period}|${list.length > 0}|${onBars}`}
        initialSpan={initialSpan}
        reading={reading}
        onMarkers={onMarkers}
        onLine={(lineId) => {
          if (lineId === 'cost') setShowTrades((v) => !v);
        }}
        legendActions={
          holding?.avgCost
            ? {
                cost: {
                  on: showTrades,
                  onLabel: 'Maliyet · alışlar grafikte',
                  hint: showTrades
                    ? 'Alış ve satış işaretlerini gizler'
                    : 'Alış ve satışları tarih ve fiyatlarıyla grafikte gösterir',
                  onPress: () => setShowTrades((v) => !v),
                },
              }
            : undefined
        }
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
        asset
        // Drawings are placed at lira prices: drawn and edited in lira only.
        draw={
          inUsd
            ? undefined
            : {
                drawings,
                setDrawings: (next) => setDrawings(id, next),
                holdingQty: holding && holding.quantity > 0 ? holding.quantity : null,
                currency,
                last: close.length ? close[close.length - 1] : null,
                // The example portfolio's assets are not real: no alarms on them.
                alarms:
                  view.data.portfolio.kind === 'demo'
                    ? undefined
                    : {
                        levels: priceAlarms.map((a) => ({ id: a.id, p: a.value })),
                        move: (alarmId, p) =>
                          void useAlerts
                            .getState()
                            .moveLevel(alarmId, p, close.length ? close[close.length - 1] : null),
                        remove: (alarmId) => void useAlerts.getState().remove(alarmId),
                      },
                watch:
                  watched?.addedAt && watched.addedPrice
                    ? {
                        t: watched.addedAt,
                        p: watched.addedPrice,
                        move: (t, p) => void setWatchMark(id, t, p),
                      }
                    : null,
              }
        }
        empty={
          inUsd && own.length >= 2 && list.length < 2
            ? rateDays
              ? 'Dolar/TL kuru alınamadı; TL’ye dönerek fiyatları görebilirsin.'
              : 'Dolar/TL kuru yükleniyor…'
            : days && list.length < 2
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
  onLine,
  legendActions,
  ranges,
  range,
  onRange,
  prefs,
  set,
  candles,
  candlesNote,
  scales,
  asset,
  rangeNote,
  sheetFooter,
  draw,
  periods = PERIODS,
  notice,
  empty,
  accessibilityLabel,
  indicatorPages,
  lastNote,
  onLastTag,
}: {
  title: string;
  lastNote?: (now: number) => string | null;
  onLastTag?: () => void;
  top?: ReactNode;
  full: FullChart;
  dataKey: string;
  initialSpan?: number;
  reading: (sel: ChartSelection, vp: Viewport) => Reading | null;
  onMarkers: (ids: string[]) => void;
  /** A labelled line (the cost) was tapped on the chart. */
  onLine?: (id: string) => void;
  legendActions?: ComponentProps<typeof ChartLegend>['actions'];
  ranges: HomeRange[];
  range: HomeRange;
  onRange: (r: HomeRange) => void;
  prefs: FullChartPrefs;
  set: (p: Partial<FullChartPrefs>) => void;
  candles: boolean;
  candlesNote: string | null;
  scales: ScaleMode[];
  /** An asset's price chart (all indicators) or the portfolio (overlays and the fall). */
  asset: boolean;
  /** Said under indicators that read highs and lows when the chart has none. */
  rangeNote?: string;
  /** More choices under the indicator list (comparisons, the goal line). */
  sheetFooter?: ReactNode;
  draw?: DrawSetup;
  periods?: { key: CandlePeriod; label: string }[];
  /** A note under the legend (hourly data loading, illustrative…). */
  notice?: string | null;
  empty?: string | null;
  accessibilityLabel: string;
  /** Indicators whose settings are a page of the screen's own ("Neden?"), given the point. */
  indicatorPages?: Record<string, (point: number) => void>;
}) {
  const privacy = useSettings((s) => s.privacyMode);
  const { colors, dark } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [again, setAgain] = useState(0);
  const rotate = useRotation();
  const [ruler, setRuler] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [editing, setEditing] = useState<IndicatorChoice | null>(null);
  const favorites = useSettings((s) => s.chartFavorites);
  const setFavorites = useSettings((s) => s.setChartFavorites);
  const dockOpen = useSettings((s) => s.chartDockOpen);
  const setDockOpen = useSettings((s) => s.setChartDockOpen);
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
  const crosshair = useSettings((s) => s.chartCrosshair) ?? DEFAULT_CROSSHAIR;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const infoOpen = useSettings((s) => s.chartInfoOpen) ?? true;
  const freeMove = useSettings((s) => s.chartFreeMove) ?? false;
  const paneWeights = useSettings((s) => s.chartPaneWeights) ?? NO_WEIGHTS;
  const setPaneWeights = useSettings((s) => s.setChartPaneWeights);
  const setInfoOpen = useSettings((s) => s.setChartInfoOpen);
  // Dots and badges sit on the screen background here, not on a card.
  const base = chartTheme(colors, dark);
  const theme = {
    ...base,
    surface: colors.bg,
    cross: crossPaint(crosshair, { auto: base.crosshair, palette: base.drawings }),
  };

  const drawings = draw?.drawings ?? NO_DRAWINGS;
  // The watch mark rides with the drawings on the chart, but is kept with the watchlist.
  const watchMark: Drawing | null = draw?.watch
    ? {
        id: WATCH_MARK_ID,
        kind: 'watch',
        points: [{ t: draw.watch.t, p: draw.watch.p }],
        color: 0,
        createdAt: draw.watch.t,
      }
    : null;
  const alarmLines: Drawing[] = (draw?.alarms?.levels ?? []).map((a) => ({
    id: ALERT_PREFIX + a.id,
    kind: 'alert',
    points: [{ t: 0, p: a.p }],
    // The amber of the drawing colours.
    color: 1,
    createdAt: 0,
  }));
  const withAlarms = alarmLines.length ? [...drawings, ...alarmLines] : drawings;
  const onChart = watchMark ? [...withAlarms, watchMark] : withAlarms;
  const pickedAlarm = alarmLines.find((d) => d.id === selected) ?? null;
  const picked = drawings.find((d) => d.id === selected) ?? null;
  const replace = (d: Drawing) =>
    draw?.setDrawings(
      drawings.some((x) => x.id === d.id)
        ? drawings.map((x) => (x.id === d.id ? d : x))
        : [...drawings, d],
    );
  const onDrawingCommit = (d: Drawing, created: boolean) => {
    if (!draw) return;
    if (d.id === WATCH_MARK_ID) {
      draw.watch?.move(Math.round(d.points[0].t), d.points[0].p);
      return;
    }
    if (d.id.startsWith(ALERT_PREFIX)) {
      draw.alarms?.move(d.id.slice(ALERT_PREFIX.length), d.points[0].p);
      return;
    }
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

  const drawRow = draw ? (
    <DrawToolbar
      tool={tool}
      onTool={pickTool}
      magnet={magnet}
      onMagnet={setMagnet}
      count={drawings.length}
      onClearAll={() => removeDrawings(drawings.map((d) => d.id))}
      landscape={landscape}
      onDone={() => {
        setDrawMode(false);
        setTool(null);
      }}
    />
  ) : null;
  const drawing = draw && drawMode;
  const count = full.model.times.length;
  // The legend reads the crosshair's point, else the last point in view.
  const legendAt = sel.cross ?? Math.max(0, Math.min(count - 1, Math.floor(vp.to + 1e-9)));
  const setIndicators = (list: IndicatorChoice[]) => set({ indicators: list });
  const openIndicator = (c: IndicatorChoice) => {
    const page = indicatorPages?.[c.id];
    if (page) page(legendAt);
    else setEditing(c);
  };
  const editChoice = (next: IndicatorChoice) => {
    if (!editing) return;
    const k = choiceKey(editing);
    setIndicators(prefs.indicators.map((c) => (choiceKey(c) === k ? next : c)));
    setEditing(next);
  };
  // The legend's "Çizgiler": one indicator's levels on their own sheet.
  const [linesFor, setLinesFor] = useState<IndicatorChoice | null>(null);
  const editLines = (next: IndicatorChoice) => {
    if (!linesFor) return;
    const k = choiceKey(linesFor);
    setIndicators(prefs.indicators.map((c) => (choiceKey(c) === k ? next : c)));
    setLinesFor(next);
  };
  const offered = favorites.filter((f) => INDICATORS[f.id] && offeredOn(INDICATORS[f.id], asset));
  const dockFavorites = offered.map((f) => {
    const key = choiceKey(f);
    return {
      key,
      label: labelOf(f),
      on: prefs.indicators.some((c) => choiceKey(c) === key),
      color: full.legend.find((l) => l.id === key)?.color,
    };
  });
  const flipFavorite = (key: string) => {
    const f = offered.find((x) => choiceKey(x) === key);
    if (!f) return;
    setIndicators(
      prefs.indicators.some((c) => choiceKey(c) === key)
        ? prefs.indicators.filter((c) => choiceKey(c) !== key)
        : [...prefs.indicators, f],
    );
  };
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
          accessibilityLabel="Grafik ayarları"
          onPress={() => setSettingsOpen(true)}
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
      {/* The reading: open, the period (or point), the figure and one more line, then the
          legend; folded, just the figure and its badges on one line. A tap folds or opens. */}
      <Pressable
        onPress={() => setInfoOpen(!infoOpen)}
        accessibilityRole="button"
        accessibilityState={{ expanded: infoOpen }}
        accessibilityLabel={infoOpen ? 'Üst bilgiyi daralt' : 'Üst bilgiyi genişlet'}
        style={{
          paddingHorizontal: GUTTER,
          minHeight: landscape || !infoOpen ? 0 : 92,
          gap: 2,
          flexDirection: 'row',
          alignItems: infoOpen ? 'flex-start' : 'center',
        }}>
        <View style={{ flex: 1, gap: 2, overflow: 'hidden' }}>
          {read ? (
            <>
              {infoOpen ? (
                <Text variant="overline" tone="secondary" numberOfLines={1}>
                  {read.label}
                </Text>
              ) : null}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.sm,
                  flexWrap: landscape || !infoOpen ? 'nowrap' : 'wrap',
                }}>
                {read.main}
                {infoOpen && read.note ? (
                  <Text variant="footnote" tone="secondary">
                    {read.note}
                  </Text>
                ) : null}
                {landscape && infoOpen ? read.extra : null}
              </View>
              {landscape || !infoOpen ? null : read.extra}
            </>
          ) : null}
        </View>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 15,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.surfaceAlt,
            marginTop: infoOpen ? 2 : 0,
          }}>
          {infoOpen ? (
            <ChevronUp size={18} color={colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={colors.textSecondary} />
          )}
        </View>
      </Pressable>
      {infoOpen ? (
        <ChartLegend
          items={full.legend}
          at={legendAt}
          onPress={openIndicator}
          onLines={(c) => setLinesFor(c)}
          onRemove={(c) =>
            setIndicators(prefs.indicators.filter((x) => choiceKey(x) !== choiceKey(c)))
          }
          onToggleName={(c) =>
            setIndicators(
              prefs.indicators.map((x) =>
                choiceKey(x) === choiceKey(c)
                  ? x.hideName
                    ? { id: x.id, params: x.params, look: x.look }
                    : { ...x, hideName: true }
                  : x,
              ),
            )
          }
          actions={legendActions}
        />
      ) : null}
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
            dataKey={again ? `${dataKey}#${again}` : dataKey}
            initialSpan={initialSpan}
            selection={sel}
            onSelection={(s) => setSelState({ key: dataKey, sel: s })}
            onMarkers={onMarkers}
            onLine={onLine}
            lastNote={lastNote}
            onLastTag={onLastTag}
            freeMove={freeMove}
            paneWeights={paneWeights}
            onPaneWeights={setPaneWeights}
            onViewport={setVp}
            drawings={draw ? onChart : undefined}
            hideAmounts={privacy}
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
                  : freeMove
                    ? 'Parmakla her yöne taşı, iki parmakla yakınlaştır, basılı tutarak oku, çift dokunarak hepsini gör.'
                    : 'Kaydırarak geçmişe git, iki parmakla yakınlaştır, basılı tutarak oku, çift dokunarak hepsini gör.'
            }
          />
        ) : null}
      </View>
      {picked && draw ? (
        // Lying down, the panel scrolls in part of the height so the chart stays in sight.
        <ScrollView
          style={{ flexGrow: 0, maxHeight: landscape ? Math.round(height * 0.42) : undefined }}
          keyboardShouldPersistTaps="handled">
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
        </ScrollView>
      ) : pickedAlarm && draw ? (
        <AlertMarkPanel
          price={pickedAlarm.points[0].p}
          last={draw.last}
          currency={draw.currency}
          onDelete={() => {
            draw.alarms?.remove(pickedAlarm.id.slice(ALERT_PREFIX.length));
            setSelected(null);
          }}
          onClose={() => setSelected(null)}
        />
      ) : watchMark && selected === WATCH_MARK_ID && draw ? (
        <WatchMarkPanel
          at={watchMark.points[0].t}
          price={watchMark.points[0].p}
          last={draw.last}
          currency={draw.currency}
          onClose={() => setSelected(null)}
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
      {drawing ? (
        <View style={{ paddingTop: space.xs }}>{drawRow}</View>
      ) : (
        <ChartDock
          ranges={ranges}
          range={range}
          onRange={(r) => (r === range ? setAgain((n) => n + 1) : onRange(r))}
          types={TYPES}
          type={full.type}
          onType={(t) => {
            if (t === 'candles' && !candles) {
              if (candlesNote) toast.show({ message: candlesNote });
              return;
            }
            set({ type: t });
          }}
          periods={full.type === 'candles' ? periods : null}
          period={prefs.period}
          onPeriod={(p) => set({ period: p })}
          scales={scales.map((k) => ({ key: k, label: SCALES[k] }))}
          scale={full.scale}
          onScale={(k) => set({ scale: k })}
          indicatorCount={full.legend.filter((l) => l.choice).length}
          onIndicators={() => setSheet(true)}
          favorites={dockFavorites}
          onFavorite={flipFavorite}
          onEditFavorites={() => setSheet(true)}
          ruler={ruler}
          onRuler={() => setRuler((r) => !r)}
          drawCount={draw ? drawings.length : null}
          onDraw={() => {
            setDrawMode(true);
            setRuler(false);
          }}
          open={dockOpen}
          onOpen={setDockOpen}
          landscape={landscape}
        />
      )}
      <ChartSettingsSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        palette={base.drawings}
        lineColor={colors.accent}
      />
      <IndicatorSheet
        visible={sheet}
        onClose={() => setSheet(false)}
        indicators={prefs.indicators}
        onIndicators={setIndicators}
        favorites={favorites}
        onFavorites={setFavorites}
        onEdit={(c) => {
          setSheet(false);
          openIndicator(c);
        }}
        asset={asset}
        footer={sheetFooter}
      />
      <IndicatorEditSheet
        choice={editing}
        onClose={() => setEditing(null)}
        onChange={editChoice}
        onRemove={() => {
          if (editing) {
            const k = choiceKey(editing);
            setIndicators(prefs.indicators.filter((c) => choiceKey(c) !== k));
          }
          setEditing(null);
        }}
        favorites={favorites}
        onFavorites={setFavorites}
        note={rangeNote}
      />
      <LevelSheet choice={linesFor} onClose={() => setLinesFor(null)} onChange={editLines} />
    </View>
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

/** The portfolio chart's extra lines: comparisons (Getiri) and the goal (Değer). */
function PortfolioExtras({
  prefs,
  set,
  compare,
  goal,
}: {
  prefs: FullChartPrefs;
  set: (p: Partial<FullChartPrefs>) => void;
  /** Benchmarks that can be drawn (Getiri mode), or null when not offered. */
  compare: { key: string; name: string }[] | null;
  /** The first goal's target (Değer mode), or null. */
  goal: number | null;
}) {
  return (
    <View style={{ gap: space.md }}>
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
      ) : (
        <Text variant="footnote" tone="tertiary">
          Karşılaştırma Getiri % modunda, günlük aralıklarda çizilir.
        </Text>
      )}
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
  );
}
