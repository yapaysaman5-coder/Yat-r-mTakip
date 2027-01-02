import { FileSpreadsheet, ReceiptText } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { taxReportCsv } from '@/data/view/taxCsv';
import { TAX_YEARS, type TaxDividend, type TaxReport, type TaxSale } from '@/domain';
import { shareBackupFile } from '@/lib/backupFile';
import { useTaxReport } from '@/state/taxReport';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, space } from '@/theme/tokens';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Money,
  Screen,
  SectionHeader,
  StackHeader,
  Text,
  toast,
} from '@/ui';
import { formatDate, formatPercent } from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

const day = (d: string) => formatDate(`${d}T12:00:00Z`);
function useLira() {
  const { formatMoney } = useAmounts();
  return (n: number | null) => (n === null ? '—' : formatMoney(n));
}
const rate = (n: number | null) =>
  n === null ? 'kur yok' : `kur ${n.toFixed(4).replace('.', ',')}`;

/**
 * Vergi raporu (docs/01-PROJE-DOKUMANI.md §6.27): the year's foreign share gains (FIFO, the
 * Central Bank's buying rate, Yİ-ÜFE indexation) and foreign dividends, to prepare the
 * return with an accountant. Nothing here is filed anywhere.
 */
export default function TaxScreen() {
  const [picked, setPicked] = useState<number | null>(null);
  const tax = useTaxReport(picked);
  const { report, year, years, today } = tax;
  const symbolOf = (id: string) => tax.records?.assets.get(id)?.symbol ?? id;

  const share = async () => {
    if (!report) return;
    try {
      await shareBackupFile(`vergi-raporu-${report.year}.csv`, taxReportCsv(report, symbolOf), {
        mimeType: 'text/csv',
        title: 'Vergi raporunu kaydet veya gönder',
        uti: 'public.comma-separated-values-text',
      });
    } catch {
      toast.show({ message: 'Dosya paylaşılamadı', tone: 'danger' });
    }
  };

  return (
    <Screen header={<StackHeader title="Vergi Raporu" />}>
      <Text variant="footnote" tone="secondary">
        ABD borsasındaki hisse satışların ve temettülerin için yıllık gelir vergisi hazırlığı. Bu
        bir beyanname değildir; vermeden önce mali müşavirine teyit ettir.
      </Text>

      {years.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -GUTTER }}
          contentContainerStyle={{ gap: space.sm, paddingHorizontal: GUTTER }}>
          {years.map((y) => (
            <Chip key={y} label={String(y)} selected={y === year} onPress={() => setPicked(y)} />
          ))}
        </ScrollView>
      ) : null}

      {tax.records && years.length === 0 ? (
        <EmptyState
          icon={ReceiptText}
          title="Raporlanacak kayıt yok"
          message="ABD hissesi sattığında veya temettü kaydettiğinde yılın vergi hesabı burada çıkar. Örnek portföy rapora girmez."
        />
      ) : !report ? (
        <Card>
          <Text variant="callout" tone="secondary">
            {tax.progress && tax.progress.total > 0
              ? `Merkez Bankası kurları alınıyor… ${tax.progress.done}/${tax.progress.total}`
              : 'Hazırlanıyor…'}
          </Text>
        </Card>
      ) : (
        <>
          {tax.preview ? (
            <Text variant="caption" tone="secondary">
              Web önizlemesi: kurlar örnektir, gerçek değildir.
            </Text>
          ) : null}
          {tax.failed.length > 0 ? (
            <Card style={{ gap: space.sm }}>
              <Text variant="callout">
                {tax.failed.length} günün resmî kuru alınamadı; toplamlar hesaplanmadı.
              </Text>
              <Button label="Tekrar dene" variant="secondary" size="sm" onPress={tax.retry} />
            </Card>
          ) : null}

          {report.missingPpi.length > 0 ? (
            <Card style={{ gap: space.sm }}>
              <Text variant="callout">
                Yİ-ÜFE endeksi eksik ({report.missingPpi.join(', ')}): endeksleme yapılamadığı için
                toplamlar hesaplanmadı. Henüz açıklanmamış bir ay ise açıklanınca hesaplanır.
              </Text>
              <Button label="Tekrar dene" variant="secondary" size="sm" onPress={tax.retry} />
            </Card>
          ) : null}

          <Summary report={report} unfinished={report.year >= Number(today.slice(0, 4))} />

          {report.sales.length > 0 ? (
            <>
              <SectionHeader title="SATIŞLAR" />
              {report.sales.map((s, i) => (
                <SaleCard key={i} sale={s} symbol={symbolOf(s.assetId)} />
              ))}
            </>
          ) : null}

          {report.dividends.length > 0 ? (
            <>
              <SectionHeader title="TEMETTÜLER" />
              <Card style={{ gap: space.md }}>
                {report.dividends.map((d, i) => (
                  <DividendLine key={i} dividend={d} symbol={symbolOf(d.assetId)} />
                ))}
              </Card>
              {report.dividends.some((d) => d.withheld === 0) ? (
                <Text variant="caption" tone="secondary">
                  Kesilen vergisi yazılmamış temettü var. ABD genelde temettüden vergi keser; aracı
                  kurum ekstrene bakıp kaydı düzenlersen mahsup edilebilir.
                </Text>
              ) : null}
              <Text variant="caption" tone="tertiary">
                Vergide temettünün tarihi, paranın hesabına geçtiği gündür. Öneriden
                kaydettiklerinde hak kullanım günü yazılı olabilir; öyleyse kaydı düzenle.
              </Text>
            </>
          ) : null}

          <Button
            label="CSV olarak paylaş"
            icon={FileSpreadsheet}
            variant="secondary"
            fullWidth
            onPress={share}
          />
        </>
      )}

      <Rules year={year} />
    </Screen>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant={strong ? 'numM' : 'numS'}>{value}</Text>
    </View>
  );
}

