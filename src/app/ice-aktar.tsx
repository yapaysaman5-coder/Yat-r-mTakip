import { useRouter } from 'expo-router';
import { FileDown, FileUp } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { getDatabase } from '@/data/database';
import { parseImportTable } from '@/data/import/rows';
import { readTable, type ReadError } from '@/data/import/table';
import { TEMPLATE_FILE_NAME, templateCsv } from '@/data/import/template';
import { getMarketRouter } from '@/data/market';
import {
  planImport,
  runImport,
  selectRows,
  type ImportPlan,
  type PlannedRow,
} from '@/data/service/importTxns';
import { tr } from '@/i18n/tr';
import { pickImportFile, shareBackupFile } from '@/lib/backupFile';
import { currentEngine, usePortfolioStore } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  Button,
  Card,
  Chip,
  ListRow,
  Screen,
  SectionHeader,
  StackHeader,
  Text,
  toast,
  Toggle,
} from '@/ui';
import { formatDate, formatNumber } from '@/utils/format';

const READ_ERRORS: Record<ReadError | 'NO_HEADER', string> = {
  EMPTY: 'Dosya boş.',
  TOO_LARGE: 'Dosya 5 MB’den büyük. Yıllara bölüp ayrı ayrı aktar.',
  OLD_EXCEL: 'Eski Excel (.xls) okunamıyor. Excel’de “Farklı kaydet” ile .xlsx veya CSV yap.',
  NOT_A_TABLE: 'Bu dosya bir Excel (.xlsx) veya CSV tablosu değil.',
  NO_HEADER: 'Başlık satırı bulunamadı: en az “Tarih” ve “İşlem” sütunları olmalı. Şablonu kullan.',
};

const SHOWN = 40;

