import { ChevronDown } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { budgetRows, type BudgetRowKey } from '@/data/view/budgetView';
import type { Summary } from '@/data/view/portfolioView';
import { tr } from '@/i18n/tr';
import { useColors } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { Card, ChangeBadge, Money, PressableScale, Text } from '@/ui';

const ROW_LABEL: Record<BudgetRowKey, string> = {
  unrealized: tr.home.unrealized,
  realized: tr.home.realized,
  dividends: tr.home.dividends,
  accountFees: tr.home.accountFees,
  cashFxEffect: tr.home.cashFxEffect,
};

/**
 * Ana ekran, under the chart: one slim line with the net P/L. Opened, the money put in, taken
 * out and waiting as cash, and where the net P/L comes from.
 */
export function BudgetCard({ summary }: { summary: Summary }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const money = [
    { label: tr.home.deposited, value: summary.deposited },
    { label: tr.home.withdrawn, value: summary.withdrawn },
    { label: tr.home.cash, value: summary.cash },
  ];
  const rows = budgetRows(summary);
  return (
    <Card padding={0} style={{ paddingHorizontal: space.lg }}>
      <PressableScale
        onPress={() => setOpen((o) => !o)}
        haptic="selection"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${tr.home.budget}, ${open ? 'ayrıntıları gizle' : 'ayrıntıları göster'}`}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingVertical: space.md,
        }}>
        <View style={{ flexShrink: 1 }}>
          <Text variant="overline" tone="secondary" numberOfLines={1}>
            {tr.home.budget}
          </Text>
          <Text variant="caption" tone="tertiary">
            {tr.home.netPnl}
          </Text>
        </View>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Money value={summary.netPnl} variant="numM" colorize sign="always" />
          {summary.netPnlRatio !== null ? (
            <ChangeBadge
              value={summary.netPnlRatio}
              variant="plain"
              style={{ alignSelf: 'flex-end' }}
            />
          ) : null}
        </View>
        <ChevronDown
          size={18}
          color={colors.textSecondary}
          strokeWidth={2.4}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </PressableScale>
      {open ? (
        <Animated.View
          entering={FadeIn.duration(200)}
          style={{
            borderTopWidth: 1,
            borderTopColor: colors.border,
            paddingVertical: space.md,
            gap: space.md,
          }}>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            {money.map((m) => (
              <View key={m.label} style={{ flex: 1, gap: 2 }}>
                <Text variant="caption" tone="tertiary" numberOfLines={1}>
                  {m.label}
                </Text>
                <Money
                  value={m.value}
                  variant="numS"
                  decimals={0}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                />
              </View>
            ))}
          </View>
          {rows.length > 0 ? (
            <View style={{ gap: space.xs }}>
              {rows.map((r) => (
                <View
                  key={r.key}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: space.sm,
                  }}>
                  <Text variant="footnote" tone="secondary" style={{ flexShrink: 1 }}>
                    {ROW_LABEL[r.key]}
                  </Text>
                  <Money value={r.value} variant="numS" colorize sign="always" />
                </View>
              ))}
            </View>
          ) : null}
        </Animated.View>
      ) : null}
    </Card>
  );
}
