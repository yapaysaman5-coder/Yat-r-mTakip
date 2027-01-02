import { useRouter } from 'expo-router';
import { ChevronDown, ScanFace } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { MeterRow, ScienceLink, Stat, Stats } from '@/components/science/bits';
import type { AssetHistory } from '@/data/service/assetHistory';
import {
  behaviorQuestions,
  type BehaviorQuestion,
  type QuestionKey,
  type QuestionTone,
} from '@/data/view/behaviorQuestions';
import {
  activity,
  afterSales,
  behaviorGap,
  buysVsSells,
  disposition,
  TURNOVER_BANDS,
  type Activity,
  type AfterSaleSummary,
  type BehaviorGap,
  type BuysVsSells,
  type Disposition,
} from '@/data/view/behaviorView';
import type { PortfolioView } from '@/data/view/portfolioView';
import { useAnalysis, usePortfolioView } from '@/state/portfolio';
import { useAssetHistory } from '@/state/science';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { AssetAvatar, Card, Money, PressableScale, Skeleton, Text } from '@/ui';
import { formatDate, formatMoney, formatNumber, formatPercent, MASK } from '@/utils/format';

const pct = (r: number | null, decimals = 1, sign = true) =>
  r === null ? '—' : formatPercent(r, { decimals, sign: sign ? 'always' : 'auto' });
const tone = (r: number | null) =>
  r === null || Math.abs(r) < 0.0005 ? 'primary' : r > 0 ? 'up' : 'down';
const HORIZON = { 30: '1 ay', 91: '3 ay', 182: '6 ay', 365: '1 yıl' } as const;

/**
 * Davranış Aynası (docs/01-PROJE-DOKUMANI.md §6.12): the person's own trades, measured with
 * methods from behavioural-finance research, as four questions. A tap opens the numbers and
 * the research. Measurements, never advice.
 */
export function Behavior() {
  const view = usePortfolioView();
  const history = useAssetHistory(view);
  return history ? <Mirror view={view} history={history} /> : <Skeleton height={340} />;
}

