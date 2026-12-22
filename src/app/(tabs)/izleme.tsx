import { useRouter } from 'expo-router';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Eye,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { WatchNewsCard } from '@/components/news/NewsList';
import { WatchItemMenu, WatchRow, WatchSearchSheet } from '@/components/watch/WatchParts';
import type { WatchGroup } from '@/data/repo/market';
import { useMarketStore, type WatchItem } from '@/state/market';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  IconWell,
  ListRow,
  LiveDot,
  PressableScale,
  Screen,
  Sheet,
  TabHeader,
  Text,
  TextField,
} from '@/ui';
import { formatDateTime, formatTime } from '@/utils/format';

/**
 * İzleme (docs/01-PROJE-DOKUMANI.md §6.19): instruments the person follows without holding
 * them, in groups of their own (like TradingView's sections). A tap opens the chart, where the
 * moment it was put on the list is marked; the headlines about them come under the list.
 */
export default function WatchScreen() {
  const items = useMarketStore((s) => s.watchlist);
  const groups = useMarketStore((s) => s.watchGroups);
  const refreshNow = useMarketStore((s) => s.refreshNow);
  const [search, setSearch] = useState<{ groupId: string | null; name?: string } | null>(null);
  const [menu, setMenu] = useState<WatchItem | null>(null);
  const [groupMenu, setGroupMenu] = useState<WatchGroup | null>(null);
  const [naming, setNaming] = useState<{ group: WatchGroup | null } | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = async () => {
    setRefreshing(true);
    await refreshNow();
    setRefreshing(false);
  };
  const top = items.filter((w) => w.groupId === null || !groups.some((g) => g.id === w.groupId));

  return (
    <Screen
      withTabBar
      refreshing={refreshing}
      onRefresh={refresh}
      header={
        <TabHeader
          title="İzleme"
          right={
            <>
              <IconButton
                icon={FolderPlus}
                accessibilityLabel="Grup başlığı ekle"
                onPress={() => setNaming({ group: null })}
              />
              <IconButton
                icon={Search}
                accessibilityLabel="Sembol ara ve ekle"
                onPress={() => setSearch({ groupId: null })}
              />
            </>
          }
        />
      }>
      <StatusStrip refreshing={refreshing} />

      {items.length === 0 && groups.length === 0 ? (
        <EmptyState
          icon={Eye}
          title="İzleme listen boş"
          message="Takip etmek istediğin hisse, coin, döviz, altın veya endeksi ara ve ekle. Eklediğin an grafiğinde işaretlenir."
          actionLabel="Sembol ara"
          onAction={() => setSearch({ groupId: null })}
        />
      ) : (
        <Card padding={0} style={{ paddingHorizontal: space.lg, paddingVertical: space.xs }}>
          <Rows items={top} onMenu={setMenu} />
          {groups.map((g) => (
            <GroupSection
              key={g.id}
              group={g}
              items={items.filter((w) => w.groupId === g.id)}
              first={top.length === 0 && g.id === groups[0].id}
              onMenu={setMenu}
              onGroupMenu={() => setGroupMenu(g)}
              onAdd={() => setSearch({ groupId: g.id, name: g.name })}
            />
          ))}
        </Card>
      )}

      {items.length || groups.length ? (
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button
            label="Sembol ekle"
            icon={Plus}
            variant="secondary"
            style={{ flex: 1 }}
            fullWidth
            onPress={() => setSearch({ groupId: null })}
          />
          <Button
            label="Grup başlığı"
            icon={FolderPlus}
            variant="secondary"
            style={{ flex: 1 }}
            fullWidth
            onPress={() => setNaming({ group: null })}
          />
        </View>
      ) : null}
      <Text variant="caption" tone="tertiary" style={{ paddingHorizontal: space.xs }}>
        Basılı tut: gruba taşı, sırala, listeden çıkar. Satırdaki “eklendi” yüzdesi, listeye
        eklediğin andan bu yana fiyat değişimidir; sağdaki rozet günün değişimi.
      </Text>

      <WatchNewsCard assetIds={items.map((w) => w.instrument.id)} />

      <WatchSearchSheet
        visible={search !== null}
        onClose={() => setSearch(null)}
        groupId={search?.groupId ?? null}
        groupName={search?.name}
      />
      <WatchItemMenu item={menu} onClose={() => setMenu(null)} />
      <GroupMenu
        group={groupMenu}
        onClose={() => setGroupMenu(null)}
        onRename={(g) => setNaming({ group: g })}
      />
      <GroupNameSheet
        visible={naming !== null}
        group={naming?.group ?? null}
        onClose={() => setNaming(null)}
      />
    </Screen>
  );
}

