import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useEffect } from 'react';
import { View } from 'react-native';

import { usePortfolioStore } from '@/state/portfolio';
import { useWealth } from '@/state/wealth';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Card, Money, PressableScale, SectionHeader, Text } from '@/ui';

/**
 * Portföy: TOPLAM SERVET (docs/01 §6.25), once something outside the portfolios is entered:
 * every own portfolio plus the other wealth, less debts. Worked out again after each reload.
 */
export function NetWorthCard() {
  const router = useRouter();
  const { colors } = useTheme();
  const view = usePortfolioStore((s) => s.view);
  const { net, loaded, reload } = useWealth();

  useEffect(() => {
    reload().catch(() => undefined);
  }, [view, reload]);

  if (!loaded || !net) return null;
  return (
    <PressableScale
      highlight
      accessibilityRole="button"
      accessibilityLabel="Toplam servet, ayrıntılar"
      onPress={() => router.push('/servet')}
      style={{ borderRadius: radius.lg }}>
      <Card style={{ gap: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <SectionHeader title="TOPLAM SERVET" style={{ flex: 1 }} />
          <ChevronRight size={18} color={colors.textTertiary} strokeWidth={2.4} />
        </View>
        <Money value={net.total} variant="numL" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.lg, rowGap: 4 }}>
          <Part label="Portföyler" value={net.portfoliosTotal} />
          <Part label="Diğer varlıklar" value={net.other} />
          {net.debts > 0 ? <Part label="Borçlar" value={-net.debts} /> : null}
        </View>
        <Text variant="caption" tone="tertiary">
          Diğer varlıklar ve borçlar getiri ve K/Z hesaplarına girmez.
        </Text>
      </Card>
    </PressableScale>
  );
}

function Part({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ gap: 2 }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Money value={value} variant="numS" decimals={0} />
    </View>
  );
}