function Mirror({ view, history }: { view: PortfolioView; history: AssetHistory }) {
  const { colors } = useTheme();
  const privacy = useSettings((s) => s.privacyMode);
  const metrics = useAnalysis().metrics;
  const [open, setOpen] = useState<QuestionKey | null>(null);

  const facts = {
    disposition: disposition(view, history),
    afterSales: afterSales(view, history),
    gap: behaviorGap(metrics),
    activity: activity(view),
  };
  const details: Record<QuestionKey, ReactNode> = {
    disposition: <SoldEarly d={facts.disposition} />,
    afterSales: <SinceSold s={facts.afterSales} compared={buysVsSells(view, history)} />,
    timing: <Timing g={facts.gap} days={metrics?.days ?? 0} />,
    activity: <HowMuch a={facts.activity} />,
  };

  return (
    <Card padding={0} style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
      <View style={{ paddingVertical: space.sm, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <ScanFace size={18} color={colors.accent} strokeWidth={2.4} />
          <Text variant="title3">Davranış Aynası</Text>
        </View>
        <Text variant="footnote" tone="secondary">
          İşlemlerinden ölçülür; öneri değildir.
        </Text>
      </View>
      {behaviorQuestions(facts, { hidden: privacy }).map((q) => (
        <Question
          key={q.key}
          q={q}
          open={open === q.key}
          onToggle={() => setOpen(open === q.key ? null : q.key)}>
          {details[q.key]}
        </Question>
      ))}
    </Card>
  );
}

function Question({
  q,
  open,
  onToggle,
  children,
}: {
  q: BehaviorQuestion;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const ink: Record<QuestionTone, string> = {
    good: colors.up,
    watch: colors.warning,
    neutral: colors.textSecondary,
    none: colors.textTertiary,
  };
  const answer = q.answer ?? 'Henüz veri yetmiyor';
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border }}>
      <PressableScale
        highlight
        onPress={onToggle}
        haptic="selection"
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${q.question} ${answer}`}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingVertical: space.md,
        }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ink[q.tone] }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="footnote" tone="secondary">
            {q.question}
          </Text>
          <Text variant="bodyStrong" color={q.tone === 'none' ? ink.none : undefined}>
            {answer}
          </Text>
        </View>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <ChevronDown size={18} color={colors.textTertiary} strokeWidth={2.4} />
        </View>
      </PressableScale>
      {open ? (
        <Animated.View
          entering={FadeIn.duration(220)}
          style={{ gap: space.md, paddingBottom: space.lg }}>
          {children}
        </Animated.View>
      ) : null}
    </View>
  );
}

const Explain = ({ children }: { children: ReactNode }) => (
  <Text variant="footnote" tone="secondary">
    {children}
  </Text>
);

function SoldEarly({ d }: { d: Disposition }) {
  const { colors } = useTheme();
  const measured = d.enough && d.difference !== null;
  const max = Math.max(0.2, d.pgr ?? 0, d.plr ?? 0);
  const chance = measured && d.difference! > 0 && (d.t ?? 0) < 2;
  return (
    <>
      <Explain>
        {measured
          ? `Satış yaptığın günlerde elindeki kârlı pozisyonların ${pct(d.pgr, 0, false)}, zararlıların ${pct(d.plr, 0, false)} kadarını sattın.${chance ? ' Gözlem az olduğundan bu fark şans eseri de olabilir.' : ''}`
          : d.saleDays === 0
            ? 'Satış yaptıkça ölçülür: o gün sattıkların ile elinde tuttukların karşılaştırılır.'
            : `Okuma için satış günlerinde en az 5’er kâr ve zarar gözlemi gerekiyor; şimdilik ${d.realizedGains + d.paperGains} kâr, ${d.realizedLosses + d.paperLosses} zarar var.`}
      </Explain>
      {measured ? (
        <>
          <MeterRow
            label="Kârdakilerden sattığın"
            value={pct(d.pgr, 1, false)}
            ratio={(d.pgr ?? 0) / max}
            color={colors.up}
          />
          <MeterRow
            label="Zarardakilerden sattığın"
            value={pct(d.plr, 1, false)}
            ratio={(d.plr ?? 0) / max}
            color={colors.down}
          />
        </>
      ) : null}
      <ScienceLink id="yatkinlik" />
      <ScienceLink id="kayiptan-kacinma" />
    </>
  );
}

function SinceSold({ s, compared }: { s: AfterSaleSummary; compared: BuysVsSells[] }) {
  const { colors } = useTheme();
  const router = useRouter();
  // The longest wait both buys and sales have already lived through.
  const longest = [...compared].reverse().find((r) => r.difference !== null);
  return (
    <>
      <Explain>
        {s.sales.length === 0
          ? 'Bir satış yapınca, sattığın varlığın sonraki seyri burada izlenir.'
          : 'Sattığın adetlerin bugünkü değeri, eline geçen tutarla karşılaştırılır (temettüler ve o parayla sonra yaptıkların hariç).'}
      </Explain>
      {longest ? (
        <Stats>
          <Stat
            label={`Aldıkların, ${HORIZON[longest.horizon]} sonra`}
            value={pct(longest.bought)}
            tone={tone(longest.bought)}
            sub={`${longest.boughtCount} alış ortalaması`}
          />
          <Stat
            label={`Sattıkların, ${HORIZON[longest.horizon]} sonra`}
            value={pct(longest.sold)}
            tone={tone(longest.sold)}
            sub={`${longest.soldCount} satış ortalaması`}
          />
        </Stats>
      ) : null}
      {s.sales.length ? (
        <View>
          {s.sales.slice(0, 5).map((x, i) => {
            const after = x.after[91] ?? x.after[30];
            const label =
              x.after[91] !== null ? '3 ay sonra' : x.after[30] !== null ? '1 ay sonra' : '';
            return (
              <PressableScale
                key={x.item.id}
                highlight
                onPress={() =>
                  x.item.assetId && router.push(`/varlik/${encodeURIComponent(x.item.assetId)}`)
                }
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={`${x.item.symbol} satışı, ${formatDate(x.item.ts)}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                  paddingVertical: space.sm,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: colors.border,
                }}>
                <AssetAvatar
                  symbol={x.item.symbol ?? '?'}
                  market={x.item.market ?? 'bist'}
                  size={32}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="callout">{x.item.symbol}</Text>
                  <Text variant="caption" tone="secondary">
                    {formatDate(x.item.ts)} ·{' '}
                    <Money value={x.proceeds} decimals={0} variant="caption" tone="secondary" />
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Text variant="numS" tone={tone(after)}>
                    {after === null ? 'bekleniyor' : pct(after)}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    {label || 'henüz 1 ay olmadı'}
                  </Text>
                </View>
              </PressableScale>
            );
          })}
        </View>
      ) : null}
      <ScienceLink id="aldigin-sattigin" />
    </>
  );
}

