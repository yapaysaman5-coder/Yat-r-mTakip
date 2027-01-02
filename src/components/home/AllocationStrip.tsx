import { useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { View } from 'react-native';

import type { Summary } from '@/data/view/portfolioView';
import { tr } from '@/i18n/tr';
import { useColors } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { AllocationBar, Card, PressableScale } from '@/ui';
import { formatPercent } from '@/utils/format';

const MARKETS = ['bist', 'us', 'crypto', 'fund', 'fx', 'gold', 'fixed'] as const;

/** Ana ekran: the split by market as a thin strip; a tap opens Analiz › Dağılım. */
export function AllocationStrip({ summary }: { summary: Summary }) {
  const router = useRouter();
  const colors = useColors();
  const segments = [
    ...MARKETS.map((k) => ({
      key: k as string,
      label: tr.markets[k] as string,
      value: summary.allocation[k],
      color: colors.market[k],
    })),
    { key: 'cash', label: tr.markets.cash, value: summary.cash, color: colors.market.cash },
  ].filter((s) => s.value > 0);
  if (segments.length === 0) return null;
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const spoken = segments
    .map((s) => `${s.label} ${formatPercent(s.value / total, { decimals: 0 })}`)
    .join(', ');
  return (
    <PressableScale
      highlight
      haptic="selection"
      onPress={() => router.push({ pathname: '/(tabs)/analiz', params: { bolum: 'allocation' } })}
      accessibilityRole="button"
      accessibilityLabel={`${tr.home.allocation}: ${spoken}`}
      accessibilityHint="Analiz’de dağılımı açar">
      <Card padding={0} style={{ paddingHorizontal: space.lg, paddingVertical: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <View style={{ flex: 1 }}>
            <AllocationBar segments={segments} height={6} dense />
          </View>
          <ChevronRight size={16} color={colors.textTertiary} strokeWidth={2.4} />
        </View>
      </Card>
    </PressableScale>
  );
}
