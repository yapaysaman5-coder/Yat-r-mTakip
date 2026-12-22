import { ChevronDown, ChevronUp, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import {
  ALL_TIME,
  periodBounds,
  returnPath,
  type AnalysisView,
  type PeriodChoice,
} from '@/data/view/analysisView';
import { useSettings } from '@/state/settings';
import { seriesColor } from '@/theme/chartColors';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Card, Chip, PressableScale, SectionHeader, Text, toast } from '@/ui';
import { ComparisonChart } from '@/ui/charts/ComparisonChart';
import { formatPercent } from '@/utils/format';

import { CompareSearchSheet, periodLabel, PeriodChips } from './Compare';

/** Lines beside the portfolio on the chart at once (more cannot be told apart). */
const MAX_LINES = 6;

/**
 * Performans › Karşılaştırma: the portfolio's time-weighted return against any of the
 * benchmarks (and the instruments the person added) over a period they choose, as lines from
 * the same start, then each one's return and its distance from the portfolio.
 */
export function PerformanceCompare({ analysis }: { analysis: AnalysisView }) {
  const { colors, dark } = useTheme();
  const chosen = useSettings((s) => s.perfCompare);
  const setChosen = useSettings((s) => s.setPerfCompare);
  const panelOpen = useSettings((s) => s.perfPanelOpen);
  const setPanelOpen = useSettings((s) => s.setPerfPanelOpen);
  const [period, setPeriod] = useState<PeriodChoice>(ALL_TIME);
  const [adding, setAdding] = useState(false);

  const all = analysis.series;
  const others = all.filter((s) => s.key !== 'me');
  const n = analysis.dates.length;
  if (n < 2) return null;
  const { start, inception } = periodBounds(analysis, period);
  const dates = analysis.dates.slice(start);
  const shown = all.filter((s) => s.key === 'me' || chosen.includes(s.key));
  const colorOf = (key: string) => seriesColor(key, dark, colors.accent);
  const paths = new Map(shown.map((s) => [s.key, returnPath(s, start, inception)]));
  const endOf = (key: string) => paths.get(key)?.at(-1) ?? 0;
  const mine = endOf('me');
  const rows = [...shown].sort((a, b) => endOf(b.key) - endOf(a.key));

  const toggle = (key: string) => {
    if (chosen.includes(key)) setChosen(chosen.filter((k) => k !== key));
    else if (chosen.filter((k) => others.some((o) => o.key === k)).length >= MAX_LINES)
      toast.show({ message: `Aynı anda en fazla ${MAX_LINES} karşılaştırma` });
    else setChosen([...chosen, key]);
  };
  const Chevron = panelOpen ? ChevronUp : ChevronDown;
  const picked = others.filter((o) => chosen.includes(o.key));

  return (
    <Card padding={0} style={{ paddingVertical: space.lg }}>
      <View style={{ paddingHorizontal: space.lg, gap: space.md }}>
        <SectionHeader title="PERFORMANS KARŞILAŞTIRMASI" />

        {/* What to compare with: every benchmark and the added instruments. */}
        <View style={{ borderRadius: radius.md, backgroundColor: colors.surfaceAlt }}>
          <PressableScale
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
              KARŞILAŞTIR
            </Text>
            <View style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              {picked.slice(0, 6).map((p) => (
                <View
                  key={p.key}
                  style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: colorOf(p.key) }}
                />
              ))}
              <Text variant="footnote" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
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
          max={analysis.dates[n - 1]}
        />
      </View>

      <View style={{ paddingLeft: space.lg, paddingRight: space.sm, marginTop: space.lg }}>
        <ComparisonChart
          dates={dates}
          series={shown.map((s) => ({
            key: s.key,
            name: s.name,
            color: colorOf(s.key),
            emphasis: s.key === 'me',
            values: paths.get(s.key) ?? [],
          }))}
          zeroLine
          formatAxis={(v) => formatPercent(v, { decimals: 0 })}
          formatValue={(v) => formatPercent(v, { decimals: 1, sign: 'always' })}
          height={230}
        />
      </View>

      <View style={{ paddingHorizontal: space.lg, marginTop: space.md, gap: space.xs }}>
        <View style={{ flexDirection: 'row', paddingBottom: space.xs }}>
          <Text variant="overline" tone="tertiary" style={{ flex: 1 }} numberOfLines={1}>
            {periodLabel(period).toLocaleUpperCase('tr')}
          </Text>
          <Text variant="overline" tone="tertiary" align="right" style={{ width: 76 }}>
            GETİRİ
          </Text>
          <Text variant="overline" tone="tertiary" align="right" style={{ width: 76 }}>
            FARK
          </Text>
        </View>
        {rows.map((s, i) => {
          const r = endOf(s.key);
          const isMe = s.key === 'me';
          const diff = mine - r; // how far the portfolio is ahead of it
          return (
            <View
              key={s.key}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                paddingVertical: space.sm,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: colors.border,
              }}>
              <View
                style={{ width: 4, height: 18, borderRadius: 2, backgroundColor: colorOf(s.key) }}
              />
              <Text
                variant={isMe ? 'bodyStrong' : 'subhead'}
                tone={isMe ? 'accent' : 'primary'}
                style={{ flex: 1 }}
                numberOfLines={1}>
                {s.name}
              </Text>
              <Text
                variant="numS"
                tone={Math.abs(r) < 0.00005 ? 'secondary' : r > 0 ? 'up' : 'down'}
                align="right"
                style={{ width: 76 }}>
                {formatPercent(r, { decimals: 1, sign: 'always' })}
              </Text>
              <Text
                variant="numS"
                tone={
                  isMe
                    ? 'tertiary'
                    : Math.abs(diff) < 0.00005
                      ? 'secondary'
                      : diff > 0
                        ? 'up'
                        : 'down'
                }
                align="right"
                style={{ width: 76 }}>
                {isMe
                  ? '—'
                  : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${(Math.abs(diff) * 100).toFixed(1).replace('.', ',')} p`}
              </Text>
            </View>
          );
        })}
        <Text variant="caption" tone="tertiary" style={{ marginTop: space.xs }}>
          Portföy: zaman ağırlıklı getiri (para giriş-çıkışlarından arındırılmış). Ölçütler: aynı
          günden fiyat değişimi, TL bazında. Fark: portföyün önde (+) ya da geride (−) olduğu puan.
        </Text>
      </View>
      <CompareSearchSheet visible={adding} onClose={() => setAdding(false)} />
    </Card>
  );
}
