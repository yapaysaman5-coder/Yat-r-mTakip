import { useRouter } from 'expo-router';
import { FileText, Newspaper } from 'lucide-react-native';
import { Linking, View } from 'react-native';

import { NEWS_SOURCE_NAME } from '@/data/news/feeds';
import type { NewsItem } from '@/data/news/types';
import { holdingMarketOf } from '@/data/view/assetKind';
import { useNewsStore } from '@/state/news';
import { useSettings } from '@/state/settings';
import { alpha } from '@/theme/themes';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Card, PressableScale, SectionHeader, Text, toast } from '@/ui';
import { formatRelativeDay } from '@/utils/format';

/** The short name of a holding on a headline's badge. */
export function badgeOf(assetId: string): string {
  const id = assetId.replace(/^demo:/, '');
  const [market, code = id] = id.split(':');
  if (market === 'FX') return code.slice(0, 3);
  if (id === 'COMMODITY:GAU') return 'Altın';
  if (id === 'COMMODITY:XAG') return 'Gümüş';
  return code;
}

/** The market a holding's colour comes from. */
export const newsMarketOf = (assetId: string) =>
  holdingMarketOf(assetId.replace(/^demo:/, '').split(':')[0]);

/** Opens a headline at its source and marks it read. */
export function useOpenNews() {
  const markRead = useNewsStore((s) => s.markRead);
  return (item: NewsItem) => {
    void markRead([item.id]);
    Linking.openURL(item.link).catch(() => toast.show({ message: 'Bağlantı açılamadı' }));
  };
}

/**
 * One headline: the title (bold while unread), the holdings it is about, where and when it was
 * published. A tap opens it at the source.
 */
export function NewsRow({
  item,
  onOpen,
  showAssets = true,
}: {
  item: NewsItem;
  onOpen: (item: NewsItem) => void;
  showAssets?: boolean;
}) {
  const { colors } = useTheme();
  const sources = [item.source, ...(item.alsoIn ?? [])].map((s) => NEWS_SOURCE_NAME[s]);
  const where = sources.length > 2 ? `${sources[0]} +${sources.length - 1}` : sources.join(', ');
  const Icon = item.disclosure ? FileText : Newspaper;
  return (
    <PressableScale
      highlight
      onPress={() => onOpen(item)}
      haptic="selection"
      accessibilityRole="link"
      accessibilityLabel={`${item.read ? '' : 'Okunmadı. '}${item.title}. ${where}, ${formatRelativeDay(item.publishedAt)}`}
      accessibilityHint="Haberi kaynağında açar"
      style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.md }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: radius.xs + 2,
          backgroundColor: item.disclosure ? colors.accent2Soft : colors.accentSoft,
          alignItems: 'center',
          justifyContent: 'center',
          marginTop: 2,
        }}>
        <Icon
          size={16}
          color={item.disclosure ? colors.accent2 : colors.accent}
          strokeWidth={2.2}
        />
        {item.read ? null : (
          <View
            style={{
              position: 'absolute',
              top: -2,
              right: -2,
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: colors.accent,
              borderWidth: 2,
              borderColor: colors.surface,
            }}
          />
        )}
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        <Text variant={item.read ? 'body' : 'bodyStrong'} numberOfLines={3}>
          {item.title}
        </Text>
        {item.label ? (
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {item.label}
          </Text>
        ) : null}
        <View
          style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space.xs }}>
          {showAssets
            ? item.assets.slice(0, 3).map((a) => {
                const tint = colors.market[newsMarketOf(a.id)];
                return (
                  <View
                    key={a.id}
                    style={{
                      paddingHorizontal: 6,
                      paddingVertical: 1,
                      borderRadius: 6,
                      backgroundColor: alpha(tint, 0.16),
                    }}>
                    <Text variant="caption" color={tint}>
                      {badgeOf(a.id)}
                    </Text>
                  </View>
                );
              })
            : null}
          <Text variant="caption" tone="tertiary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {where} · {formatRelativeDay(item.publishedAt)}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

/** Rows with hairlines between them. */
export function NewsRows({
  items,
  onOpen,
  showAssets,
}: {
  items: readonly NewsItem[];
  onOpen: (item: NewsItem) => void;
  showAssets?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <>
      {items.map((n, i) => (
        <View key={n.id}>
          {i > 0 ? (
            <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 44 }} />
          ) : null}
          <NewsRow item={n} onOpen={onOpen} showAssets={showAssets} />
        </View>
      ))}
    </>
  );
}

