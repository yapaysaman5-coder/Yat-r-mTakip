import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Search,
  Sparkles,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Allocation } from '@/components/analysis/Allocation';
import { Behavior } from '@/components/analysis/Behavior';
import { BenchmarkSheet } from '@/components/analysis/BenchmarkSheet';
import { CompareSearchSheet, periodLabel, PeriodPicker } from '@/components/analysis/Compare';
import {
  AssetResultsCard,
  ConcentrationCard,
  DrawdownCard,
} from '@/components/analysis/PerformanceExtras';
import { PerformanceCompare } from '@/components/analysis/PerformanceCompare';
import { SkillCard } from '@/components/analysis/ScienceCards';
import { WhatIfOptions } from '@/components/analysis/WhatIfOptions';
import { MonthSheet } from '@/components/history/Statement';
import { MetricInfoSheet, MetricTile } from '@/components/MetricTile';
import type { MetricKey } from '@/components/metricInfo';
import { EmptyPortfolio } from '@/components/EmptyPortfolio';
import { AccountView } from '@/components/fund/Account';
import { PreviewNote } from '@/components/PreviewNote';
import {
  ALL_TIME,
  ANALYSIS_PERIODS,
  MIN_RISK_DAYS,
  periodBounds,
  periodGain,
  type AnalysisPeriod,
  type PeriodChoice,
  type ComparedSeries,
  type MonthReturn,
} from '@/data/view/analysisView';
import { buildStatement, type MonthStatement } from '@/data/view/historyView';
import { useMarketStore } from '@/state/market';
import { useAnalysis, usePortfolioView, useWhatIfAnalysis } from '@/state/portfolio';
import { seriesColor } from '@/theme/chartColors';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, radius, space } from '@/theme/tokens';
import {
  Card,
  ChangeBadge,
  Chip,
  EmptyState,
  IconButton,
  Money,
  PressableScale,
  Screen,
  SectionHeader,
  SegmentedControl,
  Text,
  toast,
} from '@/ui';
import { ComparisonChart } from '@/ui/charts/ComparisonChart';
import { rebasePercent } from '@/ui/charts/scale';
import {
  formatCompact,
  formatMoney,
  formatNumber,
  formatPercent,
  MONTHS_TR,
  sinceDate,
  upperTR,
} from '@/utils/format';

type Section = 'whatif' | 'performance' | 'allocation' | 'davranis';
const SECTIONS: Section[] = ['whatif', 'performance', 'allocation', 'davranis'];
type Mode = 'value' | 'percent';

const BENCHMARK_NAME = 'BIST 100';
const RANGES: AnalysisPeriod[] = ANALYSIS_PERIODS;
const MAX_SERIES = 6;
const MEDALS = ['🥇', '🥈', '🥉'];
const CONTEXT = `Ölçüt: ${BENCHMARK_NAME} · Risksiz faiz: %0 (Ayarlar › Hesaplama’dan girilecek)`;

const pct = (r: number | null, decimals = 1) =>
  r === null ? '—' : formatPercent(r, { decimals, sign: 'always' });
/** Values that round to zero on screen get no colour. */
const tone = (r: number | null) =>
  r === null || Math.abs(r) < 0.00005 ? 'primary' : r > 0 ? 'up' : 'down';
const dec2 = (n: number | null) =>
  n === null ? '—' : formatNumber(n, { minDecimals: 2, maxDecimals: 2 });

type Page = 'analiz' | 'fon';

/**
 * Analiz and Fon on one tab: two big titles at the top switch between them (the tab bar's old
 * Fon place went to İzleme). Links: `?ekran=fon`, `?bolum=davranis`.
 */