export default function ImportScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const portfolios = usePortfolioStore((s) => s.portfolios);
  const activeId = usePortfolioStore((s) => s.view?.portfolio.id);
  // A pension account keeps its records its own way; the example is not the person's.
  const targets = portfolios.filter((p) => p.kind === 'user' && !p.bes);
  const [chosen, setChosen] = useState<string | null>(null);
  const target = targets.find((p) => p.id === (chosen ?? activeId)) ?? targets[0];

  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<{ name: string; plan: ImportPlan; for: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState(false);
  const [done, setDone] = useState<{ ids: string[] } | null>(null);
  const plan = file && file.for === target?.id ? file.plan : null;
  const selection = useMemo(
    () =>
      plan ? selectRows(plan, { includeDuplicates: duplicates, engine: currentEngine() }) : null,
    [plan, duplicates],
  );

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const onTemplate = () =>
    run(() =>
      shareBackupFile(TEMPLATE_FILE_NAME, templateCsv(), {
        mimeType: 'text/csv',
        title: 'Şablonu kaydet veya gönder',
        uti: 'public.comma-separated-values-text',
      }),
    );

  const onPick = () =>
    run(async () => {
      if (!target) return;
      const picked = await pickImportFile();
      if (!picked) return;
      setError(null);
      setDone(null);
      setFile(null);
      setDuplicates(false);
      const table = readTable(picked.bytes);
      if (!table.ok) return setError(READ_ERRORS[table.error]);
      const parsed = parseImportTable(table.sheets);
      if (!parsed.ok) return setError(READ_ERRORS[parsed.error]);
      const next = await planImport(await getDatabase(), getMarketRouter(), target.id, parsed);
      setFile({ name: picked.name, plan: next, for: target.id });
    });

  const onImport = () =>
    run(async () => {
      if (!target || !selection?.accepted.length) return;
      const result = await runImport(
        await getDatabase(),
        target.id,
        selection.accepted,
        currentEngine(),
      );
      if (!result.ok) return setError('Kayıtlar eklenemedi. Dosyayı yeniden seçip dene.');
      // Show the portfolio the records went into.
      await usePortfolioStore.getState().select(target.id);
      setFile(null);
      setDone({ ids: result.txns.map((t) => t.id) });
    });

  const onUndo = () =>
    run(async () => {
      if (!done) return;
      const res = await usePortfolioStore.getState().removeMany(done.ids);
      if (!res.ok) {
        toast.show({
          message: 'Geri alınamadı: sonradan eklenen kayıtlar bunlara dayanıyor',
          tone: 'danger',
        });
        return;
      }
      setDone(null);
      toast.show({ message: 'İçe aktarma geri alındı' });
    });

  const problems =
    plan && selection ? [...plan.errors, ...selection.errors].sort((a, b) => a.line - b.line) : [];
  const duplicateCount = plan?.rows.filter((r) => r.duplicate).length ?? 0;

  return (
    <Screen header={<StackHeader title="İçe Aktar" />}>
      <Card style={{ gap: space.md }}>
        <Text variant="footnote" tone="secondary">
          Excel (.xlsx) veya CSV dosyasındaki işlemlerini topluca ekle. Şablonu doldur ya da sütun
          başlıkları “Tarih, İşlem, Varlık, Adet, Fiyat” olan kendi tablonu seç. Uygulamanın CSV
          dışa aktarımı da aynen okunur. Eklemeden önce ne ekleneceğini görürsün.
        </Text>
        <Button
          label="Şablonu kaydet"
          icon={FileDown}
          variant="secondary"
          onPress={onTemplate}
          fullWidth
        />
        <Text variant="caption" tone="tertiary">
          İşlem: Alış, Satış, Para Yatırma, Para Çekme, Temettü, Hesap Ücreti, Bedelsiz. Piyasa:
          BIST, ABD, Kripto, Fon, Döviz, Altın. Temettü ve para satırlarında “Tutar”, bedelsizde
          “Oran” (%100 için 2) yazılır. Yabancı varlıkta kur boşsa o günün kuru alınır.
        </Text>
      </Card>

      {targets.length > 1 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {targets.map((p) => (
            <Chip
              key={p.id}
              label={p.name}
              selected={p.id === target?.id}
              onPress={() => {
                setChosen(p.id);
                setDone(null);
              }}
            />
          ))}
        </View>
      ) : null}

      <Button
        label={busy ? 'Okunuyor…' : 'Dosya seç'}
        icon={FileUp}
        onPress={onPick}
        disabled={busy || !target}
        fullWidth
      />
      {file && file.for !== target?.id ? (
        <Text variant="footnote" tone="secondary">
          Portföy değişti; dosyayı yeniden seç.
        </Text>
      ) : null}
      {error ? (
        <Text variant="footnote" style={{ color: colors.down }}>
          {error}
        </Text>
      ) : null}

      {done ? (
        <Card style={{ gap: space.md }}>
          <Text variant="bodyStrong">{formatNumber(done.ids.length)} kayıt eklendi</Text>
          <Text variant="caption" tone="secondary">
            Fiyatlar birazdan iner. Sonuç beklediğin gibi değilse tümünü geri alabilirsin (bu
            sayfadan çıkmadan).
          </Text>
          <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
            <Button label="Geri al" variant="ghost" onPress={onUndo} />
            <Button
              label="Portföye dön"
              variant="secondary"
              onPress={() => router.dismissTo('/')}
            />
          </View>
        </Card>
      ) : null}

      {plan && selection ? (
        <>
          <Card style={{ gap: space.sm }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {file?.name}
            </Text>
            <Text variant="footnote" tone="secondary">
              {summaryOf(selection.accepted)}
            </Text>
            {plan.examples ? (
              <Text variant="caption" tone="tertiary">
                {plan.examples} örnek satır atlandı.
              </Text>
            ) : null}
            {plan.automatic ? (
              <Text variant="caption" tone="tertiary">
                {plan.automatic} otomatik kayıt atlandı (uygulama kendisi üretir).
              </Text>
            ) : null}
            {plan.unverified.length ? (
              <Text variant="caption" style={{ color: colors.warning }}>
                Listede olmayan sembol: {plan.unverified.join(', ')}. Yazımını kontrol et; fiyatı
                bulunamayabilir.
              </Text>
            ) : null}
            {duplicateCount ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
                  {duplicateCount} satır portföyde zaten var. Yine de ekle:
                </Text>
                <Toggle
                  value={duplicates}
                  onValueChange={setDuplicates}
                  accessibilityLabel="Zaten kayıtlı satırları da ekle"
                />
              </View>
            ) : null}
          </Card>

          {problems.length ? (
            <View
              style={{
                gap: space.xs,
                padding: space.md,
                borderRadius: radius.md,
                backgroundColor: colors.warningSoft,
              }}>
              <Text variant="footnote">{problems.length} satır eklenmeyecek</Text>
              {problems.slice(0, SHOWN).map((p, i) => (
                <Text key={`${p.line}-${i}`} variant="caption" tone="secondary">
                  {p.line ? `${p.line}. satır: ` : ''}
                  {p.message}
                </Text>
              ))}
              {problems.length > SHOWN ? (
                <Text variant="caption" tone="tertiary">
                  … ve {problems.length - SHOWN} satır daha
                </Text>
              ) : null}
            </View>
          ) : null}

          <Button
            label={
              selection.accepted.length
                ? `${formatNumber(selection.accepted.length)} kaydı ekle`
                : 'Eklenecek kayıt yok'
            }
            onPress={onImport}
            disabled={busy || !selection.accepted.length}
            fullWidth
          />

          {selection.accepted.length ? (
            <View style={{ gap: space.sm }}>
              <SectionHeader title="EKLENECEKLER" style={{ paddingHorizontal: space.xs }} />
              <Card padding={0} style={{ paddingHorizontal: space.lg }}>
                {selection.accepted.slice(0, SHOWN).map((r) => (
                  <ListRow key={r.txn.id} title={titleOf(r)} subtitle={detailOf(r)} />
                ))}
                {selection.accepted.length > SHOWN ? (
                  <Text variant="caption" tone="tertiary" style={{ paddingVertical: space.md }}>
                    … ve {selection.accepted.length - SHOWN} kayıt daha
                  </Text>
                ) : null}
              </Card>
            </View>
          ) : null}
        </>
      ) : null}
    </Screen>
  );
}

