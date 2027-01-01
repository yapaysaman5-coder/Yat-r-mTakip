import { useRouter } from 'expo-router';
import { ChevronRight, HandCoins } from 'lucide-react-native';
import { View } from 'react-native';

import { useDividendSuggestions } from '@/state/dividends';
import { usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Card, IconWell, PressableScale, Text } from '@/ui';

/** Portföy: "TUPRS ve AYGAZ temettüsü kayıtlarında yok" → Temettüler (docs/01 §6.22). */
export function DividendNudge() {
  const router = useRouter();
  const { colors } = useTheme();
  const view = usePortfolioView();
  const list = useDividendSuggestions();
  if (list.length === 0) return null;

  const symbols = [
    ...new Set(list.map((s) => view.data.assets.get(s.event.assetId)?.symbol ?? '')),
  ].filter(Boolean);
  const names =
    symbols.length <= 3
      ? symbols.join(', ')
      : `${symbols.slice(0, 3).join(', ')} ve ${symbols.length - 3} hisse daha`;

  return (
    <PressableScale
      highlight
      accessibilityRole="button"
      accessibilityLabel={`${list.length} temettü kayıtlarında yok, gözden geçir`}
      onPress={() => router.push('/temettu')}
      style={{ borderRadius: radius.lg }}>
      <Card style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
        <IconWell background={colors.accent2Soft} size={40}>
          <HandCoins size={19} color={colors.accent2} strokeWidth={2.4} />
        </IconWell>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout">
            {list.length === 1
              ? 'Bir temettü kaydedilmemiş'
              : `${list.length} temettü kaydedilmemiş`}
          </Text>
          <Text variant="caption" tone="secondary">
            Kaynak {names} için temettü bildiriyor; o gün elinde hisse vardı. Gözden geçirip kaydet.
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} />
      </Card>
    </PressableScale>
  );
}