export default function AnalysisScreen() {
  const router = useRouter();
  const { bolum, ekran } = useLocalSearchParams<{ bolum?: string; ekran?: string }>();
  const fromLink = (b?: string) =>
    b && (SECTIONS as string[]).includes(b) ? (b as Section) : null;
  const [page, setPage] = useState<Page>(ekran === 'fon' ? 'fon' : 'analiz');
  const [section, setSection] = useState<Section>(fromLink(bolum) ?? 'whatif');
  // Links from the science guide open a section ("?bolum=davranis").
  const [linked, setLinked] = useState(`${bolum}|${ekran}`);
  if (`${bolum}|${ekran}` !== linked) {
    setLinked(`${bolum}|${ekran}`);
    const s = fromLink(bolum);
    if (s) {
      setSection(s);
      setPage('analiz');
    }
    if (ekran === 'fon') setPage('fon');
  }
  const [info, setInfo] = useState<{ key: MetricKey; value: string } | null>(null);
  const open = (key: MetricKey, value: string) => setInfo({ key, value });
  const view = usePortfolioView();
  const header = (
    <PageSwitchHeader
      page={page}
      onChange={setPage}
      subtitle={page === 'fon' ? upperTR(view.portfolio.name) : undefined}
      right={
        page === 'analiz' ? (
          <IconButton
            icon={BookOpen}
            accessibilityLabel="Bilim Rehberi"
            onPress={() => router.push('/rehber')}
          />
        ) : undefined
      }
    />
  );

  if (page === 'fon') {
    return (
      <Screen withTabBar header={header}>
        <AccountView />
      </Screen>
    );
  }

  if (view.empty) {
    return (
      <Screen withTabBar header={header}>
        <EmptyPortfolio message="Performans ve “Ya Olsaydı?” hesapları ilk kayıtlarınla başlar." />
      </Screen>
    );
  }

  return (
    <Screen withTabBar header={header}>
      {view.isDemo ? <PreviewNote /> : null}
      <Scorecard onInfo={open} />
      <SegmentedControl
        value={section}
        onChange={setSection}
        options={[
          { key: 'whatif', label: 'Ya Olsaydı?' },
          { key: 'performance', label: 'Performans' },
          { key: 'allocation', label: 'Dağılım' },
          { key: 'davranis', label: 'Davranış' },
        ]}
      />
      {section === 'whatif' ? <WhatIf /> : null}
      {section === 'performance' ? <Performance onInfo={open} /> : null}
      {section === 'allocation' ? <Allocation /> : null}
      {section === 'davranis' ? <Behavior /> : null}
      <MetricInfoSheet
        metric={info?.key ?? null}
        value={info?.value}
        context={
          info && ['alpha', 'beta', 'sharpe', 'sortino', 'excess'].includes(info.key)
            ? CONTEXT
            : undefined
        }
        onClose={() => setInfo(null)}
      />
    </Screen>
  );
}

/** "Analiz  Fon": two large titles, the chosen one bright, the other dim (a tap switches). */
function PageSwitchHeader({
  page,
  onChange,
  subtitle,
  right,
}: {
  page: Page;
  onChange: (p: Page) => void;
  subtitle?: string;
  right?: ReactNode;
}) {
  const { colors } = useTheme();
  const pages: { key: Page; label: string }[] = [
    { key: 'analiz', label: 'Analiz' },
    { key: 'fon', label: 'Fon' },
  ];
  return (
    <View
      style={{
        paddingHorizontal: GUTTER,
        paddingTop: space.md,
        paddingBottom: space.md,
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: space.md,
      }}>
      <View style={{ flex: 1 }}>
        <Text variant="overline" tone="tertiary" style={{ minHeight: 16 }}>
          {subtitle ?? ' '}
        </Text>
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: space.lg }}>
          {pages.map((p) => {
            const on = p.key === page;
            return (
              <PressableScale
                key={p.key}
                onPress={() => onChange(p.key)}
                haptic="selection"
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={p.label}
                hitSlop={8}>
                <Text variant="title1" color={on ? colors.text : colors.textTertiary}>
                  {p.label}
                </Text>
                <View
                  style={{
                    height: 3,
                    borderRadius: 2,
                    marginTop: 2,
                    width: on ? 28 : 0,
                    backgroundColor: colors.accent,
                  }}
                />
              </PressableScale>
            );
          })}
        </View>
      </View>
      {right ? <View style={{ flexDirection: 'row', gap: space.sm }}>{right}</View> : null}
    </View>
  );
}

/* ───────────────────────── Scorecard ───────────────────────── */

