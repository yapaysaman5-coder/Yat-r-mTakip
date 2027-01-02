import { useRouter } from 'expo-router';
import { CalendarCheck } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { chosenDay, DateChoiceField, type DateValue } from '@/components/form/DateChoice';
import { getDatabase } from '@/data/database';
import { ensureAsset } from '@/data/service/trade';
import type { StoredAsset } from '@/data/types';
import {
  billYield,
  customPrice,
  dayCount,
  depositInterest,
  isMatured,
  trDay,
  withMark,
  type CustomTerms,
} from '@/domain';
import { usePortfolioStore } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, Card, SectionHeader, Sheet, Text, TextField, toast } from '@/ui';
import { formatDate, formatPercent, parseDecimalInput, type CurrencyCode } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

const show = (day: string) => formatDate(`${day}T12:00:00Z`);
const per100 = (unit: number) => (unit * 100).toFixed(4).replace('.', ',');

/** How a deposit, bill or bond is priced, what it comes to, and what to do at maturity. */
export function TermsCard({
  asset,
  quantity,
  now,
}: {
  asset: StoredAsset & { terms: CustomTerms };
  /** Units held now (0 when sold). */
  quantity: number;
  now: Date;
}) {
  const { formatMoney } = useAmounts();
  const { colors } = useTheme();
  const router = useRouter();
  const [updating, setUpdating] = useState(false);
  const t = asset.terms;
  const today = trDay(now);
  const ccy = asset.currency as CurrencyCode;
  const matured = quantity > 0 && isMatured(t, today);

  const lines: [string, string][] = [];
  let note: string;
  if (t.kind === 'deposit') {
    const end = depositInterest(String(quantity), t);
    const sofar = depositInterest(String(quantity), t, today);
    lines.push(
      ['Yıllık faiz (brüt)', `%${t.rate.replace('.', ',')}`],
      ['Stopaj', `%${t.taxPct.replace('.', ',')}`],
      ['Dönem', `${show(t.start)} – ${show(t.end)} · ${end.days} gün`],
      ['Bugüne kadar net faiz', formatMoney(sofar.net.toNumber())],
      ['Vadede net faiz', formatMoney(end.net.toNumber())],
      ['Vadede toplam', formatMoney(end.net.plus(quantity).toNumber())],
    );
    note =
      'Faiz her gün işler: anapara × faiz × gün / 36500, stopaj düşülerek. Banka vade sonunda öder; arada bozarsan faiz alamayabilirsin.';
  } else if (t.kind === 'bill') {
    const y = billYield(t);
    lines.push(
      ['Alış fiyatı (100 nominal)', t.buyPrice.replace('.', ',')],
      ['Dönem', `${show(t.start)} – ${show(t.end)} · ${dayCount(t.start, t.end)} gün`],
      [
        'Yıllık getiri',
        `${formatPercent(y.compound, { decimals: 2 })} bileşik · ${formatPercent(y.simple, { decimals: 2 })} basit`,
      ],
      ['Stopaj', `%${t.taxPct.replace('.', ',')}`],
      ['Bugünkü değer (100 nominal)', per100(customPrice(t, today) ?? 0)],
    );
    note =
      'Değer, alış fiyatından vadede 100’e alış fiyatının verdiği sabit getiriyle yürür. Vadeden önce satarsan piyasa fiyatı bundan farklı olabilir.';
  } else {
    const last = t.marks[t.marks.length - 1];
    if (last) {
      lines.push(['Son değer', `${show(last[0])} · ${per100(Number(last[1]))} (100 nominal)`]);
    }
    if (t.end) lines.push(['Vade', show(t.end)]);
    note =
      'Fiyatı kendin güncellersin: bankadaki pozisyon değerini yaz. Kuponları Temettü / kupon olarak kaydet.';
  }

  return (
    <Card style={{ gap: space.xs }}>
      <SectionHeader
        title={t.kind === 'deposit' ? 'MEVDUAT' : t.kind === 'bill' ? 'BONO' : 'TAHVİL'}
        style={{ marginBottom: space.xs }}
      />
      {lines.map(([k, v]) => (
        <View
          key={k}
          style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 }}>
          <Text variant="subhead" tone="secondary">
            {k}
          </Text>
          <Text variant="numS">{v}</Text>
        </View>
      ))}
      <Text variant="footnote" tone="tertiary">
        {note}
      </Text>

      {matured ? (
        <View
          style={{
            flexDirection: 'row',
            gap: space.md,
            alignItems: 'center',
            padding: space.md,
            marginTop: space.xs,
            borderRadius: radius.md,
            backgroundColor: colors.accentSoft,
          }}>
          <CalendarCheck size={18} color={colors.accent} strokeWidth={2.4} />
          <Text variant="footnote" style={{ flex: 1 }}>
            {t.kind === 'deposit'
              ? 'Vadesi doldu. Önce nakde aktar; yeniden bağladıysan ardından yeni mevduat ekle.'
              : 'Vadesi doldu. Önce nakde aktar; yeniden aldıysan ardından yenisini ekle.'}
          </Text>
          <Button
            label="Nakde aktar"
            size="sm"
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: '/islem/al-sat',
                params: { side: 'SELL', assetId: asset.id, quantity: String(quantity) },
              })
            }
          />
        </View>
      ) : null}

      {t.kind === 'bond' && quantity > 0 ? (
        <Button
          label="Değeri güncelle"
          variant="secondary"
          size="sm"
          onPress={() => setUpdating(true)}
          style={{ marginTop: space.xs }}
        />
      ) : null}
      {t.kind === 'bond' ? (
        <UpdateValueSheet
          visible={updating}
          onClose={() => setUpdating(false)}
          asset={asset as StoredAsset & { terms: Extract<CustomTerms, { kind: 'bond' }> }}
          quantity={quantity}
          currency={ccy}
          now={now}
        />
      ) : null}
    </Card>
  );
}

