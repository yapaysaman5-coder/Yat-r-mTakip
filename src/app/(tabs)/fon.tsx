import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { PlanSummary } from '@/components/plan/PlanSummary';
import { EmptyPortfolio } from '@/components/EmptyPortfolio';
import { PreviewNote } from '@/components/PreviewNote';
import type { Holding } from '@/data/view/portfolioView';
import type { ReturnPeriod } from '@/domain';
import { tr } from '@/i18n/tr';
import { useAnimatedNumber } from '@/lib/useAnimatedNumber';
import { useMarketStore } from '@/state/market';
import { usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  AssetAvatar,
  Card,
  ChangeBadge,
  Chip,
  Donut,
  LiveDot,
  Money,
  PressableScale,
  Screen,
  SectionHeader,
  SegmentedControl,
  TabHeader,
  Text,
} from '@/ui';
import { formatMoney, formatPercent, formatPrice, upperTR } from '@/utils/format';

type Mode = 'value' | 'cost';

const ACCOUNT_PERIODS: ReturnPeriod[] = ['1A', '3A', '6A', 'YB', '1Y', 'Tümü'];

export default function AccountScreen() {
  const view = usePortfolioView();
  const header = <TabHeader title="Hesabım" subtitle={upperTR(view.portfolio.name)} />;
  if (view.empty) {
    return (
      <Screen withTabBar header={header}>
        <EmptyPortfolio />
      </Screen>
    );
  }
  return (
    <Screen withTabBar header={header}>
      <AccountBody />
    </Screen>
  );
}

