import { useRouter } from 'expo-router';
import { ArrowUpDown, ChevronDown, Eye, EyeOff, Newspaper, Settings } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { feedStatus } from '@/data/market/session';
import { instrumentFor } from '@/data/market/instruments';
import { EmptyPortfolio } from '@/components/EmptyPortfolio';
import { ConfirmHoldingDelete, HoldingMenu, useHoldingActions } from '@/components/HoldingMenu';
import { HoldingRow } from '@/components/HoldingRow';
import { NewsCard } from '@/components/news/NewsList';
import { PortfolioSheet } from '@/components/PortfolioSheet';
import { PreviewNote } from '@/components/PreviewNote';
import type { Holding, HoldingMarket } from '@/data/view/portfolioView';
import { tr } from '@/i18n/tr';
import { useMarketStore } from '@/state/market';
import { useNewsStore } from '@/state/news';
import { BesCard } from '@/components/BesCard';
import { AllocationStrip } from '@/components/home/AllocationStrip';
import { BudgetCard } from '@/components/home/BudgetCard';
import { BackupReminder } from '@/components/home/BackupReminder';
import { CostList } from '@/components/home/CostList';
import { SplitNotices } from '@/components/splits/SplitSuggestionRow';
import { NetWorthCard } from '@/components/home/NetWorthCard';
import { DividendNudge } from '@/components/home/DividendNudge';
import { PortfolioChartCard } from '@/components/home/PortfolioChartCard';
import {
  dollarsAvailable,
  useDisplayView,
  usePortfolioStore,
  usePortfolioView,
} from '@/state/portfolio';
import { useSettings, type HoldingSort } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, radius, space } from '@/theme/tokens';
import {
  AmountCurrency,
  Card,
  Chip,
  IconButton,
  Money,
  PressableScale,
  Screen,
  SectionHeader,
  SegmentedControl,
  Text,
} from '@/ui';
import { formatPercent } from '@/utils/format';

type MarketFilter = 'all' | HoldingMarket;

const dailyRatio = (h: Holding) => (h.prevClose > 0 ? h.price / h.prevClose - 1 : 0);
const totalRatio = (h: Holding) => (h.costTRY > 0 ? h.valueTRY / h.costTRY - 1 : 0);
const SORTERS: Record<HoldingSort, (a: Holding, b: Holding) => number> = {
  value: (a, b) => b.valueTRY - a.valueTRY,
  dailyPercent: (a, b) => dailyRatio(b) - dailyRatio(a),
  totalPercent: (a, b) => totalRatio(b) - totalRatio(a),
  name: (a, b) => a.symbol.localeCompare(b.symbol, 'tr'),
};