function StatusStrip({ refreshing }: { refreshing: boolean }) {
  const { colors } = useTheme();
  const online = useMarketStore((s) => s.online);
  const lastUpdate = useMarketStore((s) => s.lastUpdate);
  const mock = useMarketStore((s) => s.mock);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: online === false ? colors.downSoft : colors.surfaceAlt,
      }}>
      <LiveDot status={mock ? 'sample' : online === false ? 'offline' : 'live'} showLabel={false} />
      <Text variant="footnote" style={{ flex: 1 }}>
        {mock
          ? 'Web önizlemesi: kurgusal fiyatlar. Telefonda gerçek fiyatlar gelir.'
          : online === false
            ? `İnternet yok. Son kaydedilen fiyatlar gösteriliyor${lastUpdate ? ` (${formatDateTime(lastUpdate)})` : ''}.`
            : refreshing
              ? 'Yenileniyor…'
              : lastUpdate
                ? `Son güncelleme ${formatTime(lastUpdate)}. BIST 15 dk gecikmeli, diğerleri anlık.`
                : 'Fiyatlar alınıyor…'}
      </Text>
    </View>
  );
}

function Rows({
  items,
  onMenu,
  hairlineFirst = false,
}: {
  items: readonly WatchItem[];
  onMenu: (w: WatchItem) => void;
  hairlineFirst?: boolean;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  return (
    <>
      {items.map((item, i) => (
        <View key={item.instrument.id}>
          {i > 0 || hairlineFirst ? (
            <View style={{ height: 1, backgroundColor: colors.border, marginLeft: 52 }} />
          ) : null}
          <WatchRow
            item={item}
            onPress={() => router.push(`/varlik/${encodeURIComponent(item.instrument.id)}`)}
            onLongPress={() => onMenu(item)}
          />
        </View>
      ))}
    </>
  );
}

/** A group's title row (tap: fold or unfold) and, unfolded, its instruments. */
function GroupSection({
  group,
  items,
  first,
  onMenu,
  onGroupMenu,
  onAdd,
}: {
  group: WatchGroup;
  items: readonly WatchItem[];
  first: boolean;
  onMenu: (w: WatchItem) => void;
  onGroupMenu: () => void;
  onAdd: () => void;
}) {
  const { colors } = useTheme();
  const toggle = useMarketStore((s) => s.toggleWatchGroup);
  const Chevron = group.collapsed ? ChevronRight : ChevronDown;
  return (
    <View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.sm,
          paddingTop: first ? space.sm : space.lg,
          paddingBottom: space.xs,
          borderTopWidth: first ? 0 : 1,
          borderTopColor: colors.border,
        }}>
        <PressableScale
          onPress={() => void toggle(group.id)}
          haptic="selection"
          accessibilityRole="button"
          accessibilityState={{ expanded: !group.collapsed }}
          accessibilityLabel={`${group.name} grubu, ${items.length} sembol`}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
          <Chevron size={16} color={colors.textTertiary} strokeWidth={2.4} />
          <Text variant="overline" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
            {group.name.toLocaleUpperCase('tr')}
          </Text>
          <Text variant="overline" tone="tertiary">
            · {items.length}
          </Text>
        </PressableScale>
        <IconButton
          icon={Plus}
          size={30}
          accessibilityLabel={`${group.name} grubuna ekle`}
          onPress={onAdd}
        />
        <IconButton
          icon={MoreHorizontal}
          size={30}
          accessibilityLabel={`${group.name} grubu seçenekleri`}
          onPress={onGroupMenu}
        />
      </View>
      {group.collapsed ? null : items.length ? (
        <Rows items={items} onMenu={onMenu} />
      ) : (
        <Text variant="footnote" tone="tertiary" style={{ paddingVertical: space.md }}>
          Bu grup boş. Sağdaki artıyla sembol ekle ya da bir sembolü basılı tutup buraya taşı.
        </Text>
      )}
    </View>
  );
}

