import { useRouter } from 'expo-router';
import { ChevronRight, PiggyBank } from 'lucide-react-native';
import { View } from 'react-native';

import { besStatus, besSummary } from '@/data/view/besView';
import { usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Card, IconWell, PressableScale, Text } from '@/ui';
import { formatDate, formatNumber, withPossessive } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

/** Ana ekran: a BES portfolio's savings, state contribution and retirement day in one card. */
export function BesCard() {
  const { formatMoney } = useAmounts();
  const { colors } = useTheme();
  const router = useRouter();
  const view = usePortfolioView();
  const contract = view.portfolio.bes;
  if (!contract) return null;
  const s = besSummary(view, contract, view.today);
  const st = besStatus(contract, view.today);
  return (
    <PressableScale
      onPress={() => router.push('/bes')}
      haptic="selection"
      highlight
      accessibilityRole="button"
      accessibilityLabel="Bireysel emeklilik ayrıntıları"
      style={{ borderRadius: radius.lg }}>
      <Card style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <IconWell background={colors.accentSoft}>
            <PiggyBank size={20} color={colors.market.fund} strokeWidth={2.2} />
          </IconWell>
          <View style={{ flex: 1 }}>
            <Text variant="overline" tone="tertiary">
              BİREYSEL EMEKLİLİK
            </Text>
            <Text variant="caption" tone="secondary">
              {st.stage === 'emeklilik'
                ? 'Emeklilik hakkı doldu'
                : `Emeklilik ${formatDate(`${st.retirement}T12:00:00Z`)}`}
            </Text>
          </View>
          <ChevronRight size={18} color={colors.textTertiary} strokeWidth={2.2} />
        </View>
        <View style={{ flexDirection: 'row', gap: space.lg }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" tone="secondary">
              Katkı payı birikimi
            </Text>
            <Text variant="numL">{formatMoney(s.fundsValue + s.cash, { decimals: 0 })}</Text>
            <Text variant="caption" tone={s.gain >= 0 ? 'up' : 'down'}>
              {formatMoney(s.gain, { decimals: 0, sign: 'always' })} getiri
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" tone="secondary">
              Devlet katkısı
            </Text>
            <Text variant="numL">{formatMoney(s.state.balance, { decimals: 0 })}</Text>
            <Text variant="caption" tone="tertiary">
              bugün {withPossessive(`%${formatNumber(st.vesting * 100)}`)} hak edilmiş
            </Text>
          </View>
        </View>
      </Card>
    </PressableScale>
  );
}
