import { useRouter } from 'expo-router';
import {
  Bell,
  BookOpen,
  Calculator,
  ClipboardList,
  Database,
  EyeOff,
  House,
  Info,
  Layers,
  LineChart,
  Newspaper,
  Palette,
  ReceiptText,
  RotateCcw,
  ShieldCheck,
  Vibrate,
  Wifi,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { ResetSheet } from '@/components/ResetSheet';
import { useSettings } from '@/state/settings';
import { resolveThemeId, useTheme } from '@/theme/ThemeProvider';
import { THEMES } from '@/theme/themes';
import { space } from '@/theme/tokens';
import { Card, IconWell, ListRow, Screen, SectionHeader, StackHeader, Text, Toggle } from '@/ui';

export default function SettingsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const preference = useSettings((s) => s.themePreference);
  const privacy = useSettings((s) => s.privacyMode);
  const togglePrivacy = useSettings((s) => s.togglePrivacyMode);
  const haptics = useSettings((s) => s.hapticsEnabled);
  const setHaptics = useSettings((s) => s.setHapticsEnabled);
  const costMethod = useSettings((s) => s.costMethod);
  const lockEnabled = useSettings((s) => s.lockEnabled);
  const [resetOpen, setResetOpen] = useState(false);

  const displayCurrency = useSettings((s) => s.displayCurrency);
  const themeLabel =
    preference === 'system'
      ? `Sistem (${THEMES[resolveThemeId('system', 'dark')].name} / ${THEMES[resolveThemeId('system', 'light')].name})`
      : THEMES[preference].name;

  const icon = (Icon: LucideIcon, color: string, bg: string) => (
    <IconWell background={bg} size={34}>
      <Icon size={17} color={color} strokeWidth={2.4} />
    </IconWell>
  );

  return (
    <Screen header={<StackHeader title="Ayarlar" />}>
      <Group title="GÖRÜNÜM">
        <ListRow
          title="Tema ve para birimi"
          subtitle={`${themeLabel} · ${displayCurrency === 'USD' ? 'Dolar ($)' : 'TL (₺)'}`}
          leading={icon(Palette, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/ayarlar/gorunum')}
        />
      </Group>

      <Group title="GİZLİLİK VE DENEYİM">
        <ListRow
          title="Tutarları gizle"
          subtitle="Bakiye ve tutarlar ••••• olarak görünür"
          leading={icon(EyeOff, colors.accent, colors.accentSoft)}
          trailing={
            <Toggle
              value={privacy}
              onValueChange={togglePrivacy}
              accessibilityLabel="Tutarları gizle"
            />
          }
        />
        <ListRow
          title="Titreşim"
          subtitle="Dokunuşlarda hafif titreşim"
          leading={icon(Vibrate, colors.accent2, colors.accent2Soft)}
          trailing={
            <Toggle value={haptics} onValueChange={setHaptics} accessibilityLabel="Titreşim" />
          }
        />
      </Group>

      <Group title="YATIRIM BİLİMİ">
        <ListRow
          title="Bilim Rehberi"
          subtitle="Araştırmalarla kanıtlanmış bulgular, kaynaklarıyla"
          leading={icon(BookOpen, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/rehber')}
        />
        <ListRow
          title="Yatırım planı ve hedefler"
          subtitle="Hedef dağılım, yeniden dengeleme, hedef olasılığı"
          leading={icon(ClipboardList, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={() => router.push('/plan')}
        />
        <ListRow
          title="Toplam servet"
          subtitle="Ev, araç, alacak ve borçlarla birlikte net servet"
          leading={icon(House, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={() => router.push('/servet')}
        />
      </Group>

      <Group title="VERİ">
        <ListRow
          title="Vergi raporu"
          subtitle="ABD hisse kazancı ve temettü için yıllık hazırlık"
          leading={icon(ReceiptText, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/vergi')}
        />
        <ListRow
          title="Veri ve Yedekleme"
          subtitle="Yedekle, geri yükle, Excel/CSV aktarımı, örnek portföy"
          leading={icon(Database, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/ayarlar/veri')}
        />
        <ListRow
          title="Veri kaynakları"
          subtitle="Canlı fiyatlar, kaynak durumu, yenile"
          leading={icon(Wifi, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={() => router.push('/ayarlar/kaynaklar')}
        />
        <ListRow
          title="Bildirimler"
          subtitle="Fiyat alarmları, portföy hareketi, KAP, günün özeti"
          leading={icon(Bell, colors.warning, colors.warningSoft)}
          showChevron
          onPress={() => router.push('/ayarlar/bildirimler')}
        />
        <ListRow
          title="Haberler"
          subtitle="KAP, Bloomberg HT, AA, kripto haber siteleri"
          leading={icon(Newspaper, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={() => router.push('/ayarlar/haberler')}
        />
        <ListRow
          title="İzleme listesi"
          subtitle="Gruplar, sembol arama, canlı fiyatlar"
          leading={icon(LineChart, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/(tabs)/izleme')}
        />
      </Group>

      <Group title="HESAP">
        <ListRow
          title="Portföyler"
          subtitle="Ekle, yeniden adlandır, sil, seç"
          leading={icon(Layers, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/ayarlar/portfoyler')}
        />
        <ListRow
          title="Hesaplama"
          subtitle={`${costMethod === 'fifo' ? 'FIFO' : 'Ağırlıklı ortalama'} · komisyonlar · mevduat faizi`}
          leading={icon(Calculator, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={() => router.push('/ayarlar/hesaplama')}
        />
        <ListRow
          title="Güvenlik ve gizlilik"
          subtitle={lockEnabled ? 'Kilit açık' : 'Parmak izi kilidi, ekran koruması'}
          leading={icon(ShieldCheck, colors.up, colors.upSoft)}
          showChevron
          onPress={() => router.push('/ayarlar/guvenlik')}
        />
      </Group>

      <Group title="SIFIRLAMA">
        <ListRow
          title="Her şeyi sıfırla"
          subtitle="Uygulamayı ilk yüklendiği hale getirir"
          leading={icon(RotateCcw, colors.down, colors.downSoft)}
          showChevron
          onPress={() => setResetOpen(true)}
        />
      </Group>

      <Group title="HAKKINDA">
        <ListRow
          title="Yatırım Takip"
          subtitle="Sürüm, veri kaynakları, gizlilik, yasal uyarı, lisanslar"
          leading={icon(Info, colors.accent, colors.accentSoft)}
          showChevron
          onPress={() => router.push('/ayarlar/hakkinda')}
        />
        <Text variant="caption" tone="tertiary" style={{ paddingBottom: space.md }}>
          Uygulama kişisel takip amaçlıdır. Gösterilen bilgiler yatırım tavsiyesi değildir. Veriler
          yalnızca bu telefonda saklanır.
        </Text>
      </Group>
      <ResetSheet visible={resetOpen} onClose={() => setResetOpen(false)} />
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title={title} style={{ paddingHorizontal: space.xs }} />
      <Card padding={0} style={{ paddingHorizontal: space.lg }}>
        {children}
      </Card>
    </View>
  );
}
