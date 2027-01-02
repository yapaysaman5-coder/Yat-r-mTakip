import { useRouter } from 'expo-router';
import {
  ArrowDown,
  ArrowUp,
  ChartCandlestick,
  FolderInput,
  ShoppingCart,
  Trash2,
} from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { changeRatio, formatInstrumentPrice, quoteStatus } from '@/components/marketFormat';
import { searchInstruments, type SearchResult } from '@/data/market/search';
import { holdingMarketOf } from '@/data/view/assetKind';
import { useNow } from '@/lib/useNow';
import { useMarketStore, type WatchItem } from '@/state/market';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  AssetAvatar,
  ChangeBadge,
  Chip,
  IconWell,
  ListRow,
  PressableScale,
  Sheet,
  Sparkline,
  Text,
  TextField,
  toast,
} from '@/ui';
import { formatDayMonthShort, formatPercent } from '@/utils/format';

export const MARKET_FILTERS = [
  { key: undefined, label: 'Tümü' },
  { key: 'BIST', label: 'BIST' },
  { key: 'US', label: 'ABD' },
  { key: 'CRYPTO', label: 'Kripto' },
] as const;

/** How the price moved since the instrument was put on the list (null: not known). */
export function sinceAdded(item: WatchItem): number | null {
  if (!item.quote || !item.addedPrice || item.addedPrice <= 0) return null;
  return item.quote.price / item.addedPrice - 1;
}

/** One watched instrument: name, price status, mini chart, price and the day's change. */
export function WatchRow({
  item,
  onPress,
  onLongPress,
}: {
  item: WatchItem;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const { colors } = useTheme();
  const now = useNow();
  const { instrument: inst, quote, spark } = item;
  const ratio = changeRatio(quote);
  const since = sinceAdded(item);
  const trend = spark.length > 1 && spark[spark.length - 1] < spark[0] ? colors.down : colors.up;
  return (
    <PressableScale
      onPress={onPress}
      onLongPress={onLongPress}
      haptic="selection"
      highlight
      accessibilityRole="button"
      accessibilityLabel={[
        inst.name,
        quote ? formatInstrumentPrice(inst, quote.price) : 'fiyat yok',
        ratio !== null ? formatPercent(ratio, { sign: 'always' }) : '',
      ]
        .filter(Boolean)
        .join(', ')}
      accessibilityHint="Grafiğini açar. Basılı tutup sürükleyince taşır, bırakınca seçenekler açılır"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        // Tight: on a 360 dp phone the name and the status need the room.
        gap: space.sm,
        paddingVertical: space.md,
      }}>
      <AssetAvatar
        symbol={inst.symbol.replace(/\W/g, '').slice(0, 4)}
        market={holdingMarketOf(inst.market)}
        size={38}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {inst.name}
        </Text>
        {since !== null && item.addedAt ? (
          // The change first: a narrow row cuts the words, not the number.
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            <Text
              variant="caption"
              tone={Math.abs(since) < 0.00005 ? 'secondary' : since > 0 ? 'up' : 'down'}>
              {formatPercent(since, { decimals: 1, sign: 'always' })}
            </Text>
            {` · eklendi ${formatDayMonthShort(item.addedAt)}`}
          </Text>
        ) : (
          <Text variant="caption" tone="secondary" numberOfLines={2}>
            {quoteStatus(inst, quote, now)}
          </Text>
        )}
      </View>
      {spark.length > 1 ? <Sparkline values={spark} color={trend} width={40} height={24} /> : null}
      <View style={{ alignItems: 'flex-end', gap: 4, minWidth: 80 }}>
        <Text variant="numM">{quote ? formatInstrumentPrice(inst, quote.price) : '—'}</Text>
        {ratio !== null ? <ChangeBadge value={ratio} /> : null}
      </View>
    </PressableScale>
  );
}

/** Sembol ara: anything priced (BIST, US, crypto, funds, currencies, gold, indices). */
export function WatchSearchSheet({
  visible,
  onClose,
  groupId = null,
  groupName,
}: {
  visible: boolean;
  onClose: () => void;
  /** Where new instruments go (null: the top of the list). */
  groupId?: string | null;
  groupName?: string;
}) {
  const { colors } = useTheme();
  const [query, setQuery] = useState('');
  const [market, setMarket] = useState<(typeof MARKET_FILTERS)[number]['key']>(undefined);
  const addWatch = useMarketStore((s) => s.addWatch);
  const watched = useMarketStore((s) => s.watchlist);
  const results = searchInstruments(query, { market, limit: 12 });

  const add = async (r: SearchResult) => {
    await addWatch(r.id, groupId);
    toast.show({
      message: `${r.symbol} ${groupName ? `“${groupName}” grubuna` : 'izleme listesine'} eklendi`,
      tone: 'success',
    });
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={groupName ? `${groupName} grubuna ekle` : 'İzleme listesine ekle'}
      subtitle="BIST, ABD hisseleri, kripto, döviz, altın ve endeksler"
      scroll>
      <View style={{ gap: space.md }}>
        <TextField
          label="Sembol veya ad"
          value={query}
          onChangeText={setQuery}
          placeholder="ör. THYAO, Apple, BTC, Russell"
        />
        <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
          {MARKET_FILTERS.map((f) => (
            <Chip
              key={f.label}
              label={f.label}
              size="sm"
              selected={market === f.key}
              onPress={() => setMarket(f.key)}
            />
          ))}
        </View>
        <View
          style={{
            backgroundColor: colors.surfaceAlt,
            borderRadius: radius.lg,
            paddingHorizontal: space.md,
          }}>
          {results.map((r, i) => {
            const inList = watched.some((w) => w.instrument.id === r.id);
            return (
              <PressableScale
                highlight
                key={r.id}
                onPress={() => (inList ? undefined : add(r))}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={`${r.symbol} ekle`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.md,
                  paddingVertical: space.sm + 2,
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: colors.border,
                }}>
                <View style={{ flex: 1 }}>
                  <Text variant="callout" numberOfLines={1}>
                    {r.symbol} · {r.name}
                  </Text>
                  <Text variant="caption" tone="tertiary" numberOfLines={1}>
                    {r.unverified
                      ? `${marketLabel(r.market)} · katalogda yok, fiyat kaynağı doğrular`
                      : [marketLabel(r.market), r.detail].filter(Boolean).join(' · ')}
                  </Text>
                </View>
                <Text variant="caption" tone={inList ? 'tertiary' : 'accent'}>
                  {inList ? 'Listede' : 'Ekle'}
                </Text>
              </PressableScale>
            );
          })}
          {query.trim() && results.length === 0 ? (
            <Text variant="footnote" tone="tertiary" style={{ paddingVertical: space.md }}>
              Sonuç yok.
            </Text>
          ) : null}
          {!query.trim() ? (
            <Text variant="footnote" tone="tertiary" style={{ paddingVertical: space.md }}>
              Yazmaya başla: arama telefonda, internet olmadan da çalışır.
            </Text>
          ) : null}
        </View>
      </View>
    </Sheet>
  );
}

