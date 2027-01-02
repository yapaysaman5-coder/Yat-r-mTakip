import { useLocalSearchParams } from 'expo-router';
import {
  BarChart3,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Plus,
  Sparkles,
} from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Allocation } from '@/components/analysis/Allocation';
import { Behavior } from '@/components/analysis/Behavior';
import { BenchmarkSheet } from '@/components/analysis/BenchmarkSheet';
import { CompareSearchSheet, periodLabel, PeriodChips } from '@/components/analysis/Compare';
import { AssetResultsCard, DrawdownCard } from '@/components/analysis/PerformanceExtras';
import { WhatIfOptions } from '@/components/analysis/WhatIfOptions';
import { MonthSheet } from '@/components/history/Statement';
import { MetricInfoSheet, MetricTile } from '@/components/MetricTile';
import type { MetricKey } from '@/components/metricInfo';
import { EmptyPortfolio } from '@/components/EmptyPortfolio';
import { PreviewNote } from '@/components/PreviewNote';
import {
  ALL_TIME,
  MIN_RISK_DAYS,
  periodBounds,
  periodGain,
  returnPath,
  type PeriodChoice,
  type ComparedSeries,
  type MonthReturn,
  periodReturn,
} from '@/data/view/analysisView';
import { buildStatement, type MonthStatement } from '@/data/view/historyView';
import { useMarketStore } from '@/state/market';
import { useAnalysis, usePortfolioView, useWhatIfAnalysis } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { seriesColor } from '@/theme/chartColors';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  Card,
  ChangeBadge,
  Chip,
  EmptyState,
  Money,
  PressableScale,
  Screen,
  SectionHeader,
  SegmentedControl,
  TabHeader,
  Text,
  toast,
} from '@/ui';
import { ComparisonChart } from '@/ui/charts/ComparisonChart';
import { rebasePercent } from '@/ui/charts/scale';
import { formatNumber, formatPercent, MONTHS_TR, sinceDate, MASK } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

type Section = 'whatif' | 'performance' | 'allocation' | 'davranis';
const SECTIONS: Section[] = ['whatif', 'performance', 'allocation', 'davranis'];
type Mode = 'value' | 'percent';

/** Lines beside the portfolio on the chart at once (more cannot be told apart). */
const MAX_SERIES = 6;
const MEDALS = ['🥇', '🥈', '🥉'];

const pct = (r: number | null, decimals = 1) =>
  r === null ? '—' : formatPercent(r, { decimals, sign: 'always' });
/** A difference in percentage points ("+2,4 p"). */
const points = (r: number | null, unit: string) =>
  r === null
    ? '—'
    : `${formatNumber(r * 100, { minDecimals: 1, maxDecimals: 1, sign: 'always' })}${unit}`;
/** Values that round to zero on screen get no colour. */
const tone = (r: number | null) =>
  r === null || Math.abs(r) < 0.00005 ? 'primary' : r > 0 ? 'up' : 'down';

/**
 * Analiz (docs/01-PROJE-DOKUMANI.md §6.7): the scorecard, then Karşılaştır, Performans,
 * Dağılım and Davranış. Links: `?bolum=davranis`.
 */
