import { useRouter } from 'expo-router';
import { BellRing, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { alertSub, alertText, ensurePermission } from '@/components/alerts/AlertSheet';
import type { Alert } from '@/data/repo/alerts';
import { instrumentFor } from '@/data/market/instruments';
import {
  lastBackgroundCheck,
  notificationPermission,
  sendNote,
  type PermissionState,
} from '@/notify/notifier';
import { useAlerts } from '@/state/alerts';
import { usePortfolioStore } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import {
  Button,
  Card,
  IconButton,
  ListRow,
  PressableScale,
  Screen,
  SectionHeader,
  SegmentedControl,
  StackHeader,
  Text,
  TextField,
  toast,
  Toggle,
} from '@/ui';
import { formatDateTime, formatNumber, parseNumberInput, type CurrencyCode } from '@/utils/format';

/** The day's summary: after BIST's close, or later in the evening. */
const SUMMARY_TIMES = [18 * 60 + 15, 18 * 60 + 45, 20 * 60, 22 * 60] as const;
const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Ayarlar › Bildirimler (docs/01 §6.20): every alarm in one place, a portfolio's day move,
 * new KAP filings and the day's summary.
 */
export default function NotificationsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const alerts = useAlerts((s) => s.alerts);
  const { update, remove, addPortfolioMove } = useAlerts.getState();
  const portfolios = usePortfolioStore((s) => s.portfolios);
  const s = useSettings();
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [pct, setPct] = useState('3');
  const [dir, setDir] = useState<Alert['direction']>('both');
  const [checked, setChecked] = useState<number | null>(null);

  useEffect(() => {
    void notificationPermission().then(setPermission);
    void lastBackgroundCheck()
      .then(setChecked)
      .catch(() => undefined);
  }, []);

  const ask = async () => {
    await ensurePermission();
    setPermission(await notificationPermission());
  };
  const switchOn = async (set: (on: boolean) => void, on: boolean) => {
    if (on) await ask();
    set(on);
  };

  const assetAlerts = alerts.filter((a) => a.kind !== 'portfolio');
  const portfolioAlerts = alerts.filter((a) => a.kind === 'portfolio');
  const pctValue = pct.trim() ? parseNumberInput(pct) : NaN;
  const pctOk = pctValue > 0 && pctValue <= 100;
  const own = portfolios.filter((p) => p.kind === 'user');
  const target = own.find((p) => p.id === s.activePortfolioId) ?? own[0];

  return (
    <Screen header={<StackHeader title="Bildirimler" />}>
      {permission && permission !== 'granted' ? (
        <Card style={{ gap: space.sm, backgroundColor: colors.warningSoft }}>
          <Text variant="bodyStrong">
            {permission === 'unsupported'
              ? 'Bildirimler yalnızca telefonda çalışır'
              : 'Bildirim izni kapalı'}
          </Text>
          <Text variant="footnote" tone="secondary">
            {permission === 'unsupported'
              ? 'Bu önizlemede alarmlar kurulabilir ama bildirim gönderilmez.'
              : permission === 'ask'
                ? 'Alarmların çalabilmesi için izin gerekiyor.'
                : 'Telefonun Ayarlar › Uygulamalar › Yatırım Takip › Bildirimler bölümünden açabilirsin.'}
          </Text>
          {permission === 'ask' ? (
            <Button label="İzin ver" onPress={() => void ask()} />
          ) : permission === 'denied' ? (
            <Button
              label="Telefon ayarlarını aç"
              variant="secondary"
              onPress={() => void Linking.openSettings()}
            />
          ) : null}
        </Card>
      ) : null}

      {permission === 'granted' ? (
        <Text variant="footnote" tone="secondary" style={{ paddingHorizontal: space.xs }}>
          Uygulama kapalıyken son kontrol: {checked ? formatDateTime(checked) : 'henüz çalışmadı'}.
          Telefon pil tasarrufu için kontrolü geciktirebilir; gecikiyorsa Ayarlar › Uygulamalar ›
          Yatırım Takip › Pil bölümünden kısıtlamayı kaldır.
        </Text>
      ) : null}

      <View style={{ gap: space.sm }}>
        <SectionHeader title="VARLIK ALARMLARI" style={{ paddingHorizontal: space.xs }} />
        <Card padding={0} style={{ paddingHorizontal: space.lg }}>
          {assetAlerts.length === 0 ? (
            <Text variant="footnote" tone="secondary" style={{ paddingVertical: space.md }}>
              Henüz alarm yok. Bir varlığın sayfasındaki zil düğmesiyle ya da tam ekran grafikte
              kurabilirsin.
            </Text>
          ) : (
            assetAlerts.map((a, i) => {
              const inst = instrumentFor(a.assetId ?? '');
              const symbol = inst?.symbol ?? a.assetId?.split(':').pop() ?? '';
              const currency = (inst?.currency ?? 'TRY') as CurrencyCode;
              return (
                <View
                  key={a.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.sm,
                    paddingVertical: space.sm,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: colors.border,
                  }}>
                  <PressableScale
                    highlight
                    style={{ flex: 1 }}
                    onPress={() =>
                      router.push(`/varlik/${encodeURIComponent(a.assetId ?? '')}` as never)
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${symbol} sayfası`}>
                    <Text variant="bodyStrong">{symbol}</Text>
                    <Text variant="footnote">{alertText(a, currency)}</Text>
                    <Text variant="caption" tone="secondary">
                      {alertSub(a)}
                    </Text>
                  </PressableScale>
                  <Toggle
                    value={a.enabled}
                    onValueChange={(on) => void update({ ...a, enabled: on, firedDay: null })}
                    accessibilityLabel={`${symbol} alarmı`}
                  />
                  <IconButton
                    icon={Trash2}
                    accessibilityLabel="Alarmı sil"
                    onPress={() => void remove(a.id)}
                  />
                </View>
              );
            })
          )}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionHeader title="PORTFÖY HAREKETİ" style={{ paddingHorizontal: space.xs }} />
        <Card style={{ gap: space.md }}>
          {portfolioAlerts.map((a) => {
            const name = portfolios.find((p) => p.id === a.portfolioId)?.name ?? 'Portföy';
            return (
              <View
                key={a.id}
                style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{name}</Text>
                  <Text variant="footnote">{alertText(a, 'TRY')}</Text>
                  <Text variant="caption" tone="secondary">
                    {alertSub(a)}
                  </Text>
                </View>
                <Toggle
                  value={a.enabled}
                  onValueChange={(on) => void update({ ...a, enabled: on, firedDay: null })}
                  accessibilityLabel={`${name} hareket alarmı`}
                />
                <IconButton
                  icon={Trash2}
                  accessibilityLabel="Alarmı sil"
                  onPress={() => void remove(a.id)}
                />
              </View>
            );
          })}
          {target ? (
            <>
              <Text variant="footnote" tone="secondary">
                {target.name} bir günde bu kadar değişince haber ver (dünkü kapanışa göre).
              </Text>
              <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
                <TextField
                  label="Günlük değişim (%)"
                  value={pct}
                  onChangeText={setPct}
                  keyboardType="decimal-pad"
                  error={pct.trim() && !pctOk ? '0–100' : null}
                  style={{ flex: 1 }}
                />
              </View>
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
              <Button
                label="Portföy alarmı kur"
                icon={BellRing}
                variant="secondary"
                disabled={!pctOk}
                onPress={async () => {
                  await ask();
                  await addPortfolioMove(target.id, pctValue / 100, dir);
                  toast.show({
                    message: `${target.name}: günlük %${formatNumber(pctValue, { maxDecimals: 1 })} alarmı kuruldu`,
                    tone: 'success',
                  });
                }}
              />
            </>
          ) : null}
        </Card>
      </View>

      <View style={{ gap: space.sm }}>
        <SectionHeader title="KAP VE GÜNÜN ÖZETİ" style={{ paddingHorizontal: space.xs }} />
        <Card padding={0} style={{ paddingHorizontal: space.lg }}>
          <ListRow
            title="Yeni KAP bildirimleri"
            subtitle="Sahip olduğun ve izlediğin hisse ve fonlar · gündüz yarım saatte bir"
            trailing={
              <Toggle
                value={s.notifyKap}
                onValueChange={(on) => void switchOn(s.setNotifyKap, on)}
                accessibilityLabel="Yeni KAP bildirimleri"
              />
            }
          />
          <ListRow
            title="Günün özeti"
            subtitle={`Portföyün günlük değişimi, en iyi ve en zayıf varlık · hafta içi ${hhmm(s.notifySummaryAt)} sonrası`}
            trailing={
              <Toggle
                value={s.notifySummary}
                onValueChange={(on) => void switchOn(s.setNotifySummary, on)}
                accessibilityLabel="Günün özeti"
              />
            }
          />
          {s.notifySummary ? (
            <View style={{ paddingBottom: space.md }}>
              <SegmentedControl
                size="sm"
                value={String(s.notifySummaryAt)}
                onChange={(k) => s.setNotifySummaryAt(Number(k))}
                options={SUMMARY_TIMES.map((m) => ({ key: String(m), label: hhmm(m) }))}
              />
            </View>
          ) : null}
        </Card>
      </View>

      {permission === 'granted' ? (
        <Button
          label="Deneme bildirimi gönder"
          variant="secondary"
          onPress={() =>
            void sendNote({
              id: 'test',
              channel: 'alarm',
              title: 'Bildirimler çalışıyor',
              body: 'Alarmların bu şekilde gelecek.',
              url: '/ayarlar/bildirimler',
            })
          }
        />
      ) : null}

      <View style={{ gap: space.sm, paddingHorizontal: space.xs, paddingBottom: space.lg }}>
        <Text variant="subhead">Nasıl çalışır?</Text>
        <Text variant="footnote" tone="secondary">
          Uygulama açıkken alarmlar her dakika, kapalıyken Android’in izin verdiği aralıklarla
          (yaklaşık 15 dakikada bir) kontrol edilir. Pil tasarrufu açıksa bu süre uzayabilir; bu
          yüzden alarmlar yaklaşıktır, emir yerine geçmez.
        </Text>
        <Text variant="footnote" tone="secondary">
          Fiyatlar telefondan doğrudan kaynaklardan alınır; araya sunucu girmez. Tutarları gizle
          açıksa bildirimlerde yalnızca yüzdeler görünür.
        </Text>
      </View>
    </Screen>
  );
}