function summaryOf(rows: readonly PlannedRow[]): string {
  if (!rows.length) return 'Eklenebilecek satır yok.';
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(tr.txn[r.txn.type], (counts.get(tr.txn[r.txn.type]) ?? 0) + 1);
  const times = rows.map((r) => r.txn.ts).sort();
  return `${[...counts].map(([name, n]) => `${n} ${name}`).join(' · ')} — ${formatDate(
    times[0],
  )} – ${formatDate(times[times.length - 1])}`;
}

const titleOf = (r: PlannedRow) =>
  `${formatDate(r.txn.ts)} · ${tr.txn[r.txn.type]}${r.asset ? ` · ${r.asset.symbol}` : ''}`;

/** The figures as they will be written, so a misread number shows before it is added. */
function detailOf({ txn, asset }: PlannedRow): string {
  const n = (v: string | undefined) => formatNumberExact(v);
  const ccy = asset && asset.currency !== 'TRY' ? ` ${asset.currency}` : ' TL';
  const rate = asset && asset.currency !== 'TRY' ? ` · kur ${n(txn.fxRate)}` : '';
  switch (txn.type) {
    case 'BUY':
    case 'SELL':
      return `${n(txn.quantity)} adet × ${n(txn.price)}${ccy} · komisyon ${n(txn.fee)}${rate}`;
    case 'DIVIDEND':
      return `brüt ${n(txn.amount)}${ccy} · stopaj ${n(txn.tax)}${rate}`;
    case 'SPLIT':
      return `oran ×${n(txn.splitRatio)}`;
    default:
      return `${n(txn.amount)} TL`;
  }
}

function formatNumberExact(v: string | undefined): string {
  return Number(v ?? 0).toLocaleString('tr-TR', { maximumFractionDigits: 8 });
}
