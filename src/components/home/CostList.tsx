import { View } from 'react-native';

import type { Holding } from '@/data/view/portfolioView';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { AssetAvatar, ChangeBadge, Money, PressableScale, Text, useAmountCurrency } from '@/ui';
import { formatMoney, formatPercent, formatPrice, MASK } from '@/utils/format';

/**
 * Portföy › Varlıklar in "Maliyet": what each position cost, its share of the total cost, the
 * average and break-even prices, and its cost and value side by side (docs/01 §6.1).
 */
export function CostList({
  holdings,
  onDetail,
}: {
  holdings: readonly Holding[];
  onDetail: (h: Holding) => void;
}) {
  const { colors } = useTheme();
  const sorted = [...holdings].sort((a, b) => b.costTRY - a.costTRY);
  const totalCost = sorted.reduce((s, h) => s + h.costTRY, 0);
  const totalValue = sorted.reduce((s, h) => s + h.valueTRY, 0);
  // The bars share one scale: the largest cost or value in the list.
  const barMax = Math.max(1, ...sorted.map((h) => Math.max(h.costTRY, h.valueTRY)));
  return (
    <View>
      <View
        style={{
          marginTop: space.sm,
          marginBottom: space.xs,
          padding: space.md,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceAlt,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
        }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="caption" tone="secondary">
            Toplam maliyet
          </Text>
          <Money value={totalCost} variant="numM" decimals={0} />
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text variant="caption" tone="secondary">
            Değer farkı
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Money
              value={totalValue - totalCost}
              variant="numM"
              decimals={0}
              colorize
              sign="always"
            />
            {totalCost > 0 ? <ChangeBadge value={totalValue / totalCost - 1} /> : null}
          </View>
        </View>
      </View>
      {sorted.map((h, i) => (
        <View key={h.assetId}>
          {i > 0 ? (
            <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 56 }} />
          ) : null}
          <CostRow holding={h} totalCost={totalCost} barMax={barMax} onPress={() => onDetail(h)} />
        </View>
      ))}
      <View style={{ flexDirection: 'row', gap: space.lg, paddingVertical: space.sm }}>
        <Legend color={colors.textTertiary} label="maliyet" />
        <Legend color={colors.up} label="değer (kârda)" />
        <Legend color={colors.down} label="değer (zararda)" />
      </View>
    </View>
  );
}

function CostRow({
  holding,
  totalCost,
  barMax,
  onPress,
}: {
  holding: Holding;
  totalCost: number;
  barMax: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const currency = useAmountCurrency();
  const privacy = useSettings((s) => s.privacyMode);
  const money = (v: number, sign?: 'always') =>
    privacy ? MASK : formatMoney(v, { decimals: 0, currency, sign });
  const value = holding.valueTRY;
  const cost = holding.costTRY;
  const pnl = cost > 0 ? value / cost - 1 : 0;
  // The price at which today's value equals the cost, at today's exchange rate.
  const fxNow =
    holding.price * holding.quantity > 0 ? value / (holding.price * holding.quantity) : 1;
  const breakEven = holding.quantity > 0 ? cost / (holding.quantity * fxNow) : 0;
  const up = value >= cost;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${holding.symbol}, maliyet ${money(cost)}, ayrıntı`}
      style={{ paddingVertical: space.md, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <AssetAvatar symbol={holding.symbol} market={holding.market} size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{holding.symbol}</Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            Ort. {formatPrice(holding.avgCost, holding.currency)} · başa baş{' '}
            {formatPrice(breakEven, holding.currency)}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Money value={cost} variant="numM" />
          <Text variant="caption" tone="secondary">
            {totalCost > 0 ? `maliyetin ${formatPercent(cost / totalCost, { decimals: 1 })}` : ''}
          </Text>
        </View>
      </View>
      <View style={{ gap: 3, marginLeft: 40 + space.md }}>
        <Bar width={cost / barMax} color={colors.textTertiary} track={colors.surfaceAlt} />
        <Bar
          width={value / barMax}
          color={up ? colors.up : colors.down}
          track={colors.surfaceAlt}
        />
        <Text variant="caption" tone={up ? 'up' : 'down'}>
          {money(value - cost, 'always')} ({formatPercent(pnl, { decimals: 1, sign: 'always' })}) ·
          değer {money(value)}
        </Text>
      </View>
    </PressableScale>
  );
}

function Bar({ width, color, track }: { width: number; color: string; track: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: track, overflow: 'hidden' }}>
      <View
        style={{
          width: `${Math.max(1, Math.min(100, width * 100))}%`,
          height: 6,
          borderRadius: 3,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 4, borderRadius: 2, backgroundColor: color }} />
      <Text variant="caption" tone="tertiary">
        {label}
      </Text>
    </View>
  );
}
