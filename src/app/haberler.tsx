import { useLocalSearchParams, useRouter } from 'expo-router';
import { BellOff, CheckCheck, Newspaper, Settings2 } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  NEWS_NOTE,
  NewsRows,
  badgeOf,
  newsMarketOf,
  useOpenNews,
} from '@/components/news/NewsList';
import { NEWS_SOURCE_NAME } from '@/data/news/feeds';
import type { NewsItem } from '@/data/news/types';
import { useNewsStore } from '@/state/news';
import { useSettings } from '@/state/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, space } from '@/theme/tokens';
import { Card, Chip, EmptyState, IconButton, Screen, SectionHeader, StackHeader, Text } from '@/ui';
import { formatDate, formatRelativeDay } from '@/utils/format';

type Filter = { kind: 'all' } | { kind: 'kap' } | { kind: 'asset'; id: string };

/** Istanbul day heading for a group of headlines. */
function dayTitle(t: number, now = Date.now()): string {
  const rel = formatRelativeDay(t, now);
  if (rel.startsWith('Bugün')) return 'BUGÜN';
  if (rel.startsWith('Dün')) return 'DÜN';
  return formatDate(t);
}

/** Haberler: every headline about the holdings in the last two weeks, by day. */
export default function NewsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const items = useNewsStore((s) => s.items);
  const unread = useNewsStore((s) => s.unread);
  const scanning = useNewsStore((s) => s.scanning);
  const lastScan = useNewsStore((s) => s.lastScan);
  const failed = useNewsStore((s) => s.failed);
  const scan = useNewsStore((s) => s.scan);
  const reload = useNewsStore((s) => s.reload);
  const markAllRead = useNewsStore((s) => s.markAllRead);
  const enabled = useSettings((s) => s.newsEnabled);
  const open = useOpenNews();
  const { asset } = useLocalSearchParams<{ asset?: string }>();
  const [filter, setFilter] = useState<Filter>(
    asset ? { kind: 'asset', id: asset } : { kind: 'all' },
  );

  useEffect(() => {
    void reload();
  }, [reload]);

  // Holdings that have headlines, most headlines first.
  const assets = useMemo(() => {
    const count = new Map<string, number>();
    for (const n of items) for (const a of n.assets) count.set(a.id, (count.get(a.id) ?? 0) + 1);
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }, [items]);

  const shown = items.filter((n) =>
    filter.kind === 'all'
      ? true
      : filter.kind === 'kap'
        ? n.disclosure
        : n.assets.some((a) => a.id === filter.id),
  );
  const groups: { title: string; items: NewsItem[] }[] = [];
  for (const n of shown) {
    const title = dayTitle(n.publishedAt);
    const last = groups[groups.length - 1];
    if (last?.title === title) last.items.push(n);
    else groups.push({ title, items: [n] });
  }

  return (
    <Screen
      refreshing={scanning}
      onRefresh={enabled ? () => void scan(true) : undefined}
      header={
        <StackHeader
          title="Haberler"
          right={
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              {unread > 0 ? (
                <IconButton
                  icon={CheckCheck}
                  accessibilityLabel="Tümünü okundu say"
                  onPress={() => void markAllRead()}
                />
              ) : null}
              <IconButton
                icon={Settings2}
                accessibilityLabel="Haber ayarları"
                onPress={() => router.push('/ayarlar/haberler')}
              />
            </View>
          }
        />
      }>
      {items.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: space.sm }}
          style={{ marginHorizontal: -GUTTER }}>
          <View style={{ width: GUTTER - space.sm }} />
          <Chip
            label="Tümü"
            selected={filter.kind === 'all'}
            onPress={() => setFilter({ kind: 'all' })}
          />
          {items.some((n) => n.disclosure) ? (
            <Chip
              label="KAP bildirimleri"
              selected={filter.kind === 'kap'}
              onPress={() => setFilter({ kind: 'kap' })}
            />
          ) : null}
          {assets.map((id) => (
            <Chip
              key={id}
              label={badgeOf(id)}
              dotColor={colors.market[newsMarketOf(id)]}
              selected={filter.kind === 'asset' && filter.id === id}
              onPress={() => setFilter({ kind: 'asset', id })}
            />
          ))}
          <View style={{ width: GUTTER - space.sm }} />
        </ScrollView>
      ) : null}

      {!enabled ? (
        <EmptyState
          icon={BellOff}
          title="Haberler kapalı"
          message="Ayarlar › Haberler'den açabilirsin."
        />
      ) : groups.length === 0 ? (
        <EmptyState
          icon={Newspaper}
          title={scanning ? 'Taranıyor…' : 'Haber yok'}
          message={
            scanning
              ? 'Haber kaynakları okunuyor.'
              : 'Son iki haftada varlıklarınla ilgili bir haber çıkmadı. Kaynaklar birkaç saatte bir yeniden taranır.'
          }
        />
      ) : (
        groups.map((g) => (
          <View key={g.title} style={{ gap: space.sm }}>
            <SectionHeader title={g.title} style={{ paddingHorizontal: space.xs }} />
            <Card padding={0} style={{ paddingHorizontal: space.lg }}>
              <NewsRows items={g.items} onOpen={open} />
            </Card>
          </View>
        ))
      )}

      <View style={{ gap: space.xs, paddingHorizontal: space.xs, paddingBottom: space.lg }}>
        {lastScan ? (
          <Text variant="caption" tone="tertiary">
            Son tarama: {formatRelativeDay(lastScan)}. Aşağı çekerek şimdi tarayabilirsin.
          </Text>
        ) : null}
        {failed.length ? (
          <Text variant="caption" tone="warning">
            Okunamayan kaynak: {failed.map((f) => NEWS_SOURCE_NAME[f.source]).join(', ')}. Bir
            sonraki taramada yeniden denenecek.
          </Text>
        ) : null}
        <Text variant="caption" tone="tertiary">
          {NEWS_NOTE}
        </Text>
      </View>
    </Screen>
  );
}