/** A bond's value on a day, from the position's total the bank shows. */
function UpdateValueSheet({
  visible,
  onClose,
  asset,
  quantity,
  currency,
  now,
}: {
  visible: boolean;
  onClose: () => void;
  asset: StoredAsset & { terms: Extract<CustomTerms, { kind: 'bond' }> };
  quantity: number;
  currency: CurrencyCode;
  now: Date;
}) {
  const { formatMoney } = useAmounts();
  const reload = usePortfolioStore((s) => s.reload);
  const [date, setDate] = useState<DateValue>({ choice: 'today', other: '', time: '' });
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const day = chosenDay(date, now);
  const total = parseDecimalInput(value);

  const submit = async () => {
    setError(null);
    if (!day) return setError('Tarihi GG.AA.YYYY olarak yaz.');
    if (day > trDay(now)) return setError('İleri tarih olmaz.');
    if (!total || Number(total) <= 0) return setError('Sıfırdan büyük bir değer yaz.');
    setBusy(true);
    const terms = withMark(asset.terms, day, String(Number(total) / quantity));
    const db = await getDatabase();
    await ensureAsset(db, { ...asset, terms });
    await reload();
    setBusy(false);
    setValue('');
    toast.show({ message: 'Değer güncellendi', tone: 'success' });
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Değeri güncelle"
      subtitle={`${asset.name ?? asset.symbol} · ${formatMoney(quantity, { decimals: 0 }).replace('₺', '')} nominal`}>
      <View style={{ gap: space.md }}>
        <DateChoiceField value={date} onChange={setDate} showTime={false} />
        <TextField
          label={`Pozisyonun toplam değeri (${currency === 'TRY' ? '₺' : currency})`}
          value={value}
          onChangeText={setValue}
          placeholder="0,00"
          keyboardType="decimal-pad"
          hint="Bankanın gösterdiği güncel tutar, işlemiş faiz dahil."
        />
        {total && Number(total) > 0 ? (
          <Text variant="footnote" tone="secondary">
            100 nominal için {per100(Number(total) / quantity)}
          </Text>
        ) : null}
        {error ? (
          <Text variant="footnote" tone="down">
            {error}
          </Text>
        ) : null}
        <Button label="Kaydet" fullWidth disabled={busy} onPress={submit} />
      </View>
    </Sheet>
  );
}