const marketLabel = (m: string) =>
  m === 'BIST'
    ? 'BIST'
    : m === 'US'
      ? 'ABD'
      : m === 'CRYPTO'
        ? 'Kripto'
        : m === 'FUND'
          ? 'Fon'
          : m === 'FX'
            ? 'Döviz'
            : 'Piyasa';

/** Basılı tutunca: open, move to a group, up or down, buy, take off the list. */
export function WatchItemMenu({ item, onClose }: { item: WatchItem | null; onClose: () => void }) {
  const { colors } = useTheme();
  const router = useRouter();
  const groups = useMarketStore((s) => s.watchGroups);
  const list = useMarketStore((s) => s.watchlist);
  const moveWatch = useMarketStore((s) => s.moveWatch);
  const removeWatch = useMarketStore((s) => s.removeWatch);
  const [moving, setMoving] = useState(false);
  if (!item) return <Sheet visible={false} onClose={onClose} />;
  const inst = item.instrument;
  const siblings = list.filter((w) => w.groupId === item.groupId);
  const at = siblings.findIndex((w) => w.instrument.id === inst.id);
  const icon = (I: typeof Trash2, color: string, bg: string) => (
    <IconWell background={bg}>
      <I size={18} color={color} strokeWidth={2.4} />
    </IconWell>
  );
  const close = () => {
    setMoving(false);
    onClose();
  };
  const run = (fn: () => unknown) => () => {
    close();
    void fn();
  };
  const box = {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    paddingHorizontal: space.lg,
  };
  if (moving) {
    const targets: { id: string | null; name: string }[] = [
      { id: null, name: 'Grupsuz (listenin başı)' },
      ...groups.map((g) => ({ id: g.id, name: g.name })),
    ];
    return (
      <Sheet visible onClose={close} title="Gruba taşı" subtitle={inst.name}>
        <View style={box}>
          {targets.map((t) => (
            <ListRow
              key={t.id ?? 'top'}
              title={t.name}
              subtitle={t.id === item.groupId ? 'Şu an burada' : undefined}
              onPress={run(() => moveWatch(inst.id, t.id, Number.MAX_SAFE_INTEGER))}
            />
          ))}
        </View>
      </Sheet>
    );
  }
  return (
    <Sheet visible onClose={close} title={inst.name} subtitle={inst.symbol}>
      <View style={box}>
        <ListRow
          title="Grafiği aç"
          subtitle="İzlemeye aldığın an grafikte artıyla işaretli"
          leading={icon(ChartCandlestick, colors.accent, colors.accentSoft)}
          showChevron
          onPress={run(() => router.push(`/varlik/${encodeURIComponent(inst.id)}`))}
        />
        <ListRow
          title="Gruba taşı"
          leading={icon(FolderInput, colors.accent2, colors.accent2Soft)}
          showChevron
          onPress={() => setMoving(true)}
        />
        {at > 0 ? (
          <ListRow
            title="Yukarı taşı"
            leading={icon(ArrowUp, colors.textSecondary, colors.neutralSoft)}
            onPress={run(() => moveWatch(inst.id, item.groupId, at - 1))}
          />
        ) : null}
        {at >= 0 && at < siblings.length - 1 ? (
          <ListRow
            title="Aşağı taşı"
            leading={icon(ArrowDown, colors.textSecondary, colors.neutralSoft)}
            onPress={run(() => moveWatch(inst.id, item.groupId, at + 1))}
          />
        ) : null}
        {/^(BIST|US|CRYPTO|FUND|FX):/.test(inst.id) ? (
          <ListRow
            title="Al"
            leading={icon(ShoppingCart, colors.up, colors.upSoft)}
            showChevron
            onPress={run(() =>
              router.push({ pathname: '/islem/al-sat', params: { side: 'BUY', assetId: inst.id } }),
            )}
          />
        ) : null}
        <ListRow
          title="Listeden çıkar"
          leading={icon(Trash2, colors.down, colors.downSoft)}
          onPress={run(async () => {
            await removeWatch(inst.id);
            toast.show({ message: `${inst.symbol} listeden çıkarıldı` });
          })}
        />
      </View>
    </Sheet>
  );
}