export default function PortfolioScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const privacy = useSettings((s) => s.privacyMode);
  const togglePrivacy = useSettings((s) => s.togglePrivacyMode);
  const [filter, setFilter] = useState<MarketFilter>('all');
  // The list by value (with today's and total change) or by cost (average, break-even).
  const [listBy, setListBy] = useState<'value' | 'cost'>('value');
  const [picker, setPicker] = useState(false);
  const [menuFor, setMenuFor] = useState<Holding | null>(null);
  const [deleting, setDeleting] = useState<Holding | null>(null);
  const holdingActions = useHoldingActions();
  const holdingSort = useSettings((s) => s.holdingSort);
  const cycleSort = useSettings((s) => s.cycleHoldingSort);
  const newsUnread = useNewsStore((s) => s.unread);

  // The figures in lira or in dollars (§20); the switch sits on the chart card.
  const lira = usePortfolioView();
  const view = useDisplayView();
  const setDisplayCurrency = useSettings((s) => s.setDisplayCurrency);
  const { summary } = view;
  const online = useMarketStore((s) => s.online);
  const mockPrices = useMarketStore((s) => s.mock);
  // The markets' opening hours are looked at again every minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  const feed = feedStatus(
    view.holdings.flatMap((h) => {
      const i = h.quantity > 0 ? instrumentFor(h.assetId) : null;
      return i ? [i] : [];
    }),
    now,
  );
  const heroStatus = view.isDemo || mockPrices ? 'sample' : online === false ? 'offline' : feed;
  const [compact, setCompact] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const refreshMarket = useMarketStore((s) => s.refreshNow);
  const reload = usePortfolioStore((s) => s.reload);
  const own = usePortfolioStore((s) => s.portfolios.find((p) => p.kind === 'user'));
  const holdings = view.holdings
    .filter((h) => filter === 'all' || h.market === filter)
    .sort(SORTERS[holdingSort]);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshMarket();
    await reload();
    setRefreshing(false);
  };

  return (
    <Screen
      withTabBar
      onScrollY={(y) => setCompact(y > 320)}
      refreshing={refreshing}
      onRefresh={view.empty ? undefined : onRefresh}
      header={
        <View
          style={{
            paddingHorizontal: GUTTER,
            paddingTop: space.sm,
            paddingBottom: space.md,
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.sm,
          }}>
          <PressableScale
            onPress={() => setPicker(true)}
            haptic="selection"
            accessibilityRole="button"
            accessibilityLabel={`Portföy seç: ${view.portfolio.name}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.xs,
              paddingLeft: space.md,
              paddingRight: space.sm,
              height: 40,
              borderRadius: radius.pill,
              backgroundColor: colors.surfaceAlt,
            }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: view.isDemo ? colors.accent2 : colors.accent,
              }}
            />
            {/* Scrolled, the balance takes the name's place: both do not fit on one line. */}
            {compact && !view.empty ? null : (
              <Text variant="subhead" style={{ marginLeft: 2 }} numberOfLines={1}>
                {view.portfolio.name}
              </Text>
            )}
            <ChevronDown size={18} color={colors.textSecondary} strokeWidth={2.4} />
          </PressableScale>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            {compact && !view.empty ? (
              <Animated.View entering={FadeIn.duration(180)} style={{ alignItems: 'flex-end' }}>
                <Money
                  value={summary.totalValue}
                  currency={view.currency}
                  variant="numM"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                />
                {summary.dailyChangeRatio !== null ? (
                  <Text
                    variant="caption"
                    tone={summary.dailyChange >= 0 ? 'up' : 'down'}
                    numberOfLines={1}>
                    {formatPercent(summary.dailyChangeRatio, { sign: 'always' })} bugün
                  </Text>
                ) : null}
              </Animated.View>
            ) : null}
          </View>
          <IconButton
            icon={privacy ? EyeOff : Eye}
            accessibilityLabel={privacy ? tr.privacy.show : tr.privacy.hide}
            onPress={togglePrivacy}
          />
          <View>
            <IconButton
              icon={Newspaper}
              accessibilityLabel={newsUnread > 0 ? `Haberler, ${newsUnread} yeni` : 'Haberler'}
              onPress={() => router.push('/haberler')}
            />
            {newsUnread > 0 ? (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 6,
                  right: 6,
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: colors.accent,
                  borderWidth: 2,
                  borderColor: colors.bg,
                }}
              />
            ) : null}
          </View>
          <IconButton
            icon={Settings}
            accessibilityLabel="Ayarlar"
            onPress={() => router.push('/ayarlar')}
          />
        </View>
      }>
      <PortfolioSheet visible={picker} onClose={() => setPicker(false)} />
      <HoldingMenu holding={menuFor} onClose={() => setMenuFor(null)} />
      <ConfirmHoldingDelete holding={deleting} onClose={() => setDeleting(null)} />
      {!view.isDemo ? null : own ? (
        <PreviewNote
          text="Örnek portföy · kendi portföyüne dön"
          onPress={() => void usePortfolioStore.getState().select(own.id)}
        />
      ) : (
        <PreviewNote />
      )}
      {view.empty ? <EmptyPortfolio /> : null}
      {view.empty ? null : (
        <>
          {/* First: until it is recorded, the totals below are wrong. */}
          <SplitNotices />
          <PortfolioChartCard
            view={view}
            status={heroStatus}
            onCurrency={dollarsAvailable(lira) ? setDisplayCurrency : undefined}
            onExpand={() => router.push('/grafik')}
          />

          <AmountCurrency currency={view.currency}>
            <BudgetCard summary={summary} />
          </AmountCurrency>
          <AllocationStrip summary={summary} />

          {holdings.length > 0 || filter !== 'all' ? (
            <View style={{ gap: space.md }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}>
                <SectionHeader title={tr.home.holdings} />
                <SegmentedControl
                  size="sm"
                  value={listBy}
                  onChange={setListBy}
                  style={{ width: 168 }}
                  options={[
                    { key: 'value', label: 'Değer' },
                    { key: 'cost', label: 'Maliyet' },
                  ]}
                />
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: space.sm }}
                style={{ marginHorizontal: -GUTTER }}>
                <View style={{ width: GUTTER - space.sm }} />
                <Chip
                  label={tr.markets.all}
                  selected={filter === 'all'}
                  onPress={() => setFilter('all')}
                />
                <Chip
                  label={tr.markets.bist}
                  dotColor={colors.market.bist}
                  selected={filter === 'bist'}
                  onPress={() => setFilter('bist')}
                />
                <Chip
                  label={tr.markets.us}
                  dotColor={colors.market.us}
                  selected={filter === 'us'}
                  onPress={() => setFilter('us')}
                />
                <Chip
                  label={tr.markets.crypto}
                  dotColor={colors.market.crypto}
                  selected={filter === 'crypto'}
                  onPress={() => setFilter('crypto')}
                />
                {summary.allocation.fund > 0 || filter === 'fund' ? (
                  <Chip
                    label={tr.markets.fund}
                    dotColor={colors.market.fund}
                    selected={filter === 'fund'}
                    onPress={() => setFilter('fund')}
                  />
                ) : null}
                {(['fx', 'gold', 'fixed'] as const).map((k) =>
                  summary.allocation[k] > 0 || filter === k ? (
                    <Chip
                      key={k}
                      label={tr.markets[k]}
                      dotColor={colors.market[k]}
                      selected={filter === k}
                      onPress={() => setFilter(k)}
                    />
                  ) : null,
                )}
                <Chip
                  icon={ArrowUpDown}
                  label={tr.home.sort[holdingSort]}
                  onPress={cycleSort}
                  accessibilityLabel={`Sıralama: ${tr.home.sort[holdingSort]}. Değiştirmek için dokun`}
                />
                <View style={{ width: GUTTER - space.sm }} />
              </ScrollView>
              <Card padding={0} style={{ paddingHorizontal: space.lg, paddingVertical: space.xs }}>
                <AmountCurrency currency={view.currency}>
                  {listBy === 'cost' ? (
                    <CostList holdings={holdings} onDetail={holdingActions.detail} />
                  ) : null}
                  {(listBy === 'cost' ? [] : holdings).map((h, i) => (
                    <View key={h.assetId}>
                      {i > 0 ? (
                        <View
                          style={{ height: 1, backgroundColor: colors.border, marginLeft: 56 }}
                        />
                      ) : null}
                      <HoldingRow
                        holding={h}
                        actions={{
                          onDetail: () => holdingActions.detail(h),
                          onBuy: () => holdingActions.buy(h),
                          onSell: () => holdingActions.sell(h),
                          onDelete: () => setDeleting(h),
                          onMenu: () => setMenuFor(h),
                        }}
                      />
                    </View>
                  ))}
                </AmountCurrency>
              </Card>
            </View>
          ) : null}

          {view.portfolio.bes ? <BesCard /> : null}

          {view.portfolio.kind === 'user' ? <NetWorthCard /> : null}
          <DividendNudge />
          <BackupReminder />
          <NewsCard />
        </>
      )}
    </Screen>
  );
}