function Note({ children }: { children: ReactNode }) {
  return (
    <Text variant="caption" tone="tertiary">
      {children}
    </Text>
  );
}

function Summary({ report, unfinished }: { report: TaxReport; unfinished: boolean }) {
  const { formatMoney } = useAmounts();
  const lira = useLira();
  const { year, threshold, estimate } = report;
  const belowThreshold =
    threshold !== null && report.dividendsTRY !== null && report.declaredDividendsTRY === 0;
  return (
    <Card style={{ gap: space.sm }}>
      <Text variant="overline" tone="secondary">
        {`${year} · BEYAN EDİLECEK TUTAR`}
      </Text>
      {report.declaredTRY === null ? (
        <Text variant="numXL">—</Text>
      ) : (
        <Money value={report.declaredTRY} variant="numXL" />
      )}
      <Line label="Hisse satış kazancı (zararlar düşülmüş)" value={lira(report.salesGainTRY)} />
      <Line label="Yurt dışı temettü (brüt)" value={lira(report.dividendsTRY)} />
      <Line label="Yurt dışında kesilen vergi" value={lira(report.withheldTRY)} />
      {belowThreshold && report.dividendsTRY! > 0 ? (
        <Note>
          {`Temettü toplamı ${formatMoney(threshold, { decimals: 0 })} sınırını aşmadığı için beyana girmedi. Stopajı kesilmemiş başka yurt dışı gelirin (faiz vb.) varsa sınıra o da eklenir.`}
        </Note>
      ) : null}
      {report.salesGainTRY !== null && report.salesGainTRY < 0 ? (
        <Note>Yılın satışları net zararda; satışlardan beyan edilecek tutar yok.</Note>
      ) : null}

      {estimate ? (
        <>
          <View style={{ height: space.xs }} />
          <Line label="Tahmini gelir vergisi" value={lira(estimate.tax)} />
          <Line label="Mahsup edilecek yurt dışı vergi" value={lira(estimate.credit)} />
          <Line label="Tahmini ödenecek" value={lira(estimate.due)} strong />
          <Note>
            Yalnız bu gelirleri beyan edeceğini varsayar; başka beyan gelirin varsa vergi daha
            yüksek çıkar. Damga vergisi hariç.
          </Note>
        </>
      ) : threshold === null ? (
        <Note>{`${year} yılının resmî sınır ve dilimleri uygulamada yok; vergi hesaplanmadı.`}</Note>
      ) : null}

      <Note>
        {unfinished
          ? `${year} yılı bitmedi: bugüne kadarki kayıtlar. Beyan dönemi Mart ${year + 1}.`
          : `Beyan dönemi 1–31 Mart ${year + 1}; vergi Mart ve Temmuz’da iki taksitte ödenir.`}
      </Note>
    </Card>
  );
}