function AccountBody() {
  const { colors } = useTheme();
  const view = usePortfolioView();
  const online = useMarketStore((s) => s.online);
  const mockPrices = useMarketStore((s) => s.mock);
  const liveStatus = view.isDemo || mockPrices ? 'sample' : online === false ? 'offline' : 'live';
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('value');
  const [market, setMarket] = useState<string | null>(null);
  const { summary } = view;

  const metric = (h: Holding) => (mode === 'value' ? h.valueTRY : h.costTRY);
  const holdings = [...view.holdings].sort((a, b) => metric(b) - metric(a));
  // Cash counts the same in both views (its cost is itself), so the ring adds up to the account.
  const total = holdings.reduce((s, h) => s + metric(h), 0) + summary.cash;
  const totalCost = view.holdings.reduce((s, h) => s + h.costTRY, 0);
  const byMarket = (m: Holding['market']) =>
    holdings.filter((h) => h.market === m).reduce((s, h) => s + metric(h), 0);
  const markets = [
    { key: 'bist', label: tr.markets.bist, value: byMarket('bist'), color: colors.market.bist },
    { key: 'us', label: tr.markets.us, value: byMarket('us'), color: colors.market.us },
    {
      key: 'crypto',
      label: tr.markets.crypto,
      value: byMarket('crypto'),
      color: colors.market.crypto,
    },
    { key: 'fund', label: tr.markets.fund, value: byMarket('fund'), color: colors.market.fund },
    { key: 'fx', label: tr.markets.fx, value: byMarket('fx'), color: colors.market.fx },
    ...(summary.cash > 0
      ? [{ key: 'cash', label: tr.markets.cash, value: summary.cash, color: colors.market.cash }]
      : []),
  ].filter((m) => m.value > 0);
  const animatedTotal = useAnimatedNumber(total);
  const shown = market ? holdings.filter((h) => h.market === market) : holdings;
  // Comparison bars share one scale: the largest cost or value in the list.
  const barMax = Math.max(1, ...holdings.map((h) => Math.max(h.costTRY, h.valueTRY)));
  const selectedLabel = markets.find((m) => m.key === market)?.label;
  const top5 =
    summary.positions > 0
      ? holdings.slice(0, 5).reduce((s, h) => s + h.valueTRY, 0) / summary.positions
      : null;
  // Account-level cost = what the open positions cost + cash on hand.
  const accountCost = totalCost + summary.cash;
  const unrealized = summary.totalValue - accountCost;

  return (
    <>
      {view.isDemo ? <PreviewNote /> : null}

      <Card elevated>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="overline" tone="tertiary">
            TOPLAM VARLIK
          </Text>
          <LiveDot status={liveStatus} />
        </View>
        <Money value={summary.totalValue} variant="title1" style={{ marginTop: space.xs }} />
        <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.lg }}>
          <Stat label="Maliyet">
            <Money value={accountCost} variant="numM" decimals={0} />
            <Text variant="caption" tone="tertiary">
              pozisyonlar + nakit
            </Text>
          </Stat>
          <Stat label="Açık K/Z">
            <Money value={unrealized} variant="numM" decimals={0} colorize sign="always" />
            {accountCost > 0 ? <ChangeBadge value={unrealized / accountCost} /> : null}
          </Stat>
          <Stat label="Bugün">
            <Money value={summary.dailyChange} variant="numM" decimals={0} colorize sign="always" />
            {summary.dailyChangeRatio !== null ? (
              <ChangeBadge value={summary.dailyChangeRatio} />
            ) : null}
          </Stat>
        </View>
        <RiskMeter level={view.riskLevel} />
      </Card>

      <SegmentedControl
        size="lg"
        value={mode}
        onChange={setMode}
        options={[
          { key: 'value', label: 'VARLIK' },
          { key: 'cost', label: 'MALİYET' },
        ]}
      />

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
          <Donut
            segments={markets}
            size={150}
            thickness={16}
            trackColor={colors.surfaceAlt}
            selected={market}
            onSelect={setMarket}
            accessibilityLabel={markets
              .map((m) => `${m.label} ${formatPercent(m.value / total, { decimals: 0 })}`)
              .join(', ')}>
            <Text variant="caption" tone="secondary">
              {mode === 'value' ? 'Değer' : 'Maliyet'}
            </Text>
            <Money value={animatedTotal} variant="numL" compact />
          </Donut>
          <View style={{ flex: 1, gap: space.md }}>
            {markets.map((m) => (
              <PressableScale
                key={m.key}
                onPress={() => setMarket(market === m.key ? null : m.key)}
                haptic="selection"
                accessibilityRole="button"
                accessibilityState={{ selected: market === m.key }}
                accessibilityLabel={`${m.label}: listeyi bu piyasaya süz`}
                style={{ gap: 2, opacity: market && market !== m.key ? 0.45 : 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
                  <View
                    style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: m.color }}
                  />
                  <Text variant="subhead" style={{ flex: 1 }}>
                    {m.label}
                  </Text>
                  <Text variant="numS">{formatPercent(m.value / total, { decimals: 1 })}</Text>
                </View>
                <Money
                  value={m.value}
                  variant="caption"
                  tone="secondary"
                  compact
                  style={{ marginLeft: 18 }}
                />
              </PressableScale>
            ))}
          </View>
        </View>
        {mode === 'cost' ? (
          <View
            style={{
              marginTop: space.lg,
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceAlt,
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
            <View>
              <Text variant="caption" tone="secondary">
                Toplam maliyete göre değer farkı
              </Text>
              <Money value={summary.positions - totalCost} variant="numM" colorize sign="always" />
            </View>
            {totalCost > 0 ? (
              <ChangeBadge value={summary.positions / totalCost - 1} size="md" />
            ) : null}
          </View>
        ) : null}
      </Card>

      <Card padding={0} style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm }}>
          <Text variant="overline" tone="tertiary" style={{ flex: 1 }}>
            VARLIK
          </Text>
          <Text variant="overline" tone="tertiary">
            {mode === 'value' ? 'DEĞER · PAY · K/Z' : 'MALİYET · PAY'}
          </Text>
        </View>
        {market ? (
          <View style={{ flexDirection: 'row', paddingBottom: space.sm }}>
            <Chip
              size="sm"
              icon={X}
              label={selectedLabel}
              selected
              onPress={() => setMarket(null)}
              accessibilityLabel="Piyasa süzgecini kaldır"
            />
          </View>
        ) : null}
        {shown.map((h, i) => (
          <View key={h.assetId}>
            {i > 0 ? <View style={{ height: 1, backgroundColor: colors.border }} /> : null}
            <FundRow
              holding={h}
              mode={mode}
              total={total}
              barMax={barMax}
              onPress={() => router.push(`/varlik/${encodeURIComponent(h.assetId)}`)}
            />
          </View>
        ))}
        {summary.cash > 0 && (!market || market === 'cash') ? (
          <CashRow amount={summary.cash} total={total} first={shown.length === 0} />
        ) : null}
        {mode === 'cost' ? (
          <View style={{ flexDirection: 'row', gap: space.lg, paddingVertical: space.sm }}>
            <Legend color={colors.textTertiary} label="maliyet" />
            <Legend color={colors.up} label="değer (kârda)" />
            <Legend color={colors.down} label="değer (zararda)" />
          </View>
        ) : null}
      </Card>

      <PlanSummary />

      <Card>
        <SectionHeader title="DÖNEMSEL GETİRİ" style={{ marginBottom: space.xs }} />
        <Text variant="caption" tone="tertiary" style={{ marginBottom: space.md }}>
          Para yatırma ve çekmelerin etkisi çıkarılmış getiri (TWR)
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
          {ACCOUNT_PERIODS.map((label) => {
            const ratio = view.periodReturns[label];
            return (
              <View
                key={label}
                style={{
                  flexBasis: '30%',
                  flexGrow: 1,
                  alignItems: 'center',
                  paddingVertical: space.md,
                  borderRadius: radius.md,
                  backgroundColor:
                    ratio === null
                      ? colors.surfaceAlt
                      : ratio >= 0
                        ? colors.upSoft
                        : colors.downSoft,
                  gap: 2,
                }}>
                <Text variant="caption" tone="secondary">
                  {label}
                </Text>
                <Text
                  variant="numM"
                  tone={ratio === null ? 'tertiary' : ratio >= 0 ? 'up' : 'down'}>
                  {ratio === null ? '—' : formatPercent(ratio, { decimals: 1, sign: 'always' })}
                </Text>
              </View>
            );
          })}
        </View>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            marginTop: space.lg,
            paddingTop: space.md,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}>
          <Text variant="subhead" tone="secondary">
            En büyük 5 pozisyonun payı
          </Text>
          <Text variant="numM">{top5 === null ? '—' : formatPercent(top5, { decimals: 1 })}</Text>
        </View>
      </Card>
    </>
  );
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        flex: 1,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceAlt,
        gap: space.xs,
      }}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      {children}
    </View>
  );
}