export default function AnalysisScreen() {
  const { bolum } = useLocalSearchParams<{ bolum?: string }>();
  const fromLink = (b?: string) =>
    b && (SECTIONS as string[]).includes(b) ? (b as Section) : null;
  const [section, setSection] = useState<Section>(fromLink(bolum) ?? 'whatif');
  // Links from the science guide open a section ("?bolum=davranis").
  const [linked, setLinked] = useState(bolum);
  if (bolum !== linked) {
    setLinked(bolum);
    const s = fromLink(bolum);
    if (s) setSection(s);
  }
  const [info, setInfo] = useState<{ key: MetricKey; value: string } | null>(null);
  const open = (key: MetricKey, value: string) => setInfo({ key, value });
  const view = usePortfolioView();
  const header = <TabHeader title="Analiz" />;

  if (view.empty) {
    return (
      <Screen withTabBar header={header}>
        <EmptyPortfolio message="Karşılaştırma ve performans hesapları ilk kayıtlarınla başlar." />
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
          { key: 'whatif', label: 'Karşılaştır' },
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
        onClose={() => setInfo(null)}
      />
    </Screen>
  );
}

/* ───────────────────────── Scorecard ───────────────────────── */

function Scorecard({ onInfo }: { onInfo: (k: MetricKey, v: string) => void }) {
  const { formatMoney } = useAmounts();
  const { summary, series } = usePortfolioView();
  const m = useAnalysis().metrics;
  const privacy = useSettings((s) => s.privacyMode);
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
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
        <MetricTile
          label="Bugün"
          value={today}
          tone={tone(summary.dailyChangeRatio)}
          sub={
            privacy ? `₺${MASK}` : formatMoney(summary.dailyChange, { sign: 'always', decimals: 0 })
          }
          onPress={() => onInfo('today', today)}
          basis="30%"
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
                : `${m.days} gün · yıllık 1 yılda`
          }
          onPress={() => onInfo('twr', pct(m?.twr ?? null))}
          basis="30%"
        />
        {m && !m.annualized ? (
          <MetricTile
            label="Getirin"
            value={pct(m.mwr)}
            tone={tone(m.mwr)}
            sub="dönem · XIRR 1 yılda"
            onPress={() => onInfo('xirr', pct(m.mwr))}
            basis="30%"
          />
        ) : (
          <MetricTile
            label="XIRR"
            value={pct(m?.xirr ?? null)}
            tone={tone(m?.xirr ?? null)}
            sub="yıllık, para akışıyla"
            onPress={() => onInfo('xirr', pct(m?.xirr ?? null))}
            basis="30%"
          />
        )}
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
  const { formatMoney, formatCompact } = useAmounts();
  const { colors, dark } = useTheme();
  const analysis = useWhatIfAnalysis();
  const ccy = analysis.options.currency;
  const sym = ccy === 'USD' ? '$' : '₺';
  const [detail, setDetail] = useState<ComparedSeries | null>(null);
  const BENCHMARKS = analysis.series;
  const VALUES = Object.fromEntries(BENCHMARKS.map((b) => [b.key, b.values]));
  const NET_INVESTED = analysis.netInvested;
  const INVESTED = Object.fromEntries(BENCHMARKS.map((b) => [b.key, b.netInvested]));
  // One period for the chart, the league and the summary: a template or a chosen day.
  const [period, setPeriod] = useState<PeriodChoice>(ALL_TIME);
  const [leagueOpen, setLeagueOpen] = useState(true);
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<Mode>('value');
  const chosen = useSettings((s) => s.perfCompare);
  const setChosen = useSettings((s) => s.setPerfCompare);
  const panelOpen = useSettings((s) => s.perfPanelOpen);
  const setPanelOpen = useSettings((s) => s.setPerfPanelOpen);

  const others = BENCHMARKS.filter((b) => b.key !== 'me');
  const picked = others.filter((o) => chosen.includes(o.key));
  const colorOf = (key: string) => seriesColor(key, dark, colors.accent);
  const toggle = (key: string) => {
    if (chosen.includes(key)) setChosen(chosen.filter((k) => k !== key));
    else if (picked.length >= MAX_SERIES)
      toast.show({ message: `Aynı anda en fazla ${MAX_SERIES} karşılaştırma` });
    else setChosen([...chosen, key]);
  };

  const last = analysis.dates.length - 1;
  const { start, inception } = periodBounds(analysis, period);
  const dates = analysis.dates.slice(start);
  const shown = BENCHMARKS.filter((b) => b.key === 'me' || chosen.includes(b.key));
  // % Getiri: the portfolio's time-weighted return against each one's price change from the
  // same day (money in and out does not move it).
  const paths = new Map(shown.map((b) => [b.key, returnPath(b, start, inception)]));
  const endOf = (key: string) => paths.get(key)?.at(-1) ?? 0;
  const series = shown.map((b) => ({
    key: b.key,
    name: b.name,
    color: colorOf(b.key),
    emphasis: b.key === 'me',
    values: mode === 'value' ? VALUES[b.key].slice(start) : (paths.get(b.key) ?? []),
  }));
  const returnRows = [...shown].sort((a, b) => endOf(b.key) - endOf(a.key));

  // The league: today's value for the whole history, else what each option earned in the
  // period (money put in or taken out removed).
  const whole = period.kind === 'preset' ? period.period === 'Tümü' : inception;
  const lname = periodLabel(period);
  const gain = (key: string) => periodGain(VALUES[key], INVESTED[key], start, inception);
  const score = (key: string) => (whole ? VALUES[key][last] : gain(key));
  const me = score('me');
  const ranked = [...BENCHMARKS].sort((a, b) => score(b.key) - score(a.key));
  const myRank = ranked.findIndex((b) => b.key === 'me') + 1;
  const beaten = BENCHMARKS.filter((b) => b.key !== 'me' && score(b.key) < me).length;
  const best = ranked.find((b) => b.key !== 'me')!;
  // Real return only makes sense against TL inflation.
  const realReturn =
    VALUES.cpi && ccy === 'TRY' && whole ? VALUES.me[last] / VALUES.cpi[last] - 1 : null;
  // The same time-weighted return the chart's "% Getiri" and the detail sheet show.
  const periodPct = (key: string) =>
    periodReturn(
      BENCHMARKS.find((b) => b.key === key)!,
      start,
      inception,
    );
  /** What is there now against the money still in (nothing once more came out than went in). */
  const moneyReturn = (key: string) => {
    const put = INVESTED[key][last];
    return put > 0 ? VALUES[key][last] / put - 1 : null;
  };
  const Chevron = panelOpen ? ChevronUp : ChevronDown;

  return (
    <View style={{ gap: space.lg }}>
      <Card padding={0} style={{ paddingVertical: space.lg }}>
        <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
          <Text variant="title3">Aynı parayı başka yere yatırsaydın?</Text>
          <WhatIfOptions analysis={analysis} />

          {/* What to compare with: every benchmark and the added instruments. */}
          <View style={{ borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}>
            <PressableScale
              highlight
              onPress={() => setPanelOpen(!panelOpen)}
              haptic="selection"
              accessibilityRole="button"
              accessibilityState={{ expanded: panelOpen }}
              accessibilityLabel={`Karşılaştırılanlar: ${picked.map((p) => p.name).join(', ') || 'yok'}. Değiştir`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                paddingVertical: space.sm,
                paddingHorizontal: space.md,
              }}>
              <Text variant="overline" tone="tertiary">
                GRAFİKTE
              </Text>
              <View style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                {picked.map((p) => (
                  <View
                    key={p.key}
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      backgroundColor: colorOf(p.key),
                    }}
                  />
                ))}
                <Text
                  variant="footnote"
                  tone="secondary"
                  numberOfLines={1}
                  style={{ flexShrink: 1 }}>
                  {picked.length ? `${picked.length} seçili` : 'Ölçüt seç'}
                </Text>
              </View>
              <Text variant="caption" tone="tertiary">
                {others.length} seçenek
              </Text>
              <Chevron size={18} color={colors.textTertiary} strokeWidth={2.4} />
            </PressableScale>
            {panelOpen ? (
              <View
                style={{
                  flexDirection: 'row',
                  flexWrap: 'wrap',
                  gap: space.xs + 2,
                  paddingHorizontal: space.md,
                  paddingBottom: space.md,
                }}>
                {others.map((o) => (
                  <Chip
                    key={o.key}
                    size="sm"
                    label={o.name}
                    dotColor={colorOf(o.key)}
                    selected={chosen.includes(o.key)}
                    onPress={() => toggle(o.key)}
                  />
                ))}
                <Chip
                  size="sm"
                  icon={Plus}
                  label="Enstrüman ekle"
                  onPress={() => setAdding(true)}
                  accessibilityLabel="Karşılaştırmaya enstrüman ekle"
                />
              </View>
            ) : null}
          </View>

          <PeriodChips
            value={period}
            onChange={setPeriod}
            min={analysis.dates[0]}
            max={analysis.dates[last]}
          />
          <SegmentedControl
            size="sm"
            value={mode}
            onChange={setMode}
            options={[
              { key: 'value', label: `${sym} Değer` },
              { key: 'percent', label: '% Getiri' },
            ]}
          />
        </View>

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

        <View style={{ paddingHorizontal: space.lg, marginTop: space.sm, gap: space.xs }}>
          {mode === 'value' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <View
                style={{
                  width: 16,
                  height: 0,
                  borderTopWidth: 1.5,
                  borderStyle: 'dashed',
                  borderColor: colors.textTertiary,
                }}
              />
              <Text variant="caption" tone="tertiary" style={{ flex: 1 }}>
                Net yatırılan para · her seçeneğe aynı günlerde aynı tutarlar yatırılmış sayılır
              </Text>
            </View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', paddingVertical: space.xs }}>
                <Text variant="overline" tone="tertiary" style={{ flex: 1 }} numberOfLines={1}>
                  {lname.toLocaleUpperCase('tr')}
                </Text>
                <Text variant="overline" tone="tertiary" align="right" style={{ width: 76 }}>
                  GETİRİ
                </Text>
                <Text variant="overline" tone="tertiary" align="right" style={{ width: 76 }}>
                  FARK
                </Text>
              </View>
              {returnRows.map((b, i) => {
                const r = endOf(b.key);
                const isMe = b.key === 'me';
                const diff = endOf('me') - r; // how far the portfolio is ahead of it
                return (
                  <View
                    key={b.key}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.sm,
                      paddingVertical: space.sm,
                      borderTopWidth: i === 0 ? 0 : 1,
                      borderTopColor: colors.border,
                    }}>
                    <View
                      style={{
                        width: 4,
                        height: 18,
                        borderRadius: 2,
                        backgroundColor: colorOf(b.key),
                      }}
                    />
                    <Text
                      variant={isMe ? 'bodyStrong' : 'subhead'}
                      tone={isMe ? 'accent' : 'primary'}
                      style={{ flex: 1 }}
                      numberOfLines={1}>
                      {b.name}
                    </Text>
                    <Text variant="numS" tone={tone(r)} align="right" style={{ width: 76 }}>
                      {pct(r)}
                    </Text>
                    <Text
                      variant="numS"
                      tone={isMe ? 'tertiary' : tone(diff)}
                      align="right"
                      style={{ width: 76 }}>
                      {isMe ? '—' : points(diff, ' p')}
                    </Text>
                  </View>
                );
              })}
              <Text variant="caption" tone="tertiary">
                Portföy: zaman ağırlıklı getiri (para giriş-çıkışlarından arındırılmış). Diğerleri:
                aynı günden fiyat değişimi, {ccy === 'USD' ? 'dolar' : 'TL'} bazında. Fark:
                portföyün önde (+) ya da geride (−) olduğu puan.
              </Text>
            </>
          )}
          <Text variant="caption" tone="tertiary">
            Değerleri görmek için grafiğe dokunup kaydır
          </Text>
        </View>
      </Card>

      <Card padding={0} style={{ paddingVertical: space.sm }}>
        <PressableScale
          highlight
          onPress={() => setLeagueOpen(!leagueOpen)}
          haptic="selection"
          accessibilityRole="button"
          accessibilityState={{ expanded: leagueOpen }}
          accessibilityLabel={`Lig tablosu, ${ranked.length} seçenek içinde ${myRank}. sıradasın`}
          style={{ gap: 2, paddingVertical: space.sm, paddingHorizontal: space.lg }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            {leagueOpen ? (
              <ChevronDown size={16} color={colors.textTertiary} strokeWidth={2.4} />
            ) : (
              <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2.4} />
            )}
            <Text variant="overline" tone="secondary" style={{ flex: 1 }}>
              LİG TABLOSU
            </Text>
            <Text variant="caption" tone="tertiary">
              {lname} · {whole ? 'bugünkü değer' : 'dönemde kazanç'}
            </Text>
          </View>
          {leagueOpen ? null : (
            <Text variant="caption" tone="tertiary" numberOfLines={1}>
              {ranked.length} seçenekte {myRank}. sıradasın
              {myRank === 1 ? '' : ` · ${MEDALS[0]} ${ranked[0].name}`}
            </Text>
          )}
        </PressableScale>
        {(leagueOpen ? ranked : []).map((b, i) => {
          const value = score(b.key);
          const isMe = b.key === 'me';
          return (
            <PressableScale
              key={b.key}
              onPress={() => setDetail(b)}
              haptic="selection"
              highlight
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
                  backgroundColor: colorOf(b.key),
                }}
              />
              <View style={{ flex: 1 }}>
                <Text variant={isMe ? 'bodyStrong' : 'callout'} tone={isMe ? 'accent' : 'primary'}>
                  {b.name}
                </Text>
                <Text variant="caption" tone="secondary">
                  {whole
                    ? `${pct(moneyReturn(b.key))} kazanç`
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
        period={period}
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
              text={`Enflasyona (TÜFE) göre reel getirin (son ay tahmini) ${pct(realReturn)}${realReturn < 0 ? ': paranın alım gücü biraz azaldı.' : '.'}`}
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

function monthLabel(yyyymm: string) {
  const [y, m] = yyyymm.split('-').map(Number);
  return `${MONTHS_TR[m - 1]} ${y}`;
}

function Performance({ onInfo }: { onInfo: (k: MetricKey, v: string) => void }) {
  const analysis = useAnalysis();
  const m = analysis.metrics;
  if (!m) {
    return (
      <EmptyState
        icon={BarChart3}
        title="Biraz daha geçmiş gerekiyor"
        message="Risk ve getiri ölçüleri en az iki günlük değer geçmişiyle hesaplanır."
      />
    );
  }
  const vol = m.volatility === null ? '—' : formatPercent(m.volatility, { decimals: 1 });

  return (
    <View style={{ gap: space.lg }}>
      <Card>
        <SectionHeader title="RİSK VE GETİRİ" style={{ marginBottom: space.md }} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          <MetricTile
            label="Volatilite (yıllık)"
            value={vol}
            sub={m.volatility === null ? `en az ${MIN_RISK_DAYS} gün gerekir` : 'yıllık oynaklık'}
            onPress={() => onInfo('volatility', vol)}
          />
          <MetricTile
            label="Maks. düşüş"
            value={formatPercent(-m.maxDrawdown, { decimals: 1 })}
            tone="down"
            sub="zirveden en büyük kayıp"
            onPress={() => onInfo('maxDrawdown', formatPercent(-m.maxDrawdown, { decimals: 1 }))}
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
        <RiskMeter
          level={m.riskLevel}
          onPress={() => onInfo('risk', m.riskLevel === null ? '—' : `${m.riskLevel} / 7`)}
        />
      </Card>

      <DrawdownCard />
      <AssetResultsCard />
      <MonthlyHeatmap months={m.months} />
    </View>
  );
}

/** Risk seviyesi 1–7 (the European fund scale, from the yearly volatility). Tap → explanation. */
function RiskMeter({ level, onPress }: { level: number | null; onPress: () => void }) {
  const { colors } = useTheme();
  const steps = [1, 2, 3, 4, 5, 6, 7];
  const color = (i: number) =>
    i <= 2 ? colors.up : i <= 4 ? colors.accent2 : i <= 5 ? colors.warning : colors.down;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      highlight
      accessibilityRole="button"
      accessibilityLabel={
        level === null
          ? 'Risk seviyesi için en az bir aylık geçmiş gerekir'
          : `Risk seviyesi 7 üzerinden ${level}. Açıklamayı göster`
      }
      style={{ marginTop: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" tone="secondary">
          Risk seviyesi
        </Text>
        <Text variant="numS">{level === null ? '—' : `${level} / 7`}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {steps.map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              backgroundColor: level !== null && i <= level ? color(i) : colors.surfaceAlt,
            }}
          />
        ))}
      </View>
    </PressableScale>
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