function SaleCard({ sale: s, symbol }: { sale: TaxSale; symbol: string }) {
  const { formatQuantity } = useAmounts();
  const lira = useLira();
  const rise =
    s.increase === null ? 'endeks yok' : formatPercent(s.increase, { decimals: 1, sign: 'never' });
  return (
    <Card style={{ gap: space.xs }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {`${symbol} · ${formatQuantity(s.quantity)} adet`}
        </Text>
        {s.gainTRY === null ? (
          <Text variant="numM">—</Text>
        ) : (
          <Money value={s.gainTRY} variant="numM" sign="always" colorize />
        )}
      </View>
      <Line label={`Alış ${day(s.buyDay)} · ${rate(s.buyRate)}`} value={lira(s.costTRY)} />
      <Line label={`Satış ${day(s.sellDay)} · ${rate(s.sellRate)}`} value={lira(s.proceedsTRY)} />
      {s.feeTRY ? <Line label="Satış komisyonu" value={lira(s.feeTRY)} /> : null}
      <Line
        label={
          s.indexed
            ? `Endeksli maliyet (Yİ-ÜFE +${rise})`
            : s.increase === null
              ? 'Endeksleme: endeks henüz yok'
              : `Endeksleme yok (Yİ-ÜFE ${rise}, %10’un altında)`
        }
        value={s.indexed ? lira(s.indexedCostTRY) : ''}
      />
      {s.borderline ? (
        <Note>Artış %10 sınırına çok yakın: endeksi TÜİK rakamından müşavirinle kontrol et.</Note>
      ) : null}
      {s.lossFromIndexing ? (
        <Note>Endeksleme TL kazancı zarara çevirdi: bu satışı müşavirine sor.</Note>
      ) : null}
    </Card>
  );
}

function DividendLine({ dividend: d, symbol }: { dividend: TaxDividend; symbol: string }) {
  const { formatMoney } = useAmounts();
  const lira = useLira();
  const { colors } = useTheme();
  return (
    <View style={{ gap: 2, borderColor: colors.border }}>
      <Line label={`${symbol} · ${day(d.day)} · ${rate(d.rate)}`} value={lira(d.grossTRY)} />
      <Text variant="caption" tone="tertiary">
        {`Brüt ${formatMoney(d.gross, { currency: d.currency })}, kesilen ${formatMoney(d.withheld, { currency: d.currency })} (${lira(d.withheldTRY)})`}
      </Text>
    </View>
  );
}

function Rules({ year }: { year: number }) {
  const { formatMoney } = useAmounts();
  const withheld = TAX_YEARS[year]?.withheldThreshold;
  const rules = [
    'Kur: işlem gününde Merkez Bankası’nın açıkladığı döviz alış (tatilse önceki iş günü). GİB bunu yurt dışı faiz geliri için açıkça yazıyor; hisse satışı ve temettü için uygulamadaki kabuldür.',
    'Satılan adetler önce en eski alıştan düşülür (ilk giren ilk çıkar); her portföy ayrı hesap sayılır. GİB bu yöntemi stopaj hesabında zorunlu tutar; beyan için ayrı bir açıklama bulunamadı.',
    'Endeksleme: alıştan ve satıştan önceki ayların Yİ-ÜFE’si karşılaştırılır; artış %10 ve üzeriyse maliyet o oranda artırılır.',
    'Yurt dışı hisse satışında istisna veya alt sınır yoktur. Aynı yılın zararı kârdan düşülür.',
    'ABD’de kesilen temettü vergisini mahsup etmek için belge gerekir: apostilli IRS 1042-S yeterli sayılıyor (GİB özelgesi, 19.12.2025).',
    'Rapora girmeyenler: Borsa İstanbul hisse satışları (stopaj %0, beyanname yok), yatırım fonları, kripto, altın, döviz, sabit getiri.',
    withheld
      ? `Türk şirketlerinden aldığın temettü de ayrı kurala tabi: yarısı istisna, kalanı ${formatMoney(withheld, { decimals: 0 })} sınırını aşarsa beyan edilir.`
      : 'Türk şirketlerinden aldığın temettü ayrı kurala tabidir.',
  ];
  return (
    <Card variant="alt" style={{ gap: space.sm }}>
      <SectionHeader title="NASIL HESAPLANDI" />
      {rules.map((r) => (
        <Text key={r} variant="footnote" tone="secondary">
          {`• ${r}`}
        </Text>
      ))}
      <Note>
        Kaynaklar: GİB Diğer Kazanç ve İratlar Rehberi ve Menkul Sermaye İradı Rehberi (2026),
        özelge E-34566971-120-41183, 2026 gelir vergisi tarifesi, TCMB.
      </Note>
    </Card>
  );
}
