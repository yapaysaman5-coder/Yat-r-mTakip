import { useRouter } from 'expo-router';
import { Scissors } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { splitKey, splitTransactionFor, type SplitSuggestion } from '@/domain';
import { usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { useSplitSuggestions } from '@/state/splits';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, Text, toast } from '@/ui';
import { formatDate } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

/** "%100 bedelsiz" on a Turkish share, otherwise how one unit divides. */
function splitName(ratio: number, market: string): string {
  const n = ratio.toLocaleString('tr-TR', { maximumFractionDigits: 4 });
  if (ratio < 1) return `birleştirme (×${n})`;
  if (market !== 'BIST') return `1 → ${n} bölünme`;
  const pct = Math.round((ratio - 1) * 10_000) / 100;
  return `%${pct.toLocaleString('tr-TR')} bedelsiz (×${n})`;
}

/**
 * A split the records miss: Uygula records it at once (with "Geri al"), Düzenle opens the form
 * filled in, Yoksay hides it. Until it is recorded the portfolio is shown short (or long).
 */
export function SplitSuggestionRow({
  suggestion: s,
  showSymbol = false,
}: {
  suggestion: SplitSuggestion;
  showSymbol?: boolean;
}) {
  const { formatQuantity } = useAmounts();
  const router = useRouter();
  const { colors } = useTheme();
  const view = usePortfolioView();
  const save = usePortfolioStore((st) => st.save);
  const remove = usePortfolioStore((st) => st.remove);
  const dismiss = useSettings((st) => st.dismissSplits);
  const [busy, setBusy] = useState(false);
  const asset = view.data.assets.get(s.assetId);
  const ratio = Number(s.ratio);
  const held = s.held.toNumber();

  const apply = async () => {
    setBusy(true);
    const res = await save(splitTransactionFor(s, ''));
    setBusy(false);
    if (!res.ok) {
      toast.show({ message: 'Uygulanamadı; Düzenle ile kontrol et', tone: 'danger' });
      return;
    }
    toast.show({
      message: `${asset?.symbol ?? ''} bölünmesi kaydedildi`,
      tone: 'success',
      actionLabel: 'GERİ AL',
      onAction: () => void remove(res.txn.id),
    });
  };

  return (
    <View
      style={{
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: colors.warningSoft,
      }}>
      <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
        <Scissors size={18} color={colors.warning} strokeWidth={2.4} style={{ marginTop: 2 }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="footnote">
            {showSymbol && asset ? `${asset.symbol} · ` : ''}
            {formatDate(`${s.date}T12:00:00Z`)}: {splitName(ratio, asset?.market ?? 'BIST')}{' '}
            kayıtlarında yok
          </Text>
          <Text variant="caption" tone="secondary">
            {formatQuantity(held)} adet → {formatQuantity(held * ratio)} adet. Kaydedilene kadar
            portföy {ratio > 1 ? 'eksik' : 'fazla'} görünür. Oranı şirketin duyurusuyla karşılaştır;
            bedelli artırım varsa ayrıca alım kaydı gerekir.
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
        <Button label="Yoksay" size="sm" variant="ghost" onPress={() => dismiss([splitKey(s)])} />
        <Button
          label="Düzenle"
          size="sm"
          variant="ghost"
          onPress={() =>
            router.push({
              pathname: '/islem/bolunme',
              params: { assetId: s.assetId, date: s.date, ratio: s.ratio },
            })
          }
        />
        <Button label="Uygula" size="sm" variant="secondary" disabled={busy} onPress={apply} />
      </View>
    </View>
  );
}

/** Portföy: every split the open portfolio's records miss. */
export function SplitNotices() {
  const list = useSplitSuggestions();
  return list.map((s) => <SplitSuggestionRow key={splitKey(s)} suggestion={s} showSymbol />);
}