function Scorecard({ onInfo }: { onInfo: (k: MetricKey, v: string) => void }) {
  const { summary, series } = usePortfolioView();
  const m = useAnalysis().metrics;
  const today = pct(summary.dailyChangeRatio, 2);
  return (
    <Card>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: space.md,
        }}>
        <SectionHeader title="PERFORMANS KARNESİ" />
        <Text variant="caption" tone="tertiary">
          {series.dates.length ? sinceDate(`${series.dates[0]}T12:00:00Z`) : ''}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        <MetricTile
          label="Bugün"
          value={today}
          tone={tone(summary.dailyChangeRatio)}
          sub={formatMoney(summary.dailyChange, { sign: 'always', decimals: 0 })}
          onPress={() => onInfo('today', today)}
        />
        <MetricTile
          label="TWR"
          value={pct(m?.twr ?? null)}
          tone={tone(m?.twr ?? null)}
          sub={
            !m
              ? 'en az 2 gün gerekir'
              : m.twrAnnual !== null
                ? `yıllık ${pct(m.twrAnnual)}`
                : `${m.days} gün · yıllık oran 1 yılda`
          }
          onPress={() => onInfo('twr', pct(m?.twr ?? null))}
        />
        {m && !m.annualized ? (
          <MetricTile
            label="Para ağırlıklı"
            value={pct(m.mwr)}
            tone={tone(m.mwr)}
            sub="dönem · XIRR 1 yılda"
            onPress={() => onInfo('xirr', pct(m.mwr))}
          />
        ) : (
          <MetricTile
            label="XIRR (yıllık)"
            value={pct(m?.xirr ?? null)}
            tone={tone(m?.xirr ?? null)}
            sub="nakit akışına göre"
            onPress={() => onInfo('xirr', pct(m?.xirr ?? null))}
          />
        )}
        <MetricTile
          label={m && !m.annualized ? 'Alpha (dönem)' : 'Alpha (yıllık)'}
          value={pct(m?.alpha ?? null)}
          tone={tone(m?.alpha ?? null)}
          sub={
            m?.beta != null
              ? `${BENCHMARK_NAME} · β ${dec2(m.beta)}`
              : m && m.days < MIN_RISK_DAYS + 1
                ? `en az ${MIN_RISK_DAYS} gün gerekir`
                : 'ölçüt fiyatı bekleniyor'
          }
          onPress={() => onInfo('alpha', pct(m?.alpha ?? null))}
        />
      </View>
    </Card>
  );
}

/* ───────────────────────── Ya Olsaydı? ───────────────────────── */

function WhatIf() {
  const analysis = useWhatIfAnalysis();
  const syncing = useMarketStore((s) => s.syncing);
  const online = useMarketStore((s) => s.online);
  if (analysis.series.length < 2) {
    return (
      <EmptyState
        icon={BarChart3}
        title={syncing ? 'Ölçüt fiyatları indiriliyor…' : 'Ölçüt fiyatları henüz yok'}
        message={
          online === false
            ? 'İnternet bağlantısı gelince altın, BIST 100, S&P 500, Dolar/TL ve diğerlerinin geçmiş fiyatları indirilecek.'
            : 'Altın, BIST 100, S&P 500, Dolar/TL ve diğerlerinin ilk kaydından bugüne günlük fiyatları indiriliyor. Birazdan burada.'
        }
      />
    );
  }
  return <WhatIfBody />;
}

