/**
 * The home screen's main card: the portfolio on our own chart engine, read three ways
 * (Değer / K/Z / Getiri), with what a finger reads written underneath
 * (docs/02-HESAPLAMA-MOTORU.md §18, docs/03-TEKNIK-MIMARI.md §6.8).
 *
 * - Nothing selected: the range's summary.
 * - One finger (or a tap): that day's breakdown and its records.
 * - Two fingers: the measurement between two days.
 * The reading stays after the finger lifts; × or a tap on the chart clears it.
 */
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Maximize2,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { longDate } from '@/chart/core/timeAxis';
import { portfolioModel, markerId, type PortfolioPalette } from '@/chart/models/portfolio';
import { ChartView, NO_SELECTION, type ChartSelection } from '@/chart/render/ChartView';
import { chartTheme } from '@/chart/render/theme';
import { CustomRangeSheet } from '@/components/HeroParts';
import { TxnRow } from '@/components/history/TxnRow';
import { TxnDetailSheet } from '@/components/TxnDetailSheet';

import { HOME_HOURLY_DAYS, useIntraday } from './useIntraday';
import {
  benchmarkChange,
  chartEvents,
  customChart,
  homeChart,
  measure,
  periodStats,
  readPoint,
  weekChart,
  weeksBack,
  type ChartMode,
  type HomeChart,
  type HomeRange,
} from '@/data/view/chart';
import type { HistoryItem, PortfolioView } from '@/data/view/portfolioView';
import { MAIN_BENCHMARK } from '@/data/benchmarks';
import { addDays, trDayStart } from '@/domain';
import { useAnimatedNumber } from '@/lib/useAnimatedNumber';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { alpha } from '@/theme/themes';
import { radius, space } from '@/theme/tokens';
import {
  AmountCurrency,
  Card,
  ChangeBadge,
  IconButton,
  LiveDot,
  Money,
  PressableScale,
  SegmentedControl,
  Sheet,
  Text,
  type LiveStatus,
} from '@/ui';
import {
  CURRENCY_SYMBOL,
  formatDate,
  formatDayMonthShort,
  formatPercent,
  upperTR,
} from '@/utils/format';

const RANGES: HomeRange[] = ['1G', '1H', '1A', '3A', '6A', '1Y', 'YB', 'Tümü'];
export const RANGE_LABEL: Record<HomeRange, string> = {
  '1G': 'Bugün',
  '1H': 'Son 1 hafta',
  '1A': 'Son 1 ay',
  '3A': 'Son 3 ay',
  '6A': 'Son 6 ay',
  '1Y': 'Son 1 yıl',
  YB: 'Yılbaşından beri',
  Tümü: 'Başlangıçtan beri',
};

const MODES = [
  { key: 'value', label: 'Değer' },
  { key: 'pnl', label: 'K/Z' },
  { key: 'return', label: 'Getiri %' },
] as const;

const CHART_HEIGHT = 216;

const CURRENCIES = [
  { key: 'TRY', label: '₺' },
  { key: 'USD', label: '$' },
] as const;

type Reading =
  { kind: 'period' } | { kind: 'point'; index: number } | { kind: 'measure'; a: number; b: number };

function readingOf(sel: ChartSelection, n: number): Reading {
  if (sel.range && sel.range[0] < n && sel.range[1] < n && sel.range[0] !== sel.range[1]) {
    return { kind: 'measure', a: Math.min(...sel.range), b: Math.max(...sel.range) };
  }
  if (sel.cross !== null && sel.cross < n) return { kind: 'point', index: sel.cross };
  return { kind: 'period' };
}

const shortDay = (t: number) => {
  const s = longDate(t, 'day').split(' ');
  return `${s[0]} ${s[1].slice(0, 3)} ${s[2]}`;
};

