import { useRouter } from 'expo-router';
import { CalendarDays, Info } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { View } from 'react-native';

import { DividendSuggestionRow } from '@/components/dividends/DividendSuggestionRow';
import { usesMockPrices } from '@/data/market';
import type { BistDividend } from '@/data/market/providers/isyatirimDividends';
import { addDays, trDay } from '@/domain';
import { useNow } from '@/lib/useNow';
import { useDividendCalendar, useDividendSuggestions } from '@/state/dividends';
import { useMarketStore } from '@/state/market';
import { usePortfolioView } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  Card,
  EmptyState,
  PressableScale,
  Screen,
  SectionHeader,
  SegmentedControl,
  StackHeader,
  Text,
} from '@/ui';
import { formatDate, formatDateTime, formatMoney, formatPercent } from '@/utils/format';

type Scope = 'mine' | 'all';

/** Days back the calendar keeps showing a dividend that has passed. */
const RECENT_DAYS = 30;

/**
 * Temettüler (docs/01 §6.22): dividends the sources report but the records lack (each one
 * recorded only through the filled-in form), and the BIST cash dividend calendar.
 */
export default function DividendsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const view = usePortfolioView();
  const suggestions = useDividendSuggestions();
  const dismiss = useSettings((s) => s.dismissDividends);
  const calendar = useDividendCalendar();
  const watchlist = useMarketStore((s) => s.watchlist);
  const [scope, setScope] = useState<Scope>('mine');

  const held = useMemo(
    () =>
      new Set(
        view.isDemo
          ? []
          : view.holdings.filter((h) => h.market === 'bist').map((h) => h.symbol.toUpperCase()),
      ),
    [view.isDemo, view.holdings],
  );
  const watched = useMemo(
    () =>
      new Set(
        watchlist
          .filter((w) => w.instrument.market === 'BIST')
          .map((w) => w.instrument.symbol.toUpperCase()),
      ),
    [watchlist],
  );

  const today = trDay(useNow(60 * 60_000));
  const { upcoming, recent } = useMemo(() => {
    const rows = (calendar?.rows ?? []).filter(
      (r) => scope === 'all' || held.has(r.code) || watched.has(r.code),
    );
    const from = addDays(today, -RECENT_DAYS);
    return {
      upcoming: rows.filter((r) => r.date >= today),
      recent: rows.filter((r) => r.date < today && r.date >= from).reverse(),
    };
  }, [calendar, scope, held, watched, today]);

  const row = (r: BistDividend) => {
    const mine = held.has(r.code);
    const yieldPct = r.price ? Number(r.gross) / r.price : null;
    return (
      <PressableScale
        highlight
        key={`${r.code}|${r.date}`}
        accessibilityRole="button"
        accessibilityLabel={`${r.code} ${formatDate(`${r.date}T12:00:00Z`)} hisse başı ${r.gross} lira brüt`}
        onPress={() => router.push(`/varlik/${encodeURIComponent(`BIST:${r.code}`)}`)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          paddingVertical: space.sm,
        }}>
        <View
          style={{
            width: 52,
            alignItems: 'center',
            paddingVertical: 4,
            borderRadius: radius.sm,
            backgroundColor: mine ? colors.upSoft : colors.surfaceAlt,
          }}>
          <Text variant="callout" style={{ color: mine ? colors.up : colors.text }}>
            {r.date.slice(8, 10)}
          </Text>
          <Text variant="caption" tone="secondary">
            {MONTHS[Number(r.date.slice(5, 7)) - 1]}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="callout" numberOfLines={1}>
            {r.code}
            {mine ? '  · portföyde' : watched.has(r.code) ? '  · izlemede' : ''}
          </Text>
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {r.name}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 2 }}>
          <Text variant="callout" style={{ fontVariant: ['tabular-nums'] }}>
            {formatMoney(Number(r.gross), { decimals: 4 })}
          </Text>
          <Text variant="caption" tone="secondary" style={{ fontVariant: ['tabular-nums'] }}>
            net {formatMoney(Number(r.net), { decimals: 4 })}
            {yieldPct !== null ? ` · ≈${formatPercent(yieldPct, { decimals: 1 })}` : ''}
          </Text>
        </View>
      </PressableScale>
    );
  };

  return (
    <Screen header={<StackHeader title="Temettüler" />}>
      {suggestions.length > 0 ? (
        <View style={{ gap: space.sm }}>
          <SectionHeader
            title={`KAYDEDİLMEYİ BEKLEYEN · ${suggestions.length}`}
            actionLabel={suggestions.length > 1 ? 'Tümünü yoksay' : undefined}
            onAction={() => dismiss(suggestions.map((s) => s.key))}
          />
          <Text variant="caption" tone="secondary">
            Kaynak bu tarihlerde temettü bildiriyor ve o gün elinde hisse vardı, ama kayıtlarında
            temettü yok. Kaydet, formu doldurulmuş açar; tutarı ve stopajı kontrol edip kaydedersin.
          </Text>
          {suggestions.map((s) => (
            <DividendSuggestionRow key={s.key} suggestion={s} showSymbol />
          ))}
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <SectionHeader title="BIST KÂR PAYI TAKVİMİ" />
        <SegmentedControl
          value={scope}
          onChange={setScope}
          options={[
            { key: 'mine', label: 'Portföy ve izleme' },
            { key: 'all', label: 'Tüm BIST' },
          ]}
        />
      </View>

      {calendar === undefined ? null : !calendar ? (
        <EmptyState
          icon={CalendarDays}
          title="Takvim henüz indirilmedi"
          message={
            usesMockPrices()
              ? 'Web önizlemesinde takvim yok; telefonda İş Yatırım’dan okunur.'
              : 'İnternet bağlantısı olunca kendiliğinden okunur (12 saatte bir).'
          }
        />
      ) : (
        <>
          <Card style={{ gap: 0 }}>
            <Text variant="overline" tone="secondary" style={{ marginBottom: space.xs }}>
              YAKLAŞAN
            </Text>
            {upcoming.length ? (
              upcoming.map(row)
            ) : (
              <Text variant="footnote" tone="secondary" style={{ paddingVertical: space.sm }}>
                {scope === 'mine'
                  ? 'Portföyündeki ve izlediğin BIST hisselerinde tarihi kesinleşmiş temettü yok.'
                  : 'Tarihi kesinleşmiş temettü yok.'}
              </Text>
            )}
          </Card>
          {recent.length ? (
            <Card style={{ gap: 0 }}>
              <Text variant="overline" tone="secondary" style={{ marginBottom: space.xs }}>
                SON {RECENT_DAYS} GÜN
              </Text>
              {recent.map(row)}
            </Card>
          ) : null}
        </>
      )}

      <Card style={{ flexDirection: 'row', gap: space.md }}>
        <Info size={18} color={colors.textSecondary} strokeWidth={2.2} style={{ marginTop: 2 }} />
        <View style={{ flex: 1, gap: space.xs }}>
          <Text variant="caption" tone="secondary">
            Kaynak: İş Yatırım şirket kartı, “Sermaye artırımları / temettü” tablosu.
            {calendar ? ` Son okuma: ${formatDateTime(new Date(calendar.at).toISOString())}.` : ''}
          </Text>
          <Text variant="caption" tone="secondary">
            Takvimde yalnızca tarihi kesinleşmiş dağıtımlar var. Genel kurulun henüz onaylamadığı
            teklifler burada görünmez; onları KAP’taki kâr payı bildirimlerinden izle. Tarih hak
            kullanım günüdür: o gün açılıştan önce elinde olan hisseler hak kazanır.
          </Text>
          <Text variant="caption" tone="secondary">
            Tutarlar hisse başınadır; net, şirketin kestiği stopajdan sonradır (GYO’larda stopaj
            yok). Verim son fiyata göre yaklaşıktır. ABD hisseleri için ileri tarihli takvim yok:
            geçmiş temettüleri Yahoo’dan gelir ve öneri olarak çıkar. Bu liste yatırım tavsiyesi
            değildir.
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

const MONTHS = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