function WhatIfBody() {
  const { colors, dark } = useTheme();
  const analysis = useWhatIfAnalysis();
  const ccy = analysis.options.currency;
  const sym = ccy === 'USD' ? '$' : '₺';
  const [detail, setDetail] = useState<ComparedSeries | null>(null);
  const BENCHMARKS = analysis.series;
  const VALUES = Object.fromEntries(BENCHMARKS.map((b) => [b.key, b.values]));
  const NET_INVESTED = analysis.netInvested;
  const [range, setRange] = useState<AnalysisPeriod>('Tümü');
  const [league, setLeague] = useState<PeriodChoice>(ALL_TIME);
  const [leagueOpen, setLeagueOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<Mode>('value');
  const [visible, setVisible] = useState<string[]>(
    ['me', 'xu100', 'gold', 'spx', 'usd'].filter((k) => k in VALUES),
  );

  const start = analysis.periodStart[range];
  const dates = analysis.dates.slice(start);
  const toggle = (key: string) => {
    if (key === 'me') return;
    if (visible.includes(key)) setVisible(visible.filter((k) => k !== key));
    else if (visible.length >= MAX_SERIES)
      toast.show({ message: `Aynı anda en fazla ${MAX_SERIES} seri` });
    else setVisible([...visible, key]);
  };

  const series = BENCHMARKS.filter((b) => visible.includes(b.key)).map((b) => ({
    key: b.key,
    name: b.name,
    color: seriesColor(b.key, dark, colors.accent),
    emphasis: b.key === 'me',
    values:
      mode === 'value'
        ? VALUES[b.key].slice(start)
        : rebasePercent(VALUES[b.key], NET_INVESTED, start, analysis.periodInception[range]),
  }));

  const last = analysis.dates.length - 1;
  // The league has its own period (a template or a chosen day): today's value for the whole
  // history, else what each option earned in the period (money put in or taken out removed).
  const bounds = periodBounds(analysis, league);
  const lstart = bounds.start;
  const inception = bounds.inception;
  const whole = league.kind === 'preset' ? league.period === 'Tümü' : inception;
  const lname = periodLabel(league);
  const gain = (key: string) => periodGain(VALUES[key], NET_INVESTED, lstart, inception);
  const periodPct = (key: string) =>
    rebasePercent(VALUES[key], NET_INVESTED, lstart, inception).at(-1) ?? 0;
  const score = (key: string) => (whole ? VALUES[key][last] : gain(key));
  const me = score('me');
  const ranked = [...BENCHMARKS].sort((a, b) => score(b.key) - score(a.key));
  const myRank = ranked.findIndex((b) => b.key === 'me') + 1;
  const netInvested = NET_INVESTED[last];
  const beaten = BENCHMARKS.filter((b) => b.key !== 'me' && score(b.key) < me).length;
  const best = ranked.find((b) => b.key !== 'me')!;
  // Real return only makes sense against TL inflation.
  const realReturn =
    VALUES.cpi && ccy === 'TRY' && whole ? VALUES.me[last] / VALUES.cpi[last] - 1 : null;

  return (
    <View style={{ gap: space.lg }}>
      <Card padding={0} style={{ paddingVertical: space.lg }}>
        <View style={{ paddingHorizontal: space.lg, gap: space.xs }}>
          <Text variant="title3">Aynı parayı başka yere yatırsaydın?</Text>
        </View>
        <View style={{ paddingHorizontal: space.lg, marginTop: space.md }}>
          <WhatIfOptions analysis={analysis} />
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: space.lg,
            marginTop: space.lg,
            gap: space.sm,
          }}>
          <View style={{ flexDirection: 'row', gap: 2, flexShrink: 1, flexWrap: 'wrap' }}>
            {RANGES.map((r) => (
              <Chip
                key={r}
                label={r}
                size="sm"
                selected={r === range}
                onPress={() => setRange(r)}
              />
            ))}
          </View>
        </View>
        <SegmentedControl
          size="sm"
          value={mode}
          onChange={setMode}
          style={{ marginHorizontal: space.lg, marginTop: space.md }}
          options={[
            { key: 'value', label: `${sym} Değer` },
            { key: 'percent', label: '% Getiri' },
          ]}
        />

        <View style={{ paddingLeft: space.lg, paddingRight: space.sm, marginTop: space.lg }}>
          <ComparisonChart
            dates={dates}
            series={series}
            reference={
              mode === 'value'
                ? { values: NET_INVESTED.slice(start), label: 'Net yatırılan' }
                : undefined
            }
            zeroLine={mode === 'percent'}
            formatAxis={(v) =>
              mode === 'value'
                ? `${ccy === 'USD' ? '$' : ''}${formatCompact(v)}`
                : formatPercent(v, { decimals: 0 })
            }
            formatValue={(v) =>
              mode === 'value'
                ? formatMoney(v, { decimals: 0, currency: ccy })
                : formatPercent(v, { decimals: 1, sign: 'always' })
            }
            height={250}
          />
        </View>

        <View style={{ paddingHorizontal: space.lg, marginTop: space.sm, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            {mode === 'value' ? (
              <>
                <View
                  style={{
                    width: 16,
                    height: 0,
                    borderTopWidth: 1.5,
                    borderStyle: 'dashed',
                    borderColor: colors.textTertiary,
                  }}
                />
                <Text variant="caption" tone="tertiary">
                  Net yatırılan para
                </Text>
                <Text variant="caption" tone="tertiary">
                  ·
                </Text>
              </>
            ) : null}
            <Text variant="caption" tone="tertiary" style={{ flex: 1 }}>
              Değerleri görmek için grafiğe dokunup kaydır
            </Text>
          </View>
          <Text variant="overline" tone="tertiary">
            GRAFİKTE GÖSTER
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
            {BENCHMARKS.map((b) => (
              <Chip
                key={b.key}
                label={b.name}
                size="sm"
                dotColor={seriesColor(b.key, dark, colors.accent)}
                selected={visible.includes(b.key)}
                onPress={() => toggle(b.key)}
              />
            ))}
          </View>
        </View>
      </Card>

      <Card padding={0} style={{ paddingVertical: space.sm }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            paddingLeft: space.lg,
            paddingRight: space.sm,
            paddingTop: space.xs,
          }}>
          <PressableScale
            onPress={() => setLeagueOpen(!leagueOpen)}
            haptic="selection"
            accessibilityRole="button"
            accessibilityState={{ expanded: leagueOpen }}
            accessibilityLabel={`Lig tablosu, ${ranked.length} seçenek içinde ${myRank}. sıradasın`}
            style={{ flex: 1, gap: 2, paddingVertical: space.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
              {leagueOpen ? (
                <ChevronDown size={16} color={colors.textTertiary} strokeWidth={2.4} />
              ) : (
                <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2.4} />
              )}
              <Text variant="overline" tone="secondary">
                LİG TABLOSU
              </Text>
            </View>
            {leagueOpen ? null : (
              <Text variant="caption" tone="tertiary" numberOfLines={1}>
                {lname} · {ranked.length} seçenekte {myRank}. sıradasın
                {myRank === 1 ? '' : ` · ${MEDALS[0]} ${ranked[0].name}`}
              </Text>
            )}
          </PressableScale>
          <IconButton
            icon={Search}
            size={34}
            accessibilityLabel="Karşılaştırmaya enstrüman ekle"
            onPress={() => setAdding(true)}
          />
        </View>
        {leagueOpen ? (
          <View style={{ paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xs }}>
            <PeriodPicker
              value={league}
              onChange={setLeague}
              min={analysis.dates[0]}
              max={analysis.dates[last]}
            />
            <Text variant="caption" tone="tertiary" style={{ textAlign: 'right' }}>
              {whole ? 'Sıralama: bugünkü değer' : 'Sıralama: dönemde kazanç'}
            </Text>
          </View>
        ) : null}
        {(leagueOpen ? ranked : []).map((b, i) => {
          const value = score(b.key);
          const isMe = b.key === 'me';
          return (
            <PressableScale
              key={b.key}
              onPress={() => setDetail(b)}
              haptic="selection"
              scaleTo={0.985}
              accessibilityRole="button"
              accessibilityLabel={`${b.name} ayrıntısı`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                paddingVertical: space.md - 2,
                paddingRight: space.lg,
                paddingLeft: isMe ? space.sm : space.lg,
                marginHorizontal: isMe ? space.sm : 0,
                borderRadius: isMe ? radius.md : 0,
                backgroundColor: isMe ? colors.accentSoft : 'transparent',
              }}>
              <View style={{ width: 24, alignItems: 'center' }}>
                {i < 3 ? (
                  <Text style={{ fontSize: 17, lineHeight: 22 }}>{MEDALS[i]}</Text>
                ) : (
                  <Text variant="numS" tone="tertiary">
                    {i + 1}
                  </Text>
                )}
              </View>
              <View
                style={{
                  width: 4,
                  height: 26,
                  borderRadius: 2,
                  backgroundColor: seriesColor(b.key, dark, colors.accent),
                }}
              />
              <View style={{ flex: 1 }}>
                <Text variant={isMe ? 'bodyStrong' : 'callout'} tone={isMe ? 'accent' : 'primary'}>
                  {b.name}
                </Text>
                <Text variant="caption" tone="secondary">
                  {whole
                    ? `${pct(netInvested > 0 ? (value - netInvested) / netInvested : null)} getiri`
                    : `${pct(periodPct(b.key), 2)} · değer ${formatMoney(VALUES[b.key][last], { decimals: 0, currency: ccy })}`}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 3 }}>
                <Money
                  value={value}
                  variant="numM"
                  decimals={0}
                  currency={ccy}
                  sign={whole ? 'auto' : 'always'}
                  colorize={!whole}
                />
                {isMe ? (
                  <Text variant="caption" tone="accent">
                    SEN
                  </Text>
                ) : (
                  <ChangeBadge
                    value={value - me}
                    kind="money"
                    variant="plain"
                    decimals={0}
                    currency={ccy}
                  />
                )}
              </View>
            </PressableScale>
          );
        })}
      </Card>
      <BenchmarkSheet
        series={detail}
        analysis={analysis}
        period={range}
        onClose={() => setDetail(null)}
      />
      <CompareSearchSheet visible={adding} onClose={() => setAdding(false)} />

      <Card variant="alt">
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
            marginBottom: space.md,
          }}>
          <Sparkles size={18} color={colors.accent2} strokeWidth={2.4} />
          <Text variant="title3">Özet</Text>
        </View>
        <View style={{ gap: space.sm }}>
          <Insight
            text={`${whole ? '' : `${lname}: `}Portföyün ${BENCHMARKS.length - 1} seçenekten ${beaten} tanesini geride bıraktı.`}
          />
          <Insight
            text={
              score(best.key) > me
                ? `${whole ? 'En iyi seçenek' : `${lname} en iyisi`} ${best.name} olurdu: ${formatMoney(score(best.key) - me, { decimals: 0, currency: ccy })} daha fazla.`
                : `${whole ? 'Tüm seçeneklerden' : `${lname} tüm seçeneklerden`} iyi gittin: en yakın ${best.name}, ${formatMoney(me - score(best.key), { decimals: 0, currency: ccy })} geride.`
            }
          />
          {realReturn !== null ? (
            <Insight
              text={`Enflasyona (TÜFE) göre reel getirin ${pct(realReturn)}${realReturn < 0 ? ': paranın alım gücü biraz azaldı.' : '.'}`}
            />
          ) : null}
        </View>
      </Card>
    </View>
  );
}