/** A point's moment, as short as the chart allows: "14:35", "18 Ara 14:35", "18 Ara". */
function moment(chart: HomeChart, i: number, withYear = false): string {
  const t = chart.times[i];
  const time = longDate(t, 'intraday').split(' ').pop() ?? '';
  if (chart.span === 'day') return time;
  const day = shortDay(t);
  if (chart.span === 'week') return `${day.replace(/ \d{4}$/, '')} ${time}`;
  return withYear ? day : day.replace(/ \d{4}$/, '');
}

/** "45 dk", "2 sa 15 dk", "3 gün 4 sa". */
function duration(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} dk`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} sa ${min % 60} dk` : `${h} sa`;
  return h % 24 ? `${Math.floor(h / 24)} gün ${h % 24} sa` : `${Math.floor(h / 24)} gün`;
}

export function PortfolioChartCard({
  view,
  status,
  onCurrency,
  onExpand,
}: {
  view: PortfolioView;
  status: LiveStatus;
  /** Lira or dollars (§20); absent when the portfolio cannot be shown in dollars. */
  onCurrency?: (c: PortfolioView['currency']) => void;
  /** Opens the full-screen chart. */
  onExpand?: () => void;
}) {
  const { colors, dark } = useTheme();
  const mode = useSettings((s) => s.homeChartMode);
  const setMode = useSettings((s) => s.setHomeChartMode);
  const privacy = useSettings((s) => s.privacyMode);
  const [range, setRange] = useState<HomeRange>('1A');
  const [custom, setCustom] = useState<{ from: string; to: string } | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [detail, setDetail] = useState<HistoryItem | null>(null);
  // Dönem özeti: closed until asked for.
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [list, setList] = useState<{ title: string; items: HistoryItem[] } | null>(null);

  // "1H": how many weeks back the card shows (‹ › under the chart).
  const [back, setBack] = useState(0);
  const intraday = useIntraday(view, custom ? null : range, HOME_HOURLY_DAYS);
  // The days' own figures (comparisons are read on them), whatever the line is drawn from.
  const daily = custom ? customChart(view, custom.from, custom.to) : homeChart(view, range);
  const maxBack =
    !custom && range === '1H' && intraday?.span === 'week' ? weeksBack(view, HOME_HOURLY_DAYS) : 0;
  const shownBack = Math.min(back, maxBack);
  const chart = custom
    ? daily
    : shownBack > 0 && intraday
      ? weekChart(view, intraday, shownBack)
      : homeChart(view, range, undefined, intraday);
  const weekLabel = `${formatDayMonthShort(trDayStart(addDays(view.today, -7 * (shownBack + 1))))} – ${formatDayMonthShort(trDayStart(addDays(view.today, -7 * shownBack)))}`;
  const events = chartEvents(chart, view.history);
  // The detailed intraday line arriving is a new shape (it grows out of the two-point one).
  const dataKey = `${view.portfolio.id}|${custom ? `${custom.from}~${custom.to}` : range}|${shownBack}|${mode}|${intraday ? 'i' : 'd'}`;
  const [selState, setSelState] = useState<{ key: string; sel: ChartSelection }>({
    key: '',
    sel: NO_SELECTION,
  });
  const sel = selState.key === dataKey ? selState.sel : NO_SELECTION;
  const reading = readingOf(sel, chart.values.length);
  const clear = () => setSelState({ key: dataKey, sel: NO_SELECTION });

  const palette: PortfolioPalette = {
    up: colors.up,
    down: colors.down,
    upFill: alpha(colors.up, dark ? 0.3 : 0.22),
    downFill: alpha(colors.down, dark ? 0.3 : 0.22),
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
  };
  const model = portfolioModel(chart, {
    mode,
    palette,
    events,
    masked: privacy,
    symbol: CURRENCY_SYMBOL[view.currency],
  });
  const theme = chartTheme(colors, dark);
  const rangeLabel = custom
    ? `${formatDate(`${custom.from}T12:00:00Z`)} – ${formatDate(`${custom.to}T12:00:00Z`)}`
    : shownBack > 0
      ? weekLabel
      : RANGE_LABEL[range];

  const onMarkers = (ids: string[]) => {
    const hit = events.filter((e) => ids.includes(markerId(e)));
    const items = hit.flatMap((e) => e.items);
    if (items.length === 1) setDetail(items[0]);
    else if (items.length > 1) {
      setList({ title: longDate(chart.times[hit[0].index], 'day'), items });
    }
  };

  return (
    <Card padding={0}>
      <AmountCurrency currency={view.currency}>
        <CustomRangeSheet
          visible={customOpen}
          onClose={() => setCustomOpen(false)}
          first={view.series.dates[0]}
          last={view.series.dates[view.series.dates.length - 1]}
          onApply={(r) => {
            setCustom(r);
            setCustomOpen(false);
          }}
        />
        {/* Records are in lira, whatever the card shows. */}
        <AmountCurrency currency="TRY">
          <TxnDetailSheet item={detail} onClose={() => setDetail(null)} />
          <Sheet
            visible={!!list}
            onClose={() => setList(null)}
            title={list?.title ?? ''}
            subtitle="O günün kayıtları">
            <View>
              {list?.items.map((item) => (
                <TxnRow
                  key={item.id}
                  txn={item}
                  background={colors.surface}
                  onPress={() => {
                    setList(null);
                    setDetail(item);
                  }}
                />
              ))}
            </View>
          </Sheet>
        </AmountCurrency>

        <View style={{ padding: space.lg, paddingBottom: space.sm, gap: space.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <SegmentedControl
              options={MODES}
              value={mode}
              onChange={(m: ChartMode) => setMode(m)}
              size="sm"
              style={{ flex: 1, maxWidth: 260 }}
            />
            <View
              style={{
                marginLeft: 'auto',
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.xs,
              }}>
              <LiveDot status={status} />
              {onExpand ? (
                <IconButton
                  icon={Maximize2}
                  size={32}
                  variant="plain"
                  accessibilityLabel="Tam ekran grafik: mum, göstergeler, karşılaştırma"
                  onPress={onExpand}
                />
              ) : null}
            </View>
          </View>
          <Headline
            view={view}
            chart={chart}
            compare={range === '1H' && !custom ? chart : daily}
            mode={mode}
            reading={reading}
            rangeLabel={rangeLabel}
            aside={
              onCurrency ? (
                <SegmentedControl
                  options={CURRENCIES}
                  value={view.currency}
                  onChange={onCurrency}
                  size="sm"
                  style={{ width: 84 }}
                />
              ) : null
            }
          />
        </View>

        <ChartView
          model={model}
          height={CHART_HEIGHT}
          theme={theme}
          mode="inspect"
          dataKey={dataKey}
          selection={sel}
          onSelection={(s) => setSelState({ key: dataKey, sel: s })}
          onMarkers={onMarkers}
          accessibilityLabel={`${rangeLabel}, ${MODES.find((m) => m.key === mode)?.label} grafiği`}
          accessibilityHint="Bir parmakla o günü oku, iki parmakla iki gün arasını ölç."
        />
        {intraday && intraday.missing.length > 0 ? (
          <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: space.lg }}>
            {intraday.missing.map((id) => view.data.assets.get(id)?.symbol ?? id).join(', ')} için
            gün içi fiyat alınamadı; son fiyatıyla gösteriliyor.
          </Text>
        ) : null}

        {maxBack > 0 ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: space.sm,
            }}>
            <IconButton
              icon={ChevronLeft}
              size={32}
              variant="plain"
              disabled={shownBack >= maxBack}
              accessibilityLabel="Önceki hafta"
              onPress={() => setBack(shownBack + 1)}
            />
            <Text variant="caption" tone="secondary" style={{ minWidth: 112, textAlign: 'center' }}>
              {weekLabel}
            </Text>
            <IconButton
              icon={ChevronRight}
              size={32}
              variant="plain"
              disabled={shownBack === 0}
              accessibilityLabel="Sonraki hafta"
              onPress={() => setBack(shownBack - 1)}
            />
          </View>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: space.sm,
            paddingTop: space.xs,
            gap: 2,
          }}>
          {RANGES.map((r) => (
            <RangeChip
              key={r}
              label={r}
              selected={!custom && r === range}
              onPress={() => {
                setCustom(null);
                setRange(r);
                setBack(0);
              }}
            />
          ))}
          <RangeChip
            label="Özel"
            icon={CalendarDays}
            selected={!!custom}
            onPress={() => setCustomOpen(true)}
          />
        </View>

        <Readout
          chart={chart}
          mode={mode}
          reading={reading}
          history={view.history}
          onClear={clear}
          onRecord={setDetail}
          summaryOpen={summaryOpen}
          onToggleSummary={() => setSummaryOpen((o) => !o)}
        />
      </AmountCurrency>
    </Card>
  );
}

