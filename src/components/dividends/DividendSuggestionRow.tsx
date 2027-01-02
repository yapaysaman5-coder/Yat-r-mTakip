import { useRouter } from 'expo-router';
import { HandCoins } from 'lucide-react-native';
import { View } from 'react-native';

import type { DividendSuggestion } from '@/domain';
import { dividendFormParams, suggestedTaxPct } from '@/state/dividends';
import { usePortfolioView } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, Text } from '@/ui';
import { formatDate, type CurrencyCode } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

/**
 * "Kaynak 28.03.2025'te hisse başı ₺7,78 brüt temettü bildiriyor; o gün 100 adedin vardı."
 * Kaydet opens the dividend form filled in (the person confirms there); Yoksay hides it.
 */
export function DividendSuggestionRow({
  suggestion: s,
  showSymbol = false,
}: {
  suggestion: DividendSuggestion;
  showSymbol?: boolean;
}) {
  const { formatMoney, formatQuantity } = useAmounts();
  const router = useRouter();
  const { colors } = useTheme();
  const view = usePortfolioView();
  const dismiss = useSettings((st) => st.dismissDividends);
  const asset = view.data.assets.get(s.event.assetId);
  const ccy = (asset?.currency ?? 'TRY') as CurrencyCode;
  const market = asset?.market ?? 'BIST';
  const tax = suggestedTaxPct(s, market);
  const net = s.net ?? s.gross.times(1 - tax / 100);
  const perShare = Number(s.event.gross);

  return (
    <View
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: colors.accent2Soft,
      }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <HandCoins size={18} color={colors.accent2} strokeWidth={2.4} style={{ marginTop: 2 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="footnote">
            {showSymbol && asset ? `${asset.symbol} · ` : ''}
            {formatDate(`${s.event.date}T12:00:00Z`)} temettüsü kayıtlarında yok
          </Text>
          <Text variant="caption" tone="secondary">
            {formatQuantity(s.quantity.toNumber())} adet ×{' '}
            {formatMoney(perShare, { currency: ccy, decimals: 4 })} brüt ={' '}
            {formatMoney(s.gross.toNumber(), { currency: ccy })} · stopaj %
            {tax.toLocaleString('tr-TR')} ile net ≈ {formatMoney(net.toNumber(), { currency: ccy })}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
        <Button label="Yoksay" size="sm" variant="ghost" onPress={() => dismiss([s.key])} />
        <Button
          label="Kaydet…"
          size="sm"
          variant="secondary"
          onPress={() =>
            router.push({ pathname: '/islem/temettu', params: dividendFormParams(s, market) })
          }
        />
      </View>
    </View>
  );
}
