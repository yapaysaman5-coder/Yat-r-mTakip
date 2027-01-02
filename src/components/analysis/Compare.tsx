import { CalendarDays, ChevronDown, ChevronUp, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { MARKET_FILTERS } from '@/components/watch/WatchParts';
import { DayPickerSheet } from '@/components/form/DayPicker';
import { BENCHMARKS, benchmarkAssetId } from '@/data/benchmarks';
import { instrumentFor } from '@/data/market/instruments';
import { searchInstruments } from '@/data/market/search';
import {
  ANALYSIS_PERIODS,
  PERIOD_NAME,
  type AnalysisPeriod,
  type PeriodChoice,
} from '@/data/view/analysisView';
import { useMarketStore } from '@/state/market';
import { seriesColor } from '@/theme/chartColors';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Chip, IconButton, PressableScale, Sheet, Text, TextField, toast } from '@/ui';
import { formatDate, sinceDate } from '@/utils/format';

/** Short names of the period templates, for the chips. */
const SHORT: Record<AnalysisPeriod, string> = {
  '1G': 'Gün',
  '1H': 'Hafta',
  '1A': 'Ay',
  '3A': '3 Ay',
  '6A': '6 Ay',
  YB: 'Yılbaşı',
  '1Y': 'Yıl',
  Tümü: 'Tümü',
};

export function periodLabel(c: PeriodChoice): string {
  return c.kind === 'preset' ? PERIOD_NAME[c.period] : sinceDate(`${c.day}T12:00:00Z`);
}

/**
 * Dönem: the chosen period on one row; opened, the templates (gün, hafta, ay, … tümü) and a
 * calendar for any day from the first record on.
 */