function Timing({ g, days }: { g: BehaviorGap; days: number }) {
  const span = g.yearly ? 'yıllık' : `${days} günde`;
  return (
    <>
      <Explain>
        {g.gap === null
          ? 'En az iki günlük geçmiş olunca ölçülür.'
          : 'İlk sayı paranın ne zaman girip çıktığını da sayar, ikincisi saymaz. Aradaki fark zamanlamanın etkisidir.'}
      </Explain>
      {g.gap === null ? null : (
        <Stats>
          <Stat
            label="Senin getirin"
            value={pct(g.moneyWeighted)}
            tone={tone(g.moneyWeighted)}
            sub={span}
          />
          <Stat
            label="Seçimlerinin getirisi"
            value={pct(g.timeWeighted)}
            tone={tone(g.timeWeighted)}
            sub={span}
          />
        </Stats>
      )}
      <ScienceLink id="davranis-farki" />
    </>
  );
}

function HowMuch({ a }: { a: Activity }) {
  const privacy = useSettings((s) => s.privacyMode);
  const costs = privacy ? `₺${MASK}` : formatMoney(a.commissions + a.accountFees, { decimals: 0 });
  return (
    <>
      <Explain>
        {a.trades === 0
          ? 'İlk alış ya da satışla ölçülür.'
          : a.turnover === null
            ? 'Yıllık oranlar en az 3 aylık geçmişle hesaplanır.'
            : `Portföyün yılda %${formatNumber(TURNOVER_BANDS.low * 100)} altı el değiştiriyorsa az, %${formatNumber(TURNOVER_BANDS.high * 100)} üstü çok sayılır (kaba bir ölçek).${a.years < 1 ? ' Bir yıldan kısa geçmiş yıllığa çevrildi.' : ''}`}
      </Explain>
      {a.trades === 0 ? null : (
        <Stats>
          <Stat
            label="Aylık işlem"
            value={formatNumber(a.tradesPerMonth, { maxDecimals: 1 })}
            sub={`toplam ${a.trades} alış ve satış`}
          />
          <Stat
            label="Yılda el değiştiren"
            value={a.turnover === null ? '—' : formatPercent(a.turnover, { decimals: 0 })}
            sub="portföyün bu kadarı"
          />
          <Stat
            label="Yıllık masraf oranı"
            value={a.costRatio === null ? '—' : formatPercent(a.costRatio, { decimals: 2 })}
            sub={`${costs} komisyon ve ücret`}
          />
          <Stat
            label="20 yılda giderdi"
            value={a.cost20y === null ? '—' : formatPercent(a.cost20y, { decimals: 1 })}
            sub="bu oran sürseydi, servetten"
          />
        </Stats>
      )}
      <ScienceLink id="asiri-islem" />
    </>
  );
}