// ── Headline ──────────────────────────────────────────────────────────────────

function Headline({
  view,
  chart,
  compare,
  mode,
  reading,
  rangeLabel,
  aside,
}: {
  view: PortfolioView;
  chart: HomeChart;
  /** The chart a benchmark is measured over (the days, when the line is hourly). */
  compare: HomeChart;
  mode: ChartMode;
  reading: Reading;
  rangeLabel: string;
  /** Beside the label (the ₺/$ switch). */
  aside?: ReactNode;
}) {
  const { summary } = view;
  const total = useAnimatedNumber(summary.totalValue);
  const today = chart.span === 'day';

  let label: string;
  let big: ReactNode;
  let sub: ReactNode;

  if (reading.kind === 'point') {
    const p = readPoint(chart, reading.index, mode, view.history);
    if (!p) return null;
    label = upperTR(longDate(p.time, chart.interval));
    big =
      mode === 'value' ? (
        <Money value={p.value} variant="hero" />
      ) : mode === 'pnl' ? (
        <Money value={p.sinceStart.amount} variant="hero" colorize sign="always" />
      ) : (
        <BigPercent value={p.sinceStart.ratio} />
      );
    sub = (
      <Row>
        {mode !== 'pnl' ? <ChangeBadge value={p.sinceStart.amount} kind="money" size="md" /> : null}
        {mode !== 'return' && p.sinceStart.ratio !== null ? (
          <ChangeBadge value={p.sinceStart.ratio} size="md" />
        ) : null}
        <Text variant="footnote" tone="secondary">
          {today ? 'dünkü kapanıştan' : 'dönem başından'}
        </Text>
      </Row>
    );
  } else if (reading.kind === 'measure') {
    const m = measure(chart, reading.a, reading.b, mode);
    if (!m) return null;
    const from = chart.times[m.from];
    const to = chart.times[m.to];
    label = `ÖLÇÜM · ${upperTR(moment(chart, m.from, true))} → ${upperTR(moment(chart, m.to, true))}`;
    big =
      mode === 'return' ? (
        <BigPercent value={m.ratio} />
      ) : (
        <Money value={m.amount} variant="hero" colorize sign="always" />
      );
    sub = (
      <Row>
        {mode === 'return' ? (
          <ChangeBadge value={m.amount} kind="money" size="md" />
        ) : m.ratio !== null ? (
          <ChangeBadge value={m.ratio} size="md" />
        ) : null}
        <Text variant="footnote" tone="secondary">
          {chart.interval === 'day' ? `${m.days} gün` : duration(to - from)}
          {m.annual !== null ? ` · yıllık hızı ${formatPercent(m.annual, { sign: 'always' })}` : ''}
        </Text>
      </Row>
    );
  } else if (mode === 'value') {
    label = 'TOPLAM DEĞER';
    big = <Money value={total} variant="hero" />;
    sub = (
      <View style={{ gap: 4 }}>
        <Row>
          <ChangeBadge value={summary.dailyChange} kind="money" size="md" />
          {summary.dailyChangeRatio !== null ? (
            <ChangeBadge value={summary.dailyChangeRatio} size="md" />
          ) : null}
          <Text variant="footnote" tone="secondary">
            bugün
          </Text>
        </Row>
        {today ? null : (
          <Text variant="footnote" tone="secondary">
            {rangeLabel}: {chart.changeAmount >= 0 ? 'kâr ' : 'zarar '}
            <Money value={Math.abs(chart.changeAmount)} variant="numS" tone="primary" />
            {chart.changeRatio !== null ? (
              <Text variant="footnote" tone="secondary">
                {' · getiri '}
                <Text variant="numS" tone={chart.changeRatio >= 0 ? 'up' : 'down'}>
                  {formatPercent(chart.changeRatio, { sign: 'always' })}
                </Text>
              </Text>
            ) : null}
          </Text>
        )}
      </View>
    );
  } else if (mode === 'pnl') {
    label = `${upperTR(rangeLabel)} · KÂR / ZARAR`;
    big = <Money value={chart.changeAmount} variant="hero" colorize sign="always" />;
    sub = (
      <Row>
        {chart.changeRatio !== null ? <ChangeBadge value={chart.changeRatio} size="md" /> : null}
        <Text variant="footnote" tone="secondary">
          para yatırma ve çekme hariç
        </Text>
      </Row>
    );
  } else {
    const bench = benchmarkChange(compare, view, MAIN_BENCHMARK);
    label = `${upperTR(rangeLabel)} · GETİRİ`;
    big = <BigPercent value={chart.changeRatio} />;
    sub = (
      <Row>
        <ChangeBadge value={chart.changeAmount} kind="money" size="md" />
        {bench ? (
          <Text variant="footnote" tone="secondary">
            {bench.name}{' '}
            <Text variant="numS" tone={bench.ratio >= 0 ? 'up' : 'down'}>
              {formatPercent(bench.ratio, { sign: 'always' })}
            </Text>
          </Text>
        ) : (
          <Text variant="footnote" tone="secondary">
            zaman ağırlıklı
          </Text>
        )}
      </Row>
    );
  }

  // The value header has a second line; reading a point must not pull the chart up under
  // the finger.
  const pad =
    mode === 'value' && !today && (reading.kind === 'point' || reading.kind === 'measure');

  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <Text variant="overline" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
          {label}
        </Text>
        {aside}
      </View>
      {big}
      <View style={{ marginTop: 2, gap: 4 }}>
        {sub}
        {pad ? <Text variant="footnote"> </Text> : null}
      </View>
    </View>
  );
}

