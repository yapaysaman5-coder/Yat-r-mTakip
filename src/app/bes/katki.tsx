import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { chosenDay, DateChoiceField, type DateValue } from '@/components/form/DateChoice';
import { useSubmitLock } from '@/components/form/useSubmitLock';
import { Footnote } from '@/components/science/bits';
import { getDatabase } from '@/data/database';
import { getMarketRouter } from '@/data/market';
import {
  addContribution,
  BES_ERROR,
  planContribution,
  type ContributionLine,
} from '@/data/service/bes';
import { BES_RULES } from '@/data/view/besView';
import { usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, Card, Screen, SectionHeader, StackHeader, Text, TextField, toast } from '@/ui';
import { formatMoney, formatNumber, formatQuantity, parseNumberInput } from '@/utils/format';

/**
 * Katkı payı: the amount is split by the contract's fund distribution and each fund is bought at
 * that day's TEFAS price.
 */
export default function ContributionScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const view = usePortfolioView();
  const reload = usePortfolioStore((s) => s.reload);
  const contract = view.portfolio.bes;
  const [amount, setAmount] = useState(contract?.monthly ? String(contract.monthly) : '');
  const [date, setDate] = useState<DateValue>({ choice: 'today', other: '', time: '' });
  const [lines, setLines] = useState<ContributionLine[] | string | null>(null);
  const lock = useSubmitLock();
  const day = chosenDay(date, new Date());
  const amountN = parseNumberInput(amount);

  useEffect(() => {
    if (!contract || !day || !(amountN > 0)) return;
    let alive = true;
    const t = setTimeout(async () => {
      const r = await planContribution(
        await getDatabase(),
        view.portfolio.id,
        { day, amount: amountN },
        { router: getMarketRouter() },
      );
      if (!alive) return;
      setLines(
        r.ok
          ? r.lines
          : r.error.code === 'NO_PRICE'
            ? `${BES_ERROR.NO_PRICE}: ${r.error.funds.join(', ')}`
            : BES_ERROR[r.error.code],
      );
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [contract, day, amountN, view.portfolio.id]);

  if (!contract) return null;
  const valid = Array.isArray(lines) && !!day && amountN > 0;

  const save = async () => {
    if (!valid || !day || !lock.take()) return;
    const r = await addContribution(
      await getDatabase(),
      view.portfolio.id,
      { day, amount: amountN },
      { router: getMarketRouter() },
    );
    if (!r.ok) {
      lock.release();
      toast.show({ message: BES_ERROR[r.error.code] });
      return;
    }
    await reload();
    toast.show({
      message: `${formatMoney(amountN, { decimals: 0 })} katkı payı eklendi`,
      tone: 'success',
    });
    router.back();
  };

  return (
    <Screen header={<StackHeader title="Katkı payı ekle" />}>
      <Card style={{ gap: space.md }}>
        <TextField
          label="Tutar"
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          prefix="₺"
          large
        />
        <DateChoiceField value={date} onChange={setDate} showTime={false} />
      </Card>

      <Card style={{ gap: space.md }}>
        <SectionHeader title="FONLARA DAĞILIM" />
        {!(amountN > 0) ? (
          <Text variant="footnote" tone="secondary">
            Tutarı yaz: sözleşmendeki dağılıma göre fonlara bölünür.
          </Text>
        ) : lines === null ? (
          <Text variant="footnote" tone="secondary">
            TEFAS fiyatları alınıyor…
          </Text>
        ) : typeof lines === 'string' ? (
          <Text variant="footnote" tone="down">
            {lines}
          </Text>
        ) : (
          lines.map((l) => (
            <View
              key={l.code}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: space.md,
                borderRadius: radius.md,
                backgroundColor: colors.surfaceAlt,
              }}>
              <View style={{ flex: 1 }}>
                <Text variant="callout">
                  {l.code} · %{formatNumber(l.share * 100, { maxDecimals: 1 })}
                </Text>
                <Text variant="caption" tone="secondary">
                  {formatQuantity(l.units, 6)} pay × ₺
                  {formatNumber(l.price, { minDecimals: 4, maxDecimals: 6 })}
                </Text>
              </View>
              <Text variant="numM">{formatMoney(l.amount, { decimals: 2 })}</Text>
            </View>
          ))
        )}
        <Footnote>
          Şirketler katkıyı ödeme gününden sonraki ilk iş günü fiyatıyla fona yatırır; şirketinin
          ekstresindeki pay adedi farklıysa işlemi düzenleyebilirsin. Bu katkıya ayrıca %
          {formatNumber(BES_RULES.stateRate * 100)} devlet katkısı gelir (yıllık üst sınırla); onu
          bakiyesiyle güncellersin.
        </Footnote>
      </Card>

      <Button
        label={lock.busy ? 'Kaydediliyor…' : 'Katkı payını kaydet'}
        onPress={save}
        disabled={!valid || lock.busy}
        fullWidth
      />
    </Screen>
  );
}
