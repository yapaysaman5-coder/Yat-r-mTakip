import { Pencil, Trash2 } from 'lucide-react-native';
import { View } from 'react-native';

import { SwipeableRow } from '@/components/SwipeableRow';
import { txnVisual } from '@/components/txnVisual';
import type { HistoryItem } from '@/data/view/portfolioView';
import { inkOn } from '@/theme/contrast';
import { tr } from '@/i18n/tr';
import { useColors } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { ChangeBadge, IconWell, Money, PressableScale, Text } from '@/ui';
import { formatPrice, formatRelativeDay, spoken } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

/**
 * One record in the history lists. Manual records can be swiped: right → Düzenle,
 * left → Sil (with undo). Automatic records follow the record they belong to, so they
 * only open their details.
 */
export function TxnRow({
  txn,
  onPress,
  onEdit,
  onDelete,
  trailing,
  background,
}: {
  txn: HistoryItem;
  onPress: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  /** Replaces the amount on the right (e.g. the realized P/L). */
  trailing?: React.ReactNode;
  /** Row colour (the card's; swiping uncovers the actions behind it). */
  background?: string;
}) {
  const { formatMoney, formatQuantity } = useAmounts();
  const colors = useColors();
  const v = txnVisual(txn.type, colors);
  const label = txn.isAuto
    ? `${tr.txn[txn.type]} (${txn.newMoney ? 'alışla' : tr.txn.auto})`
    : tr.txn[txn.type];
  const title = txn.symbol ? `${label} · ${txn.symbol}` : label;
  const detail =
    txn.quantity !== undefined && txn.price !== undefined
      ? `${formatQuantity(txn.quantity)} × ${formatPrice(txn.price, txn.currency)} · `
      : '';
  const swipeable = !!txn.source && (onEdit || onDelete);

  const row = (
    <PressableScale
      haptic="selection"
      highlight
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${spoken(formatMoney(txn.amountTRY))}, ${formatRelativeDay(txn.ts, new Date())}`}
      accessibilityHint={swipeable ? 'Düzenlemek için sağa, silmek için sola kaydır' : undefined}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        paddingVertical: space.md,
        // A swipeable row gets its colour from the wrapper, under its rounded backdrop.
        backgroundColor: swipeable ? undefined : (background ?? colors.surface),
      }}>
      <IconWell background={v.bg} size={40}>
        <v.icon size={19} color={v.color} strokeWidth={2.4} />
      </IconWell>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="callout" numberOfLines={1}>
          {title}
        </Text>
        <Text variant="caption" tone="secondary" numberOfLines={2}>
          {detail}
          {formatRelativeDay(txn.ts, new Date())}
        </Text>
      </View>
      {trailing ?? (
        <View style={{ alignItems: 'flex-end', gap: 3 }}>
          <Money value={txn.amountTRY} variant="numM" sign="always" colorize={txn.amountTRY > 0} />
          {txn.realizedRatio !== undefined ? <ChangeBadge value={txn.realizedRatio} /> : null}
        </View>
      )}
    </PressableScale>
  );

  if (!swipeable) return row;
  return (
    <SwipeableRow
      background={background ?? colors.surface}
      left={
        onEdit
          ? [
              {
                icon: Pencil,
                label: 'Düzenle',
                color: colors.accent,
                bg: colors.accentSoft,
                onPress: onEdit,
              },
            ]
          : undefined
      }
      right={
        onDelete
          ? [
              {
                icon: Trash2,
                label: 'Sil',
                color: inkOn(colors.down),
                bg: colors.down,
                onPress: onDelete,
              },
            ]
          : undefined
      }>
      {row}
    </SwipeableRow>
  );
}
