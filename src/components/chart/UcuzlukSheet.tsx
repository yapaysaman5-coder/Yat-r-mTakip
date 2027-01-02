/**
 * Ucuzluk's "Neden?" page: the week's level and what it has meant, the 20 similar past
 * situations it was read from, how the system was tested, and what it is not.
 * docs/arastirma/ucuzluk/05-tasarim.md · 05-gosterge.md.
 */
import { View } from 'react-native';

import { CUTS, LEVEL_NAMES } from '@/science/ucuzluk';
import { levelOf, type WeekAnswer } from '@/science/ucuzluk/model';
import type { Pool } from '@/science/ucuzluk/pool';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Sheet, Text } from '@/ui';
import { formatDate, formatMonthYear, formatPercent, withPossessive } from '@/utils/format';

import type { Ucuzluk } from './useUcuzluk';

const MS_DAY = 86_400_000;
const pct = (r: number, sign = false) =>
  Number.isFinite(r) ? formatPercent(r, { decimals: 0, sign: sign ? 'always' : 'auto' }) : '—';
const dec = (v: number) => v.toFixed(2).replace('.', ',');
/** A log measure as a plain change: log(p ÷ q) → p ÷ q − 1. */
const change = (log: number) => Math.exp(log) - 1;

/** The answer for the week holding `day` (the latest one at or before it, within a week). */
export function answerFor(answers: readonly WeekAnswer[], day: number | null): WeekAnswer | null {
  if (!answers.length) return null;
  if (day === null) return answers[answers.length - 1];
  let lo = 0;
  let hi = answers.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (answers[mid].day <= day) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found >= 0 && day - answers[found].day < 7 ? answers[found] : null;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="overline" tone="secondary">
        {title.toLocaleUpperCase('tr-TR')}
      </Text>
      {children}
    </View>
  );
}

function Row({ cells, strong }: { cells: string[]; strong?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm, paddingVertical: 3 }}>
      {cells.map((c, i) => (
        <Text
          key={i}
          variant={strong ? 'subhead' : 'footnote'}
          tone={strong ? 'primary' : 'secondary'}
          style={{ flex: i === 0 ? 1.3 : 1, textAlign: i === 0 ? 'left' : 'right' }}>
          {c}
        </Text>
      ))}
    </View>
  );
}

function Measures({ raw }: { raw: readonly number[] }) {
  return (
    <Text variant="footnote" tone="secondary">
      {`Son 1 yılın ${withPossessive(pct(raw[0]))} bundan düşük · 2 yıllık ortalamaya göre ${pct(change(raw[1]), true)} · zirvenin ${pct(change(raw[2]))} altında · 1 yılda ${pct(change(raw[3]), true)}`}
    </Text>
  );
}

