import { CircleCheck, Download, RotateCcw } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { getDatabase } from '@/data/database';
import { dataStats, type DataStats } from '@/data/service/maintenance';
import { unlock } from '@/lib/security';
import { shareBackup } from '@/state/backup';
import { resetEverything } from '@/state/reset';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, Sheet, Text, TextField, toast } from '@/ui';
import { formatNumber } from '@/utils/format';

const WORD = 'SIFIRLA';

/**
 * Ayarlar › Her şeyi sıfırla: what goes, a backup first, the word typed to confirm and, with
 * the app lock on, the fingerprint or screen lock. Then the app is as on the day it was installed.
 */
export function ResetSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const lockEnabled = useSettings((s) => s.lockEnabled);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState<'backup' | 'reset' | null>(null);
  const [backedUp, setBackedUp] = useState(false);
  const [stats, setStats] = useState<DataStats | null>(null);

  useEffect(() => {
    if (!visible) return;
    let live = true;
    getDatabase()
      .then(dataStats)
      .then((s) => live && setStats(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [visible]);

  const close = () => {
    if (busy) return;
    setTyped('');
    setBackedUp(false);
    onClose();
  };

  const backup = async () => {
    setBusy('backup');
    try {
      await shareBackup();
      setBackedUp(true);
    } catch {
      toast.show({ message: 'Yedek oluşturulamadı' });
    } finally {
      setBusy(null);
    }
  };

  const confirmed = typed.trim().toLocaleUpperCase('tr') === WORD;
  const reset = async () => {
    if (!confirmed) return;
    if (lockEnabled && !(await unlock('Sıfırlamayı onayla').catch(() => false))) {
      toast.show({ message: 'Onay alınamadı; hiçbir şey silinmedi' });
      return;
    }
    setBusy('reset');
    try {
      await resetEverything();
      setBusy(null);
      setTyped('');
      setBackedUp(false);
      onClose();
      toast.show({ message: 'Uygulama sıfırlandı', tone: 'success' });
    } catch {
      setBusy(null);
      toast.show({ message: 'Sıfırlama tamamlanamadı; uygulamayı kapatıp yeniden aç' });
    }
  };

  const items = [
    stats
      ? `${stats.portfolios} portföy ve ${formatNumber(stats.transactions)} işlem kaydı`
      : 'Bütün portföyler ve işlem kayıtları',
    'Yatırım planları ve hedefler',
    'Tema, kilit, gizlilik ve hesaplama ayarları',
    stats && stats.closes > 0
      ? `İndirilmiş fiyat geçmişi (${formatNumber(stats.closes)} günlük fiyat) ve izleme listesi`
      : 'İndirilmiş fiyat geçmişi ve izleme listesi',
  ];

  return (
    <Sheet
      visible={visible}
      onClose={close}
      title="Her şeyi sıfırla"
      subtitle="Uygulama ilk yüklendiği hale döner. Bu işlem geri alınamaz.">
      <View style={{ gap: space.lg }}>
        <View
          style={{
            gap: space.sm,
            padding: space.md,
            borderRadius: radius.md,
            backgroundColor: colors.downSoft,
          }}>
          <Text variant="overline" tone="down">
            SİLİNECEKLER
          </Text>
          {items.map((t) => (
            <View key={t} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 3,
                  marginTop: 7,
                  backgroundColor: colors.down,
                }}
              />
              <Text variant="footnote" style={{ flex: 1 }}>
                {t}
              </Text>
            </View>
          ))}
        </View>
        <Text variant="footnote" tone="secondary">
          Sonra hoş geldin ekranı açılır; boş bir Ana Portföy ve örnek portföyle yeniden başlarsın.
          Telefondaki yedek dosyaları silinmez (Ayarlar › Veri); onların dışında kalan veri geri
          getirilemez.
        </Text>
        <Button
          label={backedUp ? 'Yedek paylaşıldı' : 'Önce yedek al'}
          icon={backedUp ? CircleCheck : Download}
          variant="secondary"
          onPress={backup}
          disabled={busy !== null}
          fullWidth
        />
        {backedUp ? (
          // The share menu does not tell whether it was closed without saving.
          <Text variant="caption" tone="secondary">
            Dosyanın Drive’da ya da e-postanda göründüğünü kontrol et.
          </Text>
        ) : null}
        <TextField
          label={`Onaylamak için ${WORD} yaz`}
          value={typed}
          onChangeText={setTyped}
          placeholder={WORD}
          maxLength={12}
        />
        {lockEnabled ? (
          <Text variant="caption" tone="tertiary">
            Kilit açık olduğu için parmak izi ya da ekran kilidi istenecek.
          </Text>
        ) : null}
        <Button
          label={busy === 'reset' ? 'Sıfırlanıyor…' : 'Her şeyi sıfırla'}
          icon={RotateCcw}
          variant="danger"
          onPress={reset}
          disabled={!confirmed || busy !== null}
          fullWidth
        />
      </View>
    </Sheet>
  );
}
