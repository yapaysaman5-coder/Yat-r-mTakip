import {
  Archive,
  Database,
  Download,
  FileInput,
  FileSpreadsheet,
  RefreshCw,
  Share2,
  Sparkles,
  Trash2,
  Upload,
  type LucideIcon,
} from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { getDatabase } from '@/data/database';
import { lastOpenReport } from '@/data/db/openReport';
import { removeDemo, seedDemo } from '@/data/demo/seed';
import { usesMockPrices } from '@/data/market';
import {
  AUTO_KEEP,
  AUTO_PREFIX,
  SAFETY_PREFIX,
  type StoredBackup,
} from '@/data/service/autoBackup';
import {
  parseBackup,
  type BackupError,
  type BackupFile,
  type BackupSummary,
} from '@/data/service/backup';
import { dataStats, wipeAll, type DataStats } from '@/data/service/maintenance';
import { csvFileName, transactionsCsv } from '@/data/view/csv';
import { phoneBackupStore, pickBackupFile, shareBackupFile } from '@/lib/backupFile';
import { useAlerts } from '@/state/alerts';
import {
  autoBackupNow,
  readStoredBackup,
  restoreBackup,
  shareBackup,
  storedBackups,
} from '@/state/backup';
import { usePortfolioStore } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  Button,
  Card,
  IconButton,
  IconWell,
  ListRow,
  Screen,
  SectionHeader,
  Sheet,
  StackHeader,
  Text,
  toast,
  Toggle,
} from '@/ui';
import { formatDate, formatDateTime, formatNumber } from '@/utils/format';

const BACKUP_ERRORS: Record<BackupError, string> = {
  NOT_JSON: 'Bu dosya bir yedek dosyası değil (okunamadı).',
  NOT_A_BACKUP: 'Bu dosya Yatırım Takip yedeği değil.',
  NEWER_VERSION: 'Yedek, uygulamanın daha yeni bir sürümüyle alınmış. Önce uygulamayı güncelle.',
  MALFORMED: 'Yedek dosyası bozuk görünüyor; hiçbir şey değiştirilmedi.',
  INVALID_RECORDS: 'Yedekte geçersiz bir kayıt var; hiçbir şey değiştirilmedi.',
  INCONSISTENT:
    'Yedekteki kayıtlar tutarsız (eldekinden fazla satış gibi); hiçbir şey değiştirilmedi.',
};