function Insight({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
      <View
        style={{
          width: 6,
          height: 6,
          borderRadius: 3,
          backgroundColor: colors.accent2,
          marginTop: 7,
        }}
      />
      <Text variant="footnote" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

/* ───────────────────────── Performans ───────────────────────── */

const points = (r: number | null, unit: string) =>
  r === null
    ? '—'
    : `${formatNumber(r * 100, { minDecimals: 1, maxDecimals: 1, sign: 'always' })}${unit}`;

function monthLabel(yyyymm: string) {
  const [y, m] = yyyymm.split('-').map(Number);
  return `${MONTHS_TR[m - 1]} ${y}`;
}

function Performance({ onInfo }: { onInfo: (k: MetricKey, v: string) => void }) {
  const analysis = useAnalysis();
  const m = analysis.metrics;
  const main = analysis.mainBenchmark;
  if (!m) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Biraz daha geçmiş gerekiyor"
        message="Risk ve getiri ölçüleri en az iki günlük değer geçmişiyle hesaplanır."
      />
    );
  }

  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <SectionHeader title="RİSK VE GETİRİ" style={{ marginBottom: space.md }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <MetricTile
            label="Beta"
            value={dec2(m.beta)}
            sub={
              m.volatility === null
                ? `en az ${MIN_RISK_DAYS} gün gerekir`
                : main
                  ? `${BENCHMARK_NAME}’e göre`
                  : 'ölçüt fiyatı yok'
            }
            onPress={() => onInfo('beta', dec2(m.beta))}
          />
          <MetricTile
            label="Volatilite (yıllık)"
            value={m.volatility === null ? '—' : formatPercent(m.volatility, { decimals: 1 })}
            sub={
              m.riskLevel === null
                ? `en az ${MIN_RISK_DAYS} gün gerekir`
                : `Risk seviyesi ${m.riskLevel} / 7`
            }
            onPress={() =>
              onInfo(
                'volatility',
                m.volatility === null ? '—' : formatPercent(m.volatility, { decimals: 1 }),
              )
            }
          />
          <MetricTile
            label="Sharpe"
            value={dec2(m.sharpe)}
            sub="risk başına getiri"
            onPress={() => onInfo('sharpe', dec2(m.sharpe))}
          />
          <MetricTile
            label="Sortino"
            value={dec2(m.sortino)}
            sub="düşüş riskine göre"
            onPress={() => onInfo('sortino', dec2(m.sortino))}
          />
          <MetricTile
            label="Maks. düşüş"
            value={formatPercent(-m.maxDrawdown, { decimals: 1 })}
            tone="down"
            sub="zirveden en büyük kayıp"
            onPress={() => onInfo('maxDrawdown', formatPercent(-m.maxDrawdown, { decimals: 1 }))}
          />
          <MetricTile
            label="Fazla getiri"
            value={points(m.excessReturn, ' p')}
            tone={tone(m.excessReturn)}
            sub={`${BENCHMARK_NAME}’e göre, tüm dönem`}
            onPress={() => onInfo('excess', points(m.excessReturn, ' puan'))}
          />
          {m.bestMonth && m.worstMonth ? (
            <>
              <MetricTile
                label="En iyi ay"
                value={pct(m.bestMonth.ratio)}
                tone={tone(m.bestMonth.ratio)}
                sub={monthLabel(m.bestMonth.month)}
                onPress={() => onInfo('bestMonth', pct(m.bestMonth!.ratio))}
              />
              <MetricTile
                label="En kötü ay"
                value={pct(m.worstMonth.ratio)}
                tone={tone(m.worstMonth.ratio)}
                sub={monthLabel(m.worstMonth.month)}
                onPress={() => onInfo('bestMonth', pct(m.worstMonth!.ratio))}
              />
            </>
          ) : null}
        </View>
      </Card>

      <PerformanceCompare analysis={analysis} />

      <SkillCard />
      <DrawdownCard />
      <AssetResultsCard />
      <ConcentrationCard />
      <MonthlyHeatmap months={m.months} />
    </View>
  );
}

