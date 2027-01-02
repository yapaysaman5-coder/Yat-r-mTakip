import { Info } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { PressableScale, Sheet, Text } from '@/ui';

import { METRIC_INFO, type MetricKey } from './metricInfo';

/** Compact metric: label with ⓘ, big value, one muted line under it. Tap → explanation. */
export function MetricTile({
  label,
  value,
  sub,
  tone,
  onPress,
  basis = '47%',
}: {
  label: string;
  value: string;
  sub?: ReactNode;
  tone?: 'up' | 'down' | 'primary';
  onPress?: () => void;
  /** Share of the row: two tiles a row by default, three with '30%'. */
  basis?: '47%' | '30%';
}) {
  const { colors } = useTheme();
  // Three tiles a row leave about 75 px each: less padding and smaller figures.
  const compact = basis === '30%';
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.97}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value}`}
      accessibilityHint="Açıklamayı göster"
      style={{
        flexBasis: basis,
        flexGrow: 1,
        paddingVertical: space.md,
        paddingHorizontal: compact ? space.sm : space.md,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        gap: 4,
      }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {/* Three a row, a two-word name takes two lines rather than being cut. */}
        <Text
          variant="caption"
          tone="secondary"
          numberOfLines={compact && label.includes(' ') ? 2 : 1}
          style={{ flexShrink: 1 }}>
          {label}
        </Text>
        <Info size={12} color={colors.textTertiary} strokeWidth={2.2} />
      </View>
      {/* A figure never breaks in two: a very long one shrinks instead. */}
      <Text
        variant="numL"
        tone={tone ?? 'primary'}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        style={compact ? { fontSize: 17, lineHeight: 24 } : undefined}>
        {value}
      </Text>
      {typeof sub === 'string' ? (
        <Text
          variant="caption"
          tone="tertiary"
          numberOfLines={compact && sub.includes(' ') ? 2 : 1}
          adjustsFontSizeToFit={compact}
          minimumFontScale={0.75}>
          {sub}
        </Text>
      ) : (
        sub
      )}
    </PressableScale>
  );
}

/** Bottom sheet explaining a metric in plain Turkish, with the current value and formula. */
export function MetricInfoSheet({
  metric,
  value,
  context,
  onClose,
}: {
  metric: MetricKey | null;
  value?: string;
  context?: string;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const info = metric ? METRIC_INFO[metric] : null;
  return (
    <Sheet visible={!!metric} onClose={onClose} title={info?.title} subtitle={info?.short}>
      {info ? (
        <View style={{ gap: space.lg }}>
          {value ? (
            <Text variant="title1" tone="accent">
              {value}
            </Text>
          ) : null}
          <Text variant="body" tone="secondary">
            {info.body}
          </Text>
          <View
            style={{
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceAlt,
              gap: space.xs,
            }}>
            <Text variant="overline" tone="tertiary">
              NASIL HESAPLANIR
            </Text>
            <Text variant="footnote">{info.formula}</Text>
          </View>
          {context ? (
            <Text variant="caption" tone="tertiary">
              {context}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}