export function PeriodPicker({
  value,
  onChange,
  min,
  max,
}: {
  value: PeriodChoice;
  onChange: (c: PeriodChoice) => void;
  /** First and last day that can be chosen (YYYY-MM-DD). */
  min: string;
  max: string;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  const pick = (c: PeriodChoice) => {
    onChange(c);
    setOpen(false);
  };
  return (
    <View style={{ gap: space.sm }}>
      <PressableScale
        highlight
        onPress={() => setOpen(!open)}
        haptic="selection"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Dönem: ${periodLabel(value)}. Değiştir`}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingVertical: space.sm,
          paddingHorizontal: space.md,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceAlt,
        }}>
        <CalendarDays size={16} color={colors.textSecondary} strokeWidth={2.2} />
        <Text variant="overline" tone="tertiary">
          DÖNEM
        </Text>
        <Text variant="subhead" style={{ flex: 1, fontWeight: '600' }} numberOfLines={1}>
          {periodLabel(value)}
        </Text>
        <Chevron size={18} color={colors.textTertiary} strokeWidth={2.4} />
      </PressableScale>
      {open ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 }}>
          {ANALYSIS_PERIODS.map((p) => (
            <Chip
              key={p}
              size="sm"
              label={SHORT[p]}
              selected={value.kind === 'preset' && value.period === p}
              onPress={() => pick({ kind: 'preset', period: p })}
              accessibilityLabel={PERIOD_NAME[p]}
            />
          ))}
          <Chip
            size="sm"
            icon={CalendarDays}
            label={value.kind === 'since' ? formatDate(`${value.day}T12:00:00Z`) : 'Tarih seç'}
            selected={value.kind === 'since'}
            onPress={() => setCalendar(true)}
            accessibilityLabel="Başlangıç tarihi seç"
          />
        </View>
      ) : null}
      <DayPickerSheet
        visible={calendar}
        title="Hangi tarihten beri?"
        value={value.kind === 'since' ? value.day : null}
        min={min}
        max={max}
        onClose={() => setCalendar(false)}
        onPick={(day) => pick({ kind: 'since', day })}
      />
    </View>
  );
}

/** The period as a row of chips (templates and a calendar), for above a chart. */
export function PeriodChips({
  value,
  onChange,
  min,
  max,
  periods = ANALYSIS_PERIODS.filter((p) => p !== '1G'),
}: {
  value: PeriodChoice;
  onChange: (c: PeriodChoice) => void;
  min: string;
  max: string;
  periods?: AnalysisPeriod[];
}) {
  const [calendar, setCalendar] = useState(false);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 2, alignItems: 'center' }}>
      {periods.map((p) => (
        <Chip
          key={p}
          size="sm"
          label={p}
          selected={value.kind === 'preset' && value.period === p}
          onPress={() => onChange({ kind: 'preset', period: p })}
          accessibilityLabel={PERIOD_NAME[p]}
        />
      ))}
      <Chip
        size="sm"
        icon={CalendarDays}
        label={value.kind === 'since' ? formatDate(`${value.day}T12:00:00Z`) : undefined}
        selected={value.kind === 'since'}
        onPress={() => setCalendar(true)}
        accessibilityLabel="Başlangıç tarihi seç"
      />
      <DayPickerSheet
        visible={calendar}
        title="Hangi tarihten beri?"
        value={value.kind === 'since' ? value.day : null}
        min={min}
        max={max}
        onClose={() => setCalendar(false)}
        onPick={(day) => onChange({ kind: 'since', day })}
      />
    </ScrollView>
  );
}

/**
 * Karşılaştırmaya ekle: any priced instrument (a stock, a coin, a fund, a currency) becomes a
 * line beside the fixed benchmarks, in the league, the chart and Performans.
 */
export function CompareSearchSheet({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors, dark } = useTheme();
  const [query, setQuery] = useState('');
  const [market, setMarket] = useState<(typeof MARKET_FILTERS)[number]['key']>(undefined);
  const ids = useMarketStore((s) => s.compareIds);
  const add = useMarketStore((s) => s.addCompare);
  const remove = useMarketStore((s) => s.removeCompare);
  const fixed = new Set(BENCHMARKS.map((b) => benchmarkAssetId('user', b.key)).filter(Boolean));
  const results = searchInstruments(query, { market, limit: 12 });
  const box = {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    paddingHorizontal: space.md,
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Karşılaştırmaya ekle"
      subtitle="Hisse, coin, fon, döviz: aynı parayla ne olurdu?"
      scroll>
      <View style={{ gap: space.md }}>
        {ids.length ? (
          <View style={{ gap: space.xs }}>
            <Text variant="overline" tone="tertiary">
              EKLEDİKLERİN
            </Text>
            <View style={box}>
              {ids.map((id, i) => {
                const inst = instrumentFor(id);
                return (
                  <View
                    key={id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.sm,
                      paddingVertical: space.xs,
                      borderTopWidth: i === 0 ? 0 : 1,
                      borderTopColor: colors.border,
                    }}>
                    <View
                      style={{
                        width: 10,
                        height: 10,
                        borderRadius: 5,
                        backgroundColor: seriesColor(id, dark, colors.accent),
                      }}
                    />
                    <Text variant="callout" style={{ flex: 1 }} numberOfLines={1}>
                      {inst ? `${inst.symbol} · ${inst.name}` : id}
                    </Text>
                    <IconButton
                      icon={X}
                      size={32}
                      variant="plain"
                      accessibilityLabel={`${inst?.symbol ?? id} karşılaştırmadan çıkar`}
                      onPress={() => void remove(id)}
                    />
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
        <TextField
          label="Sembol veya ad"
          value={query}
          onChangeText={setQuery}
          placeholder="ör. THYAO, Apple, SOL, Euro"
        />
        <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
          {MARKET_FILTERS.map((f) => (
            <Chip
              key={f.label}
              label={f.label}
              size="sm"
              selected={market === f.key}
              onPress={() => setMarket(f.key)}
            />
          ))}
        </View>
        <View style={box}>
          {results.map((r, i) => {
            const isFixed = fixed.has(r.id);
            const added = ids.includes(r.id);
            const off = isFixed || added;
            return (
              <PressableScale
                highlight
                key={r.id}
                onPress={async () => {
                  if (off) return;
                  await add(r.id);
                  toast.show({ message: `${r.symbol} karşılaştırmaya eklendi`, tone: 'success' });
                }}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={`${r.symbol} karşılaştırmaya ekle`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                  paddingVertical: space.sm + 2,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: colors.border,
                }}>
                <View style={{ flex: 1 }}>
                  <Text variant="callout" numberOfLines={1}>
                    {r.symbol} · {r.name}
                  </Text>
                  {r.detail || r.unverified ? (
                    <Text variant="caption" tone="tertiary" numberOfLines={1}>
                      {r.unverified ? 'Katalogda yok · fiyat kaynağı doğrular' : r.detail}
                    </Text>
                  ) : null}
                </View>
                <Text variant="caption" tone={off ? 'tertiary' : 'accent'}>
                  {isFixed ? 'Zaten var' : added ? 'Eklendi' : 'Ekle'}
                </Text>
              </PressableScale>
            );
          })}
          {!query.trim() ? (
            <Text variant="footnote" tone="tertiary" style={{ paddingVertical: space.md }}>
              Altın, BIST 100, S&P 500, Russell 2000, Bitcoin, Dolar ve diğer 12 ölçüt zaten
              listede. Başka bir enstrüman ara.
            </Text>
          ) : results.length === 0 ? (
            <Text variant="footnote" tone="tertiary" style={{ paddingVertical: space.md }}>
              Sonuç yok.
            </Text>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}