function RiskMeter({ level }: { level: number | null }) {
  const { colors } = useTheme();
  const steps = [1, 2, 3, 4, 5, 6, 7];
  const tone = (i: number) =>
    i <= 2 ? colors.up : i <= 4 ? colors.accent2 : i <= 5 ? colors.warning : colors.down;
  return (
    <View style={{ marginTop: space.lg, gap: space.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" tone="secondary">
          Risk Seviyesi
        </Text>
        <Text variant="numS">{level === null ? '—' : `${level} / 7`}</Text>
      </View>
      <View
        style={{ flexDirection: 'row', gap: 4 }}
        accessibilityLabel={
          level === null
            ? 'Risk seviyesi için en az bir aylık geçmiş gerekir'
            : `Risk seviyesi 7 üzerinden ${level}`
        }>
        {steps.map((i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: 8,
              borderRadius: 4,
              backgroundColor: level !== null && i <= level ? tone(i) : colors.surfaceAlt,
            }}
          />
        ))}
      </View>
    </View>
  );
}

function FundRow({
  holding,
  mode,
  total,
  barMax,
  onPress,
}: {
  holding: Holding;
  mode: Mode;
  total: number;
  barMax: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const value = holding.valueTRY;
  const cost = holding.costTRY;
  const amount = mode === 'value' ? value : cost;
  const weight = amount / total;
  const pnl = cost > 0 ? value / cost - 1 : 0;
  // Price at which today's value equals the cost, at today's exchange rate.
  const fxNow =
    holding.price * holding.quantity > 0 ? value / (holding.price * holding.quantity) : 1;
  const breakEven = holding.quantity > 0 ? cost / (holding.quantity * fxNow) : 0;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.985}
      accessibilityRole="button"
      accessibilityLabel={`${holding.symbol}, ayrıntı`}
      style={{ paddingVertical: space.md, gap: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <AssetAvatar symbol={holding.symbol} market={holding.market} size={38} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{holding.symbol}</Text>
          {mode === 'value' ? (
            <Text variant="caption" tone="secondary" numberOfLines={1}>
              {formatPrice(holding.price, holding.currency)} · maliyet{' '}
              {formatMoney(cost, { decimals: 0 })}
            </Text>
          ) : (
            <Text variant="caption" tone="secondary" numberOfLines={1}>
              Ort. {formatPrice(holding.avgCost, holding.currency)} · başa baş{' '}
              {formatPrice(breakEven, holding.currency)}
            </Text>
          )}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Money value={amount} variant="numM" />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <Text variant="caption" tone="secondary">
              {formatPercent(weight, { decimals: 1 })}
            </Text>
            {mode === 'value' ? <ChangeBadge value={pnl} variant="plain" /> : null}
          </View>
        </View>
      </View>
      {mode === 'cost' ? (
        <View style={{ gap: 3, marginLeft: 38 + space.md }}>
          <Bar width={cost / barMax} color={colors.textTertiary} track={colors.surfaceAlt} />
          <Bar
            width={value / barMax}
            color={value >= cost ? colors.up : colors.down}
            track={colors.surfaceAlt}
          />
          <Text variant="caption" tone={value >= cost ? 'up' : 'down'}>
            {formatMoney(value - cost, { decimals: 0, sign: 'always' })} (
            {formatPercent(pnl, { decimals: 1, sign: 'always' })}) · değer{' '}
            {formatMoney(value, { decimals: 0 })}
          </Text>
        </View>
      ) : null}
    </PressableScale>
  );
}

function Bar({ width, color, track }: { width: number; color: string; track: string }) {
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: track, overflow: 'hidden' }}>
      <View
        style={{
          width: `${Math.max(1, Math.min(100, width * 100))}%`,
          height: 6,
          borderRadius: 3,
          backgroundColor: color,
        }}
      />
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 12, height: 4, borderRadius: 2, backgroundColor: color }} />
      <Text variant="caption" tone="tertiary">
        {label}
      </Text>
    </View>
  );
}

function CashRow({ amount, total, first }: { amount: number; total: number; first: boolean }) {
  const { colors } = useTheme();
  return (
    <View>
      {first ? null : <View style={{ height: 1, backgroundColor: colors.border }} />}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingVertical: space.md,
        }}>
        <View
          style={{
            width: 38,
            height: 38,
            borderRadius: 13,
            backgroundColor: colors.upSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text variant="numS" color={colors.market.cash}>
            ₺
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{tr.markets.cash}</Text>
          <Text variant="caption" tone="secondary">
            Yatırıma hazır
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Money value={amount} variant="numM" />
          <Text variant="caption" tone="secondary">
            {formatPercent(amount / total, { decimals: 1 })}
          </Text>
        </View>
      </View>
    </View>
  );
}
