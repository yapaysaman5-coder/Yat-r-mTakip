import { Pencil, ShoppingCart, Trash2, TrendingDown } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import type { Holding } from '@/data/view/portfolioView';
import { SwipeableRow } from '@/components/SwipeableRow';
import { haptics } from '@/lib/haptics';
import { useSettings } from '@/state/settings';
import { inkOn } from '@/theme/contrast';
import { useColors } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { AssetAvatar, ChangeBadge, Money, PressableScale, Sparkline, Text } from '@/ui';
import { ROW_BLEED, ROW_INSET, ROW_RADIUS } from '@/ui/press';
import { formatNumber, formatPercent, formatPrice, spoken } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

export interface HoldingActions {
  onDetail: () => void;
  onBuy: () => void;
  onSell: () => void;
  onDelete: () => void;
  onMenu: () => void;
}

/**
 * One holding in the portfolio list (docs/01-PROJE-DOKUMANI.md §6.2).
 * - Tap: detail. Long press: the action menu.
 * - Swipe right: Düzenle (detail) and Al. Swipe left: Sat and Sil.
 * - Tapping the change badge cycles daily % → daily ₺ → total %.
 * - The row flashes green or red when its price moves.
 */
export function HoldingRow({ holding, actions }: { holding: Holding; actions: HoldingActions }) {
  const { formatMoney, formatQuantity } = useAmounts();
  const colors = useColors();
  const changeDisplay = useSettings((s) => s.changeDisplay);
  const cycle = useSettings((s) => s.cycleChangeDisplay);

  const value = holding.valueTRY;
  const dailyAmount = holding.dailyChangeTRY;
  const dailyRatio = holding.prevClose > 0 ? holding.price / holding.prevClose - 1 : 0;
  const totalRatio = holding.costTRY > 0 ? value / holding.costTRY - 1 : 0;
  const trendColor =
    holding.spark[holding.spark.length - 1] >= holding.spark[0] ? colors.up : colors.down;

  // Price tick: a short flash in the direction of the move.
  const flash = useSharedValue(0);
  const flashColor = useSharedValue(colors.up);
  const lastPrice = useRef(holding.price);
  useEffect(() => {
    if (holding.price !== lastPrice.current) {
      flashColor.set(holding.price > lastPrice.current ? colors.upSoft : colors.downSoft);
      flash.set(withSequence(withTiming(1, { duration: 120 }), withTiming(0, { duration: 900 })));
      lastPrice.current = holding.price;
    }
  }, [holding.price, flash, flashColor, colors.upSoft, colors.downSoft]);
  const flashStyle = useAnimatedStyle(() => ({
    opacity: flash.get(),
    backgroundColor: flashColor.get(),
  }));

  const unit = holding.market === 'crypto' ? '' : holding.market === 'fund' ? ' pay' : ' adet';
  // Döviz reads as money: "$2.500 · ₺42,50".
  const amount =
    holding.market === 'fx'
      ? formatMoney(holding.quantity, {
          currency: holding.exposure,
          decimals: Number.isInteger(holding.quantity) ? 0 : 2,
        })
      : `${formatQuantity(holding.quantity, 6)}${unit.replace(' ', '\u00a0')}`;
  // A deposit reads as its principal; a bill or bond as nominal at its price per 100.
  const fixed = holding.market === 'fixed';
  const subtitle = !fixed
    ? // Two lines: side by side they are cut on a narrow phone.
      `${amount}\n${formatPrice(holding.price, holding.currency)}`
    : holding.symbol === 'MEVDUAT'
      ? `${formatMoney(holding.quantity, { decimals: 0 })} anapara`
      : `${formatQuantity(holding.quantity, 2)} nominal · ${formatNumber(holding.price * 100, { minDecimals: 2, maxDecimals: 2 })}`;
  const title = fixed ? holding.name : holding.symbol;
  return (
    <SwipeableRow
      background={colors.surface}
      left={[
        {
          icon: Pencil,
          label: 'Düzenle',
          color: colors.accent,
          bg: colors.accentSoft,
          onPress: actions.onDetail,
        },
        {
          icon: ShoppingCart,
          label: 'Al',
          color: colors.up,
          bg: colors.upSoft,
          onPress: actions.onBuy,
        },
      ]}
      right={[
        {
          icon: TrendingDown,
          label: 'Sat',
          color: colors.down,
          bg: colors.downSoft,
          onPress: actions.onSell,
        },
        {
          icon: Trash2,
          label: 'Sil',
          color: inkOn(colors.down),
          bg: colors.down,
          onPress: actions.onDelete,
        },
      ]}>
      <PressableScale
        onPress={actions.onDetail}
        onLongPress={() => {
          haptics.medium();
          actions.onMenu();
        }}
        delayLongPress={350}
        haptic="selection"
        highlight
        accessibilityRole="button"
        accessibilityLabel={[
          holding.symbol,
          holding.name,
          spoken(formatMoney(value)),
          `bugün ${formatPercent(dailyRatio, { sign: 'always' })}`,
          `toplam ${formatPercent(totalRatio, { sign: 'always' })}`,
          holding.stale ? 'fiyat bulunamadı' : '',
        ]
          .filter(Boolean)
          .join(', ')}
        accessibilityHint="Ayrıntı için dokun, işlemler için basılı tut veya yana kaydır"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingVertical: space.md,
        }}>
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: 'absolute',
              left: -ROW_BLEED,
              right: -ROW_BLEED,
              top: ROW_INSET,
              bottom: ROW_INSET,
              borderRadius: ROW_RADIUS,
            },
            flashStyle,
          ]}
        />
        <AssetAvatar symbol={holding.symbol} market={holding.market} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {title}
          </Text>
          {holding.stale ? (
            <Text variant="caption" color={colors.warning} numberOfLines={1}>
              {formatQuantity(holding.quantity, 6)}
              {unit} · fiyat yok
            </Text>
          ) : (
            <Text variant="caption" tone="secondary" numberOfLines={2}>
              {subtitle}
            </Text>
          )}
        </View>
        <Sparkline values={holding.spark} color={trendColor} width={40} height={26} />
        <View style={{ alignItems: 'flex-end', gap: 4, minWidth: 96 }}>
          <Money value={value} variant="numM" />
          {changeDisplay === 'dailyAmount' ? (
            <ChangeBadge
              value={dailyAmount}
              kind="money"
              onPress={cycle}
              style={{ alignSelf: 'flex-end' }}
            />
          ) : (
            <ChangeBadge
              value={changeDisplay === 'dailyPercent' ? dailyRatio : totalRatio}
              onPress={cycle}
              style={{ alignSelf: 'flex-end' }}
            />
          )}
        </View>
      </PressableScale>
    </SwipeableRow>
  );
}
