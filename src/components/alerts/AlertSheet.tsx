import { BellRing, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import type { Alert } from '@/data/repo/alerts';
import { sideOf } from '@/domain/alerts';
import { askNotificationPermission } from '@/notify/notifier';
import { alertsFor, useAlerts } from '@/state/alerts';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { Button, IconButton, SegmentedControl, Sheet, Text, TextField, toast, Toggle } from '@/ui';
import {
  formatNumber,
  formatPercent,
  formatPrice,
  parseNumberInput,
  type CurrencyCode,
} from '@/utils/format';

type Kind = 'price' | 'move';
type Dir = Alert['direction'];

/** How an alarm reads in a list ("₺320,00 üstüne çıkınca", "Günlük %5 yükseliş"). */
export function alertText(a: Alert, currency: CurrencyCode): string {
  if (a.kind === 'price')
    return `${formatPrice(a.value, currency)} ${a.direction === 'down' ? 'altına inince' : 'üstüne çıkınca'}`;
  const pct = `%${formatNumber(a.value * 100, { minDecimals: 0, maxDecimals: 1 })}`;
  const what = a.direction === 'up' ? 'yükseliş' : a.direction === 'down' ? 'düşüş' : 'hareket';
  return `Günlük ${pct} ${what}`;
}

export function alertSub(a: Alert): string {
  const when = a.repeat ? 'her gün en çok bir kez' : 'bir kez';
  if (!a.enabled && a.firedAt)
    return `Çaldı · ${new Date(a.firedAt).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`;
  return a.enabled ? when : `kapalı · ${when}`;
}

/** Ask once for permission; tell what happens if it is refused. */
export async function ensurePermission(): Promise<void> {
  const p = await askNotificationPermission();
  if (p === 'denied')
    toast.show({
      message: 'Bildirim izni kapalı: telefonun Ayarlar › Uygulamalar bölümünden açabilirsin.',
      tone: 'danger',
    });
}

/**
 * Alarms of one asset (docs/01 §6.20): a price level or a day's move, and the ones already
 * set, each switched on or off or removed here.
 */
export function AlertSheet({
  visible,
  onClose,
  assetId,
  symbol,
  currency,
  price,
}: {
  visible: boolean;
  onClose: () => void;
  assetId: string;
  symbol: string;
  currency: CurrencyCode;
  price: number | null;
}) {
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={`${symbol} alarmı`}
      subtitle="Uygulama kapalıyken telefon fiyatlara yaklaşık 15 dakikada bir bakar.">
      {visible ? (
        <AlertForm assetId={assetId} currency={currency} price={price} onDone={onClose} />
      ) : null}
    </Sheet>
  );
}

function AlertForm({
  assetId,
  currency,
  price,
  onDone,
}: {
  assetId: string;
  currency: CurrencyCode;
  price: number | null;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const all = useAlerts((s) => s.alerts);
  const mine = alertsFor(all, assetId);
  const { addPrice, addMove, update, remove } = useAlerts.getState();
  const [kind, setKind] = useState<Kind>('price');
  const [level, setLevel] = useState(
    price ? formatNumber(price, { minDecimals: 2, maxDecimals: price < 1 ? 6 : 2 }) : '',
  );
  const [pct, setPct] = useState('5');
  const [dir, setDir] = useState<Dir>('both');
  const [daily, setDaily] = useState(false);

  const levelValue = level.trim() ? parseNumberInput(level) : NaN;
  const pctValue = pct.trim() ? parseNumberInput(pct) : NaN;
  const levelOk = levelValue > 0;
  const pctOk = pctValue > 0 && pctValue <= 100;
  const side = levelOk ? sideOf(levelValue, price) : 'up';
  const away = levelOk && price ? levelValue / price - 1 : null;

  const save = async () => {
    await ensurePermission();
    if (kind === 'price') {
      const a = await addPrice(assetId, levelValue, price);
      if (daily) await update({ ...a, repeat: true });
    } else {
      const a = await addMove(assetId, pctValue / 100, dir);
      if (!daily) await update({ ...a, repeat: false });
    }
    toast.show({ message: 'Alarm kuruldu', tone: 'success' });
    onDone();
  };

  return (
    <View style={{ gap: space.md }}>
      <SegmentedControl
        value={kind}
        onChange={(k) => {
          setKind(k);
          setDaily(k === 'move');
        }}
        options={[
          { key: 'price', label: 'Fiyat seviyesi' },
          { key: 'move', label: 'Günlük hareket' },
        ]}
      />
      {kind === 'price' ? (
        <TextField
          label="Fiyat"
          value={level}
          onChangeText={setLevel}
          keyboardType="decimal-pad"
          error={level.trim() && !levelOk ? 'Sıfırdan büyük bir fiyat yaz.' : null}
          hint={
            levelOk
              ? `${side === 'up' ? 'Fiyat yükselip' : 'Fiyat düşüp'} ${formatPrice(levelValue, currency)} seviyesine gelince${
                  away !== null
                    ? ` · şu an ${formatPercent(away, { decimals: 1, sign: 'always' })} uzakta`
                    : ''
                }`
              : undefined
          }
        />
      ) : (
        <>
          <TextField
            label="Günlük değişim (%)"
            value={pct}
            onChangeText={setPct}
            keyboardType="decimal-pad"
            error={pct.trim() && !pctOk ? '0 ile 100 arasında bir yüzde yaz.' : null}
            hint="Önceki kapanışa göre; yalnızca o günün fiyatıyla"
          />
          <SegmentedControl
            size="sm"
            value={dir}
            onChange={setDir}
            options={[
              { key: 'up', label: 'Yükseliş' },
              { key: 'down', label: 'Düşüş' },
              { key: 'both', label: 'İkisi de' },
            ]}
          />
        </>
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">Her gün tekrarla</Text>
          <Text variant="caption" tone="secondary">
            {daily ? 'Koşul tutunca günde en çok bir kez' : 'Bir kez çalar, sonra kapanır'}
          </Text>
        </View>
        <Toggle value={daily} onValueChange={setDaily} accessibilityLabel="Her gün tekrarla" />
      </View>
      <Button
        label="Alarm kur"
        icon={BellRing}
        disabled={kind === 'price' ? !levelOk : !pctOk}
        onPress={() => void save()}
      />

      {mine.length ? (
        <View style={{ gap: space.xs }}>
          <Text variant="caption" tone="tertiary" style={{ letterSpacing: 0.6 }}>
            KURULU ALARMLAR
          </Text>
          {mine.map((a) => (
            <View
              key={a.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.sm,
                paddingVertical: space.xs,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}>
              <View style={{ flex: 1 }}>
                <Text variant="body">{alertText(a, currency)}</Text>
                <Text variant="caption" tone="secondary">
                  {alertSub(a)}
                </Text>
              </View>
              <Toggle
                value={a.enabled}
                onValueChange={(on) => void update({ ...a, enabled: on, firedDay: null })}
                accessibilityLabel={`${alertText(a, currency)} alarmı`}
              />
              <IconButton
                icon={Trash2}
                accessibilityLabel="Alarmı sil"
                onPress={() => void remove(a.id)}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