export default function DataScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const portfolios = usePortfolioStore((s) => s.portfolios);
  const view = usePortfolioStore((s) => s.view);
  const loadMs = usePortfolioStore((s) => s.loadMs);
  const reload = usePortfolioStore((s) => s.reload);
  const [stats, setStats] = useState<DataStats | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [restore, setRestore] = useState<{ backup: BackupFile; summary: BackupSummary } | null>(
    null,
  );
  const [wipeStep, setWipeStep] = useState(false);
  const [stored, setStored] = useState<StoredBackup[] | null>(null);
  const autoBackup = useSettings((s) => s.autoBackup);
  const autoBackupAt = useSettings((s) => s.autoBackupAt);
  const externalBackupAt = useSettings((s) => s.externalBackupAt);
  const demo = portfolios.find((p) => p.kind === 'demo');
  const opened = lastOpenReport();
  const onPhone = !usesMockPrices();

  // The files on the phone, read again after each backup.
  useEffect(() => {
    let alive = true;
    storedBackups()
      .then((list) => {
        if (alive) setStored(list);
      })
      .catch(() => {
        if (alive) setStored([]);
      });
    return () => {
      alive = false;
    };
  }, [autoBackupAt, portfolios]);

  // Counts refresh whenever the portfolio list changes (restore, example, wipe).
  useEffect(() => {
    let alive = true;
    getDatabase()
      .then(dataStats)
      .then((s) => {
        if (alive) setStats(s);
      });
    return () => {
      alive = false;
    };
  }, [portfolios]);

  const run = async (key: string, task: () => Promise<void>) => {
    if (busy) return;
    setBusy(key);
    try {
      await task();
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : String(e), tone: 'danger' });
    } finally {
      setBusy(null);
    }
  };

  const onExport = () => run('export', shareBackup);

  const onAutoNow = () =>
    run('auto', async () => {
      const written = await autoBackupNow({ force: true });
      toast.show(
        written
          ? { message: 'Yedek telefona kaydedildi', tone: 'success' }
          : { message: 'Henüz yedeklenecek kendi kaydın yok' },
      );
    });

  const onStored = (b: StoredBackup, action: 'restore' | 'share') =>
    run(`stored-${b.name}`, async () => {
      if (action === 'share') {
        await shareBackupFile(b.name, await phoneBackupStore.read(b.name));
        useSettings.getState().setExternalBackupAt(new Date().toISOString());
        return;
      }
      const parsed = await readStoredBackup(b.name);
      if (!parsed.ok) {
        toast.show({ message: BACKUP_ERRORS[parsed.error], tone: 'danger' });
        return;
      }
      setRestore({ backup: parsed.backup, summary: parsed.summary });
    });

  const onCsv = () =>
    run('csv', async () => {
      if (!view) return;
      await shareBackupFile(csvFileName(view), transactionsCsv(view), {
        mimeType: 'text/csv',
        title: 'İşlemleri kaydet veya gönder',
        uti: 'public.comma-separated-values-text',
      });
    });

  const onPick = () =>
    run('import', async () => {
      const picked = await pickBackupFile();
      if (!picked) return;
      const parsed = parseBackup(picked.text);
      if (!parsed.ok) {
        toast.show({ message: BACKUP_ERRORS[parsed.error], tone: 'danger' });
        return;
      }
      setRestore({ backup: parsed.backup, summary: parsed.summary });
    });

  const onRestore = () =>
    run('restore', async () => {
      if (!restore) return;
      await restoreBackup(restore.backup);
      setRestore(null);
      toast.show({ message: 'Yedek geri yüklendi', tone: 'success' });
    });

  const onDemo = (action: 'add' | 'remove') =>
    run(`demo-${action}`, async () => {
      const db = await getDatabase();
      if (action === 'add') await seedDemo(db, { now: new Date() });
      else await removeDemo(db);
      await reload();
      toast.show({
        message:
          action === 'add'
            ? 'Örnek portföy bugüne göre yeniden oluşturuldu'
            : 'Örnek portföy kaldırıldı',
        tone: 'success',
      });
    });

  const onWipe = () =>
    run('wipe', async () => {
      await wipeAll(await getDatabase());
      useSettings.getState().setActivePortfolioId(null);
      setWipeStep(false);
      await reload();
      await useAlerts.getState().reload();
      toast.show({ message: 'Kayıtlar silindi' });
    });

  const icon = (Icon: LucideIcon, color: string, bg: string) => (
    <IconWell background={bg} size={34}>
      <Icon size={17} color={color} strokeWidth={2.4} />
    </IconWell>
  );

  return (
    <Screen header={<StackHeader title="Veri ve Yedekleme" />}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          {icon(Database, colors.accent, colors.accentSoft)}
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Veriler bu telefonda</Text>
            <Text variant="caption" tone="secondary">
              {encryptionText(opened)}
            </Text>
          </View>
        </View>
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.lg }}>
          <Stat label="Portföy" value={stats ? String(stats.portfolios) : '…'} />
          <Stat label="Kayıt" value={stats ? formatNumber(stats.transactions) : '…'} />
          <Stat label="Günlük fiyat" value={stats ? formatNumber(stats.closes) : '…'} />
          <Stat label="Açılış hesabı" value={`${formatNumber(loadMs)} ms`} />
        </View>
        <Text variant="caption" tone="tertiary" style={{ marginTop: space.md }}>
          Veritabanı şeması: sürüm {stats?.schemaVersion ?? '…'} · Uygulama güncellense de veriler
          korunur.
        </Text>
      </Card>

      <Group title="YEDEKLEME">
        <ListRow
          title="Yedeği dışa aktar"
          subtitle={`Tek dosya (JSON): Drive’a, e-postaya veya dosyalara kaydet${
            externalBackupAt ? ` · son: ${formatDate(externalBackupAt)}` : ''
          }`}
          leading={icon(Upload, colors.accent, colors.accentSoft)}
          showChevron
          onPress={onExport}
        />
        <ListRow
          title="İşlemleri CSV olarak dışa aktar"
          subtitle={`${view?.portfolio.name ?? 'Portföy'}: tüm kayıtlar, Excel ve Google E-Tablolar için`}
          leading={icon(FileSpreadsheet, colors.up, colors.upSoft)}
          showChevron
          onPress={onCsv}
        />
        <ListRow
          title="İşlemleri içe aktar"
          subtitle="Excel (.xlsx) veya CSV dosyasından topluca ekle; hazır şablonla"
          leading={icon(FileInput, colors.up, colors.upSoft)}
          showChevron
          onPress={() => router.push('/ice-aktar')}
        />
        <ListRow
          title="Yedekten geri yükle"
          subtitle="Önce dosya kontrol edilir, sonra onayınla tüm veriler değişir"
          leading={icon(Download, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={onPick}
        />
      </Group>

      {onPhone ? (
        <Group title="OTOMATİK YEDEK">
          <ListRow
            title="Haftada bir telefona yedekle"
            subtitle={
              autoBackupAt
                ? `Son: ${formatDate(autoBackupAt)} · son ${AUTO_KEEP} hafta saklanır`
                : `Son ${AUTO_KEEP} hafta saklanır`
            }
            leading={icon(Archive, colors.accent, colors.accentSoft)}
            trailing={
              <Toggle
                value={autoBackup}
                onValueChange={(v) => useSettings.getState().setAutoBackup(v)}
                accessibilityLabel="Haftalık otomatik yedek"
              />
            }
          />
          <ListRow
            title="Şimdi telefona yedekle"
            subtitle="Haftayı beklemeden telefona bir kopya kaydet"
            leading={icon(Download, colors.accent2, colors.accent2Soft)}
            showChevron
            onPress={onAutoNow}
          />
          {(stored ?? []).map((b) => (
            <ListRow
              key={b.name}
              title={storedTitle(b)}
              subtitle={
                (b.name.startsWith(AUTO_PREFIX)
                  ? 'Otomatik · '
                  : b.name.startsWith(SAFETY_PREFIX)
                    ? 'Geri yüklemeden önce · '
                    : '') +
                (b.summary
                  ? `${formatNumber(b.summary.transactions)} kayıt`
                  : 'okunamadı, geri yüklenemez')
              }
              leading={icon(Database, colors.textSecondary, colors.neutralSoft)}
              trailing={
                <View style={{ flexDirection: 'row', gap: space.xs }}>
                  <IconButton
                    icon={Share2}
                    accessibilityLabel="Yedek dosyasını paylaş"
                    onPress={() => onStored(b, 'share')}
                  />
                  {b.summary ? (
                    <Button
                      label="Geri yükle"
                      size="sm"
                      variant="secondary"
                      onPress={() => onStored(b, 'restore')}
                    />
                  ) : null}
                </View>
              }
            />
          ))}
          <Text variant="caption" tone="tertiary" style={{ paddingVertical: space.md }}>
            Telefonun Google yedeği açıksa (Android Ayarlar › Google › Yedekleme) bu dosyalar da
            yedeklenir; yeni telefonda uygulamayı kurunca geri gelir ve hoş geldin ekranında
            sunulur. Şifreli veritabanı ve anahtarı Google yedeğine girmez. Yine de ayda bir yedeği
            telefon dışına (Drive, e-posta) almak en sağlamıdır.
          </Text>
        </Group>
      ) : null}

      <Group title="ÖRNEK PORTFÖY">
        {demo ? (
          <>
            <ListRow
              title="Örneği bugüne taşı"
              subtitle="Kurgusal geçmiş bugün bitecek şekilde yeniden oluşturulur"
              leading={icon(RefreshCw, colors.accent2, colors.accent2Soft)}
              showChevron
              onPress={() => onDemo('add')}
            />
            <ListRow
              title="Örnek portföyü kaldır"
              subtitle="Kendi portföylerine dokunulmaz"
              leading={icon(Trash2, colors.textSecondary, colors.neutralSoft)}
              showChevron
              onPress={() => onDemo('remove')}
            />
          </>
        ) : (
          <ListRow
            title="Örnek portföy ekle"
            subtitle="Uygulamayı kurgusal bir geçmişle keşfet"
            leading={icon(Sparkles, colors.accent2, colors.accent2Soft)}
            showChevron
            onPress={() => onDemo('add')}
          />
        )}
      </Group>

      <Group title="TEHLİKELİ BÖLGE">
        <ListRow
          title="Kayıtları sil"
          subtitle="Portföyler, kayıtlar ve fiyatlar silinir; ayarlar ve planlar kalır"
          leading={icon(Trash2, colors.down, colors.downSoft)}
          showChevron
          onPress={() => setWipeStep(true)}
        />
      </Group>

      <Sheet
        visible={!!restore}
        onClose={() => setRestore(null)}
        title="Yedekten geri yükle"
        subtitle="Bu telefondaki tüm portföyler ve kayıtlar, yedektekilerle değişecek.">
        {restore ? (
          <View style={{ gap: space.lg }}>
            <View
              style={{
                backgroundColor: colors.surfaceAlt,
                borderRadius: radius.lg,
                padding: space.lg,
                gap: space.sm,
              }}>
              <Line
                label="Yedek tarihi"
                value={
                  restore.summary.exportedAt ? formatDateTime(restore.summary.exportedAt) : '—'
                }
              />
              <Line label="Portföy" value={String(restore.summary.portfolios)} />
              <Line label="Kayıt" value={formatNumber(restore.summary.transactions)} />
              <Line label="Varlık" value={formatNumber(restore.summary.assets)} />
            </View>
            <Text variant="footnote" tone="secondary">
              Dosya kontrol edildi: biçimi doğru, kayıtları tutarlı. Fiyat geçmişi yedekte tutulmaz;
              internet bağlantısıyla yeniden indirilir.
            </Text>
            <Button
              label="Geri Yükle"
              onPress={onRestore}
              disabled={busy === 'restore'}
              fullWidth
            />
          </View>
        ) : null}
      </Sheet>

      <Sheet
        visible={wipeStep}
        onClose={() => setWipeStep(false)}
        title="Kayıtlar silinsin mi?"
        subtitle="Bu işlem geri alınamaz. Ayarlar, tema ve planlar kalır. Uygulamayı tamamen ilk haline döndürmek için: Ayarlar › Her şeyi sıfırla.">
        <View style={{ gap: space.sm }}>
          <Button label="Önce yedeği dışa aktar" variant="secondary" onPress={onExport} fullWidth />
          <Button
            label="Evet, hepsini sil"
            variant="danger"
            onPress={onWipe}
            disabled={busy === 'wipe'}
            fullWidth
          />
        </View>
      </Sheet>
    </Screen>
  );
}