function BigPercent({ value }: { value: number | null }) {
  return (
    <Text variant="hero" tone={value === null ? 'secondary' : value >= 0 ? 'up' : 'down'}>
      {value === null ? '—' : formatPercent(value, { sign: 'always' })}
    </Text>
  );
}

function Row({ children }: { children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
      {children}
    </View>
  );
}

// ── Readout panel ─────────────────────────────────────────────────────────────

interface Cell {
  label: string;
  value: ReactNode;
  note?: string;
}

function Readout({
  chart,
  mode,
  reading,
  history,
  onClear,
  onRecord,
  summaryOpen,
  onToggleSummary,
}: {
  chart: HomeChart;
  mode: ChartMode;
  reading: Reading;
  history: readonly HistoryItem[];
  onClear: () => void;
  onRecord: (h: HistoryItem) => void;
  /** The period's summary is open; a day or a measurement read by finger always shows. */
  summaryOpen: boolean;
  onToggleSummary: () => void;
}) {
  const { colors } = useTheme();
  const today = chart.span === 'day';
  const week = chart.span === 'week';
  const short = (i: number) => moment(chart, i);
  const modeCell = (v: number, colorize = mode !== 'value') =>
    mode === 'return' ? (
      <Pct value={v} />
    ) : (
      <Money
        value={v}
        variant="numS"
        decimals={0}
        colorize={colorize}
        sign={colorize ? 'always' : 'auto'}
      />
    );

  let title: string;
  let cells: Cell[] = [];
  let records: HistoryItem[] = [];
  let footnote: string | null = null;

  if (reading.kind === 'point') {
    const p = readPoint(chart, reading.index, mode, history);
    title = 'Nokta dökümü';
    if (p) {
      records = p.records.filter((r) => !r.isAuto);
      cells = [
        { label: 'Değer', value: <Money value={p.value} variant="numS" decimals={0} /> },
        {
          label: 'Net yatırılan',
          value: <Money value={p.netInvested} variant="numS" decimals={0} />,
        },
        {
          label: today ? 'Dünkü kapanıştan' : week ? 'O saat' : 'O gün',
          value: p.day ? (
            <Money value={p.day.amount} variant="numS" decimals={0} colorize sign="always" />
          ) : today ? (
            <Money value={p.sinceStart.amount} variant="numS" decimals={0} colorize sign="always" />
          ) : (
            <Dash />
          ),
          note: p.day?.ratio != null ? formatPercent(p.day.ratio, { sign: 'always' }) : undefined,
        },
        {
          label: 'Dönem K/Z',
          value: (
            <Money value={p.sinceStart.amount} variant="numS" decimals={0} colorize sign="always" />
          ),
        },
        {
          label: 'Dönem getirisi',
          value: p.sinceStart.ratio === null ? <Dash /> : <Pct value={p.sinceStart.ratio} />,
        },
        { label: 'Zirveden uzaklık', value: <Pct value={p.fromPeak} plain /> },
      ];
    }
  } else if (reading.kind === 'measure') {
    const m = measure(chart, reading.a, reading.b, mode);
    title = 'Ölçüm';
    if (m) {
      cells = [
        { label: 'Getiri', value: m.ratio === null ? <Dash /> : <Pct value={m.ratio} /> },
        {
          label: 'K/Z',
          value: <Money value={m.amount} variant="numS" decimals={0} colorize sign="always" />,
        },
        {
          label: 'Yıllık hız',
          value: m.annual === null ? <Dash /> : <Pct value={m.annual} />,
          note: m.annual === null && chart.interval === 'day' ? '90 günden kısa' : undefined,
        },
        { label: 'En yüksek', value: modeCell(m.high, false) },
        { label: 'En düşük', value: modeCell(m.low, false) },
        { label: 'En derin düşüş', value: <Pct value={m.maxDrawdown} plain /> },
      ];
      footnote = 'Para yatırma ve çekmeler hesaba katılmaz; ölçülen yalnızca yatırımın kendisi.';
    }
  } else {
    const st = periodStats(chart, mode);
    title = 'Dönem özeti';
    if (st) {
      cells = [
        today
          ? {
              label: 'Dünkü kapanış',
              value: <Money value={chart.base.value} variant="numS" decimals={0} />,
            }
          : { label: 'Dönem başı', value: modeCell(st.open, false) },
        { label: 'En yüksek', value: modeCell(st.high, false), note: short(st.highIndex) },
        { label: 'En düşük', value: modeCell(st.low, false), note: short(st.lowIndex) },
        { label: 'En derin düşüş', value: <Pct value={st.maxDrawdown} plain /> },
        today
          ? { label: 'Şu an', value: modeCell(st.close, false) }
          : {
              label: week ? 'Yükselen saat' : 'Yükselen gün',
              value: <Text variant="numS">{st.up}</Text>,
            },
        today
          ? {
              label: 'Değişim',
              value: (
                <Money
                  value={chart.changeAmount}
                  variant="numS"
                  decimals={0}
                  colorize
                  sign="always"
                />
              ),
            }
          : {
              label: week ? 'Düşen saat' : 'Düşen gün',
              value: <Text variant="numS">{st.down}</Text>,
            },
      ];
    }
  }

  const selected = reading.kind !== 'period';
  const toggle = (
    <PressableScale
      onPress={onToggleSummary}
      haptic="selection"
      accessibilityRole="button"
      accessibilityState={{ expanded: summaryOpen }}
      accessibilityLabel={`Dönem özeti, ${summaryOpen ? 'gizle' : 'göster'}`}
      hitSlop={6}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingVertical: space.sm,
      }}>
      <Text variant="caption" tone="secondary">
        Dönem özeti
      </Text>
      <ChevronDown
        size={15}
        color={colors.textSecondary}
        strokeWidth={2.4}
        style={{ transform: [{ rotate: summaryOpen ? '180deg' : '0deg' }] }}
      />
    </PressableScale>
  );
  if (!selected && !summaryOpen) return <View style={{ paddingBottom: space.xs }}>{toggle}</View>;
  return (
    <View
      style={{
        margin: space.md,
        marginTop: space.sm,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        padding: space.md,
        gap: space.sm,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 24 }}>
        {selected ? (
          <Text variant="caption" tone="secondary" style={{ flex: 1 }} numberOfLines={1}>
            {title}
          </Text>
        ) : (
          <View style={{ marginVertical: -space.sm }}>{toggle}</View>
        )}
        {selected ? (
          <PressableScale
            onPress={onClear}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel="Seçimi temizle"
            hitSlop={10}
            style={{
              width: 24,
              height: 24,
              borderRadius: 12,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors.surface,
            }}>
            <X size={14} color={colors.textSecondary} strokeWidth={2.6} />
          </PressableScale>
        ) : (
          <Text
            variant="caption"
            tone="tertiary"
            numberOfLines={1}
            style={{ flex: 1, textAlign: 'right' }}>
            dokun: nokta · 2 parmak: ölç
          </Text>
        )}
      </View>
      <Animated.View
        key={`${reading.kind}`}
        entering={FadeIn.duration(160)}
        style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: space.md }}>
        {cells.map((c) => (
          <View key={c.label} style={{ width: '33.33%', gap: 2, paddingRight: space.xs }}>
            <Text variant="caption" tone="tertiary" numberOfLines={1}>
              {c.label}
            </Text>
            {c.value}
            {c.note ? (
              <Text variant="caption" tone="tertiary" numberOfLines={1}>
                {c.note}
              </Text>
            ) : null}
          </View>
        ))}
      </Animated.View>
      {footnote ? (
        <Text variant="caption" tone="tertiary">
          {footnote}
        </Text>
      ) : null}
      {records.length > 0 ? (
        <View style={{ marginTop: space.xs, borderRadius: radius.md, overflow: 'hidden' }}>
          <AmountCurrency currency="TRY">
            {records.slice(0, 3).map((r) => (
              <TxnRow
                key={r.id}
                txn={r}
                background={colors.surfaceAlt}
                onPress={() => onRecord(r)}
              />
            ))}
          </AmountCurrency>
          {records.length > 3 ? (
            <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
              +{records.length - 3} kayıt daha
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

function Pct({ value, plain }: { value: number; plain?: boolean }) {
  return (
    <Text
      variant="numS"
      tone={plain ? (value < 0 ? 'down' : 'primary') : value >= 0 ? 'up' : 'down'}>
      {formatPercent(value, { sign: plain ? 'auto' : 'always' })}
    </Text>
  );
}

function Dash() {
  return (
    <Text variant="numS" tone="tertiary">
      —
    </Text>
  );
}

function RangeChip({
  label,
  icon: Icon,
  selected,
  onPress,
}: {
  label: string;
  icon?: LucideIcon;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const color = selected ? colors.accent : colors.textSecondary;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.92}
      accessibilityRole="button"
      accessibilityLabel={
        label === 'Özel' ? 'Özel tarih aralığı' : (RANGE_LABEL[label as HomeRange] ?? label)
      }
      accessibilityState={{ selected }}
      style={{
        flex: Icon ? 0 : label.length > 2 ? 1.5 : 1,
        width: Icon ? 34 : undefined,
        height: 32,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: selected ? colors.accentSoft : 'transparent',
      }}>
      {Icon ? (
        <Icon size={17} color={color} strokeWidth={2.3} />
      ) : (
        <Text variant="numS" color={color}>
          {label}
        </Text>
      )}
    </PressableScale>
  );
}