function GroupMenu({
  group,
  onClose,
  onRename,
}: {
  group: WatchGroup | null;
  onClose: () => void;
  onRename: (g: WatchGroup) => void;
}) {
  const { colors } = useTheme();
  const groups = useMarketStore((s) => s.watchGroups);
  const shift = useMarketStore((s) => s.shiftWatchGroup);
  const remove = useMarketStore((s) => s.deleteWatchGroup);
  if (!group) return <Sheet visible={false} onClose={onClose} />;
  const at = groups.findIndex((g) => g.id === group.id);
  const icon = (I: typeof Trash2, color: string, bg: string): ReactNode => (
    <IconWell background={bg}>
      <I size={18} color={color} strokeWidth={2.4} />
    </IconWell>
  );
  const run = (fn: () => unknown) => () => {
    onClose();
    void fn();
  };
  return (
    <Sheet visible onClose={onClose} title={group.name} subtitle="Grup başlığı">
      <View
        style={{
          backgroundColor: colors.surfaceAlt,
          borderRadius: radius.lg,
          paddingHorizontal: space.lg,
        }}>
        <ListRow
          title="Yeniden adlandır"
          leading={icon(Pencil, colors.accent, colors.accentSoft)}
          onPress={run(() => onRename(group))}
        />
        {at > 0 ? (
          <ListRow
            title="Yukarı taşı"
            leading={icon(ArrowUp, colors.textSecondary, colors.neutralSoft)}
            onPress={run(() => shift(group.id, -1))}
          />
        ) : null}
        {at < groups.length - 1 ? (
          <ListRow
            title="Aşağı taşı"
            leading={icon(ArrowDown, colors.textSecondary, colors.neutralSoft)}
            onPress={run(() => shift(group.id, 1))}
          />
        ) : null}
        <ListRow
          title="Grubu sil"
          subtitle="İçindeki semboller listede kalır, başa taşınır"
          leading={icon(Trash2, colors.down, colors.downSoft)}
          onPress={run(() => remove(group.id))}
        />
      </View>
    </Sheet>
  );
}

function GroupNameSheet({
  visible,
  group,
  onClose,
}: {
  visible: boolean;
  group: WatchGroup | null;
  onClose: () => void;
}) {
  const add = useMarketStore((s) => s.addWatchGroup);
  const rename = useMarketStore((s) => s.renameWatchGroup);
  const [name, setName] = useState('');
  const [shownFor, setShownFor] = useState<string | null>(null);
  const key = visible ? (group?.id ?? 'new') : null;
  if (key !== shownFor) {
    setShownFor(key);
    setName(group?.name ?? '');
  }
  const save = async () => {
    const n = name.trim().slice(0, 40);
    if (!n) return;
    if (group) await rename(group.id, n);
    else await add(n);
    onClose();
  };
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={group ? 'Grubu yeniden adlandır' : 'Grup başlığı ekle'}
      subtitle="Ör. Bankalar, Teknoloji, Altcoinler, Takipte">
      <View style={{ gap: space.md }}>
        <TextField
          label="Grup adı"
          value={name}
          onChangeText={setName}
          placeholder="ör. Bankalar"
        />
        <Button
          label={group ? 'Kaydet' : 'Ekle'}
          fullWidth
          onPress={save}
          disabled={!name.trim()}
        />
      </View>
    </Sheet>
  );
}