function encryptionText(r: ReturnType<typeof lastOpenReport>): string {
  switch (r?.state) {
    case 'encrypted':
    case 'new':
    case 'migrated':
      return 'Hesap ya da sunucu yok. Kayıtlar AES-256 ile şifreli; anahtarı telefonun güvenli kasasında.';
    case 'plain':
      return 'Hesap ya da sunucu yok. Şifrelemeye geçiş bu açılışta olmadı; bir sonraki açılışta yeniden denenecek.';
    case 'unreadable':
      return 'Önceki kayıtlar okunamadı (şifre anahtarı yok); dosyası silinmedi. Aşağıdaki yedeklerden geri yükleyebilirsin.';
    default:
      return 'Hesap ya da sunucu yok. Bu önizlemede kayıtlar tarayıcıda tutulur.';
  }
}

function storedTitle(b: StoredBackup): string {
  const day = /(\d{4}-\d{2}-\d{2})/.exec(b.name)?.[1];
  if (b.summary?.exportedAt) return formatDateTime(b.summary.exportedAt);
  return day ? formatDate(day) : b.name;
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

function Stat({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flexBasis: '47%',
        flexGrow: 1,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        gap: 2,
      }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="numM">{value}</Text>
    </View>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text variant="subhead" tone="secondary">
        {label}
      </Text>
      <Text variant="numM">{value}</Text>
    </View>
  );
}