function MonthlyHeatmap({ months }: { months: MonthReturn[] }) {
  const { colors } = useTheme();
  const view = usePortfolioView();
  const [open, setOpen] = useState<MonthStatement | null>(null);
  const statement = buildStatement(view);
  const years = [...new Set(months.map((x) => x.month.slice(0, 4)))];
  const max = Math.max(1e-9, ...months.map((x) => Math.abs(x.ratio)));
  const SHORT = ['O', 'Ş', 'M', 'N', 'M', 'H', 'T', 'A', 'E', 'E', 'K', 'A'];
  return (
    <Card>
      <SectionHeader title="AYLIK GETİRİ HARİTASI" style={{ marginBottom: space.md }} />
      <View style={{ flexDirection: 'row', marginLeft: 40, marginBottom: 4 }}>
        {SHORT.map((s, i) => (
          <Text
            key={i}
            variant="caption"
            tone="tertiary"
            align="center"
            style={{ flex: 1, fontSize: 10 }}>
            {s}
          </Text>
        ))}
      </View>
      {years.map((y) => (
        <View
          key={y}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 3, marginBottom: 3 }}>
          <Text variant="caption" tone="secondary" style={{ width: 37 }}>
            {y}
          </Text>
          {Array.from({ length: 12 }, (_, mi) => {
            const key = `${y}-${String(mi + 1).padStart(2, '0')}`;
            const cell = months.find((x) => x.month === key);
            const strength = cell ? 0.18 + 0.7 * Math.min(1, Math.abs(cell.ratio) / max) : 0;
            const base = cell && cell.ratio < 0 ? colors.down : colors.up;
            const month = statement.find((s) => s.month === key);
            return (
              <PressableScale
                key={key}
                disabled={!month}
                onPress={() => setOpen(month ?? null)}
                haptic="selection"
                scaleTo={0.9}
                accessibilityRole={month ? 'button' : undefined}
                accessibilityLabel={cell ? `${monthLabel(key)} ${pct(cell.ratio)}` : undefined}
                style={{
                  flex: 1,
                  height: 30,
                  borderRadius: 6,
                  backgroundColor: cell ? base : colors.surfaceAlt,
                  opacity: cell ? strength : 0.5,
                }}
              />
            );
          })}
        </View>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: space.sm }}>
        <Text variant="caption" tone="tertiary">
          Koyu renk = büyük hareket
        </Text>
        <Text variant="caption" tone="tertiary">
          Dokun: ay dökümü
        </Text>
      </View>
      <MonthSheet month={open} onClose={() => setOpen(null)} />
    </Card>
  );
}