/** Headlines worth the home screen: named by the source or in the title, the newest first. */
export function homeHeadlines(items: readonly NewsItem[], now = Date.now()): NewsItem[] {
  const recent = items.filter((n) => now - n.publishedAt <= 3 * 86_400_000);
  const strong = recent.filter((n) => n.assets.some((a) => a.strength !== 'summary'));
  return (strong.length ? strong : recent).slice(0, 4);
}

export const NEWS_NOTE =
  'Başlıklar kaynak sitelerden otomatik olarak varlıklarınla eşleştirilir; yorum içermez ve yatırım tavsiyesi değildir.';

/** Ana ekran: headlines about the holdings, under the portfolio. */
export function NewsCard() {
  const heldIds = useNewsStore((s) => s.heldIds);
  return (
    <NewsSection
      title="PORTFÖYÜNLE İLGİLİ HABERLER"
      assetIds={heldIds}
      list="portfoy"
      empty="Son günlerde varlıklarınla ilgili bir haber çıkmadı."
    />
  );
}

/** İzleme: headlines about the watched instruments, under the list. */
export function WatchNewsCard({ assetIds }: { assetIds: readonly string[] }) {
  if (assetIds.length === 0) return null;
  return (
    <NewsSection
      title="İZLEDİKLERİNLE İLGİLİ HABERLER"
      assetIds={assetIds}
      list="izleme"
      empty="Son günlerde izlediklerinle ilgili bir haber çıkmadı."
    />
  );
}

/** A card of the latest headlines about some instruments, with a link to all of them. */
function NewsSection({
  title,
  assetIds,
  list,
  empty,
}: {
  title: string;
  assetIds: readonly string[];
  list: 'portfoy' | 'izleme';
  empty: string;
}) {
  const router = useRouter();
  const enabled = useSettings((s) => s.newsEnabled);
  const all = useNewsStore((s) => s.items);
  const scanning = useNewsStore((s) => s.scanning);
  const lastScan = useNewsStore((s) => s.lastScan);
  const sample = useNewsStore((s) => s.sample);
  const open = useOpenNews();
  if (!enabled) return null;
  const ids = new Set(assetIds);
  const items = all.filter((n) => n.assets.some((a) => ids.has(a.id)));
  const unread = items.filter((n) => !n.read).length;
  const shown = homeHeadlines(items);
  return (
    <View style={{ gap: space.md }}>
      <SectionHeader
        title={unread > 0 ? `${title} · ${unread} YENİ` : title}
        actionLabel={items.length ? 'Tümü' : undefined}
        onAction={() => router.push({ pathname: '/haberler', params: { liste: list } })}
      />
      <Card padding={0} style={{ paddingHorizontal: space.lg }}>
        {shown.length ? (
          <NewsRows items={shown} onOpen={open} />
        ) : (
          <View style={{ paddingVertical: space.lg, gap: space.xs }}>
            <Text variant="body" tone="secondary">
              {scanning ? 'Haber kaynakları taranıyor…' : empty}
            </Text>
            {lastScan && !scanning ? (
              <Text variant="caption" tone="tertiary">
                Son tarama: {formatRelativeDay(lastScan)}
              </Text>
            ) : null}
          </View>
        )}
      </Card>
      {sample ? (
        <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: space.xs }}>
          Web önizlemesi: örnek başlıklar. Telefonda KAP, Bloomberg HT, AA ve kripto haber siteleri
          taranır.
        </Text>
      ) : null}
    </View>
  );
}

/** Varlık detayı: the latest headlines about one holding. */
export function AssetNews({ assetId }: { assetId: string }) {
  const router = useRouter();
  const enabled = useSettings((s) => s.newsEnabled);
  const items = useNewsStore((s) => s.items);
  const open = useOpenNews();
  const mine = items.filter((n) => n.assets.some((a) => a.id === assetId));
  if (!enabled || mine.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader
        title="HABERLER"
        actionLabel={mine.length > 3 ? `Tümü (${mine.length})` : undefined}
        onAction={() => router.push({ pathname: '/haberler', params: { asset: assetId } })}
        style={{ paddingHorizontal: space.xs }}
      />
      <Card padding={0} style={{ paddingHorizontal: space.lg }}>
        <NewsRows items={mine.slice(0, 3)} onOpen={open} showAssets={false} />
      </Card>
      <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: space.xs }}>
        {NEWS_NOTE}
      </Text>
    </View>
  );
}