function Neighbours({ pool, picks }: { pool: Pool; picks: readonly number[] }) {
  const { colors } = useTheme();
  const dips = picks.filter((r) => pool.y[r] === 1).length;
  return (
    <Section title={`Benzer ${picks.length} geçmiş durum`}>
      <Text variant="footnote" tone="secondary">
        {`Bu haftaya en çok benzeyen, birbirinden en az 60 gün uzak ${picks.length} geçmiş hafta. ${dips} tanesi sonradan dip çıktı. Model bu sayıyı havuzun genel dip oranıyla biraz yumuşatır.`}
      </Text>
      {picks.map((r) => (
        <View
          key={r}
          style={{
            paddingVertical: space.xs,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            gap: 2,
          }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="subhead">
              {`${pool.assets[pool.asset[r]]} · ${formatMonthYear(pool.day[r] * MS_DAY)}`}
            </Text>
            <Text variant="subhead" tone={pool.y[r] === 1 ? 'accent' : 'tertiary'}>
              {pool.y[r] === 1 ? 'dip çıktı' : 'dip çıkmadı'}
            </Text>
          </View>
          <Measures raw={[pool.raw[0][r], pool.raw[1][r], pool.raw[2][r], pool.raw[3][r]]} />
        </View>
      ))}
    </Section>
  );
}

export function UcuzlukSheet({
  visible,
  onClose,
  ucuzluk,
  day,
  name,
}: {
  visible: boolean;
  onClose: () => void;
  ucuzluk: Ucuzluk;
  /** The chart's point (days since 1970), or null for the latest week. */
  day: number | null;
  name: string;
}) {
  const { colors } = useTheme();
  const { support, pool, series, status } = ucuzluk;
  const answer = answerFor(ucuzluk.answers, day);
  const answered = answer && Number.isFinite(answer.p) ? answer : null;
  const level = answered ? levelOf(answered.p, CUTS) : -1;
  const own = answer && series ? series.measures.raw.map((r) => r[answer.index]) : null;
  // A week's outcome is known two years later: is the series' last day that far yet?
  const last = series ? series.prices.days[series.prices.days.length - 1] : null;
  const recent = answer && last !== null ? last - answer.day < 730 : false;

  let body: React.ReactNode;
  if (!support.ok) {
    body = (
      <>
        <Text variant="title2">Yeterli bilgi yok</Text>
        <Text variant="footnote" tone="secondary">
          {support.reason}
        </Text>
        <Text variant="footnote" tone="secondary">
          Ucuzluk yalnızca sınavı geçtiği yerde gösterilir: BIST hisseleri ve endeksleri (dolar
          bazında), ABD hisseleri ve endeksleri.
        </Text>
      </>
    );
  } else if (status === 'noRate') {
    body = (
      <Text variant="footnote" tone="secondary">
        BIST dolar bazında hesaplanır; dolar kuru geçmişi alınamadı. İnternet bağlantısıyla yeniden
        denenir.
      </Text>
    );
  } else if (!answer) {
    body = (
      <Text variant="footnote" tone="secondary">
        {status === 'ready'
          ? 'Bu hafta için cevap yok: varlığın en az 2 yıllık geçmişi ve havuzda yeterince bilinen dönem gerekir.'
          : 'Hesaplanıyor… Son haftalar önce gelir.'}
      </Text>
    );
  } else {
    const row = level >= 0 && pool ? pool.levels[level] : null;
    body = (
      <>
        <View
          style={{
            backgroundColor: colors.surfaceAlt,
            borderRadius: radius.md,
            padding: space.md,
            gap: space.xs,
          }}>
          <Text variant="caption" tone="secondary">
            {`${formatDate(answer.day * MS_DAY)} haftası`}
          </Text>
          <Text variant="title1">{answered ? LEVEL_NAMES[level] : 'Yeterli bilgi yok'}</Text>
          <Text variant="footnote" tone="secondary">
            {row && row.dip !== null
              ? `Sınavda bu kademedeki haftaların ${withPossessive(pct(row.dip))} sonradan dip çıktı (${row.weeks} hafta, ${row.periods} ayrı dönem; havuzun hiç görmediği varlıklarda).`
              : 'O hafta havuzda henüz yeterince bilinen dönem yoktu.'}
          </Text>
          <Text variant="caption" tone="secondary">
            {support.group === 'bist'
              ? 'Tavsiye değildir. Sınav bugün hâlâ işlem gören hisselerle yapıldı; batanlar olmadığı için dip oranları olduğundan iyi görünebilir.'
              : 'Tavsiye değildir; geçmişin tekrar edeceğinin garantisi yoktur.'}
          </Text>
        </View>
        {own ? (
          <Section title={support.dollars ? 'Bu hafta (dolar bazında)' : 'Bu hafta'}>
            <Measures raw={own} />
          </Section>
        ) : null}
        {pool ? (
          <Section title="Kademeler sınavda ne anlama geldi">
            <Row cells={['Kademe', 'Hafta', 'Dönem', 'Dip çıkan']} />
            {pool.levels.map((t, k) => (
              <Row
                key={t.name}
                strong={k === level}
                cells={[
                  t.name,
                  String(t.weeks),
                  String(t.periods),
                  t.dip === null ? '—' : pct(t.dip),
                ]}
              />
            ))}
          </Section>
        ) : null}
        {answered && pool ? <Neighbours pool={pool} picks={answered.picks} /> : null}
      </>
    );
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Ucuzluk · Neden?" subtitle={name} scroll>
      <View style={{ gap: space.lg }}>
        {body}
        {support.ok && pool ? (
          <Section title="Nasıl sınandı">
            <Text variant="footnote" tone="secondary">
              {`Havuz ${pool.group === 'bist' ? '23 BIST serisinden' : 'ABD piyasası ve 6 sektör portföyünden'} oluşur, sınav havuzun hiç görmediği ${pool.group === 'bist' ? '19 BIST hissesinde' : '6 ABD sektöründe'} yapıldı. Son bir yılın en ucuz %20'sindeki haftalar arasında dip çıkanı çıkmayandan ayırma başarısı ${dec(pool.exam.auc)} (AUC; 0,50 yazı-tura, 1 kusursuz; %90 aralık ${dec(pool.exam.aucLo)}–${dec(pool.exam.aucHi)}). Olasılıkların isabeti ${dec(pool.exam.brier)} (Brier becerisi; 0 hiç bilgi vermiyor demek); yalnızca sıraya bakan basit kural ${dec(pool.exam.brierRank)}.${pool.group === 'bist' ? ' Not: 2+2 yıllık pencere, 1+1 yıllık pencere aynı sınav hisselerinde başarısız olduktan sonra seçildi; bu yüzden BIST sonucu tam bağımsız değil.' : ''}`}
            </Text>
          </Section>
        ) : null}
        <Section title="Bilmen gerekenler">
          <Text variant="footnote" tone="secondary">
            Yatırım tavsiyesi ya da al-sat sinyali değildir; geçmişte benzer görünen haftaların ne
            sıklıkla dibe yakın çıktığını söyler.
          </Text>
          <Text variant="footnote" tone="secondary">
            {`Dip: haftanın önceki ve sonraki 2 yılındaki kapanışların en fazla %20'si ondan düşük. Sonucu 2 yıl sonra belli olur${recent ? '; bu haftanınki henüz belli değil.' : '.'}`}
          </Text>
          {support.ok && support.note ? (
            <Text variant="footnote" tone="secondary">
              {support.note}
            </Text>
          ) : null}
          {support.ok && support.dollars ? (
            <Text variant="footnote" tone="secondary">
              {"BIST'te kur etkisini ayırmak için fiyatlar dolara çevrilerek hesaplanır."}
            </Text>
          ) : null}
        </Section>
      </View>
    </Sheet>
  );
}
