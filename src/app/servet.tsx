import { Car, Coins, HandCoins, House, Landmark, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { WealthItem, WealthKind } from '@/data/repo/wealth';
import { trDay } from '@/domain';
import { useNow } from '@/lib/useNow';
import { useWealth } from '@/state/wealth';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  Button,
  Card,
  Chip,
  IconWell,
  ListRow,
  Money,
  Screen,
  SectionHeader,
  Sheet,
  StackHeader,
  Text,
  TextField,
  toast,
} from '@/ui';
import { formatDate, parseDecimalInput, type CurrencyCode } from '@/utils/format';

const KIND: Record<WealthKind, { label: string; icon: LucideIcon; hint: string }> = {
  property: { label: 'Gayrimenkul', icon: House, hint: 'ör. Ev, arsa (bugünkü tahmini değer)' },
  vehicle: { label: 'Araç', icon: Car, hint: 'ör. Araba (ikinci el piyasa değeri)' },
  receivable: { label: 'Alacak', icon: HandCoins, hint: 'ör. Borç verdiğin para' },
  debt: { label: 'Borç', icon: Landmark, hint: 'ör. Konut kredisi (kalan anapara)' },
  other: { label: 'Diğer', icon: Coins, hint: 'ör. Koleksiyon, başka hesaplar' },
};
const KINDS = Object.keys(KIND) as WealthKind[];
/** A value older than this is worth a look. */
const STALE_DAYS = 180;

/**
 * Toplam Servet (docs/01-PROJE-DOKUMANI.md §6.25): the own portfolios, plus what the person owns
 * or owes outside them. These values are the person's estimates and stay out of every return.
 */
export default function NetWorthScreen() {
  const { colors } = useTheme();
  const { items, net, loaded, reload } = useWealth();
  const now = useNow(60 * 60_000);
  const [editing, setEditing] = useState<WealthItem | 'new' | null>(null);

  useEffect(() => {
    reload().catch(() => undefined);
  }, [reload]);

  const ageDays = (iso: string) => Math.floor((now - Date.parse(iso)) / 86_400_000);

  return (
    <Screen
      header={<StackHeader title="Toplam Servet" />}
      footer={
        <Button label="Varlık ya da borç ekle" fullWidth onPress={() => setEditing('new')} />
      }>
      {net ? (
        <Card style={{ gap: space.sm }}>
          <SectionHeader title="TOPLAM SERVET" />
          <Money value={net.total} variant="title1" />
          {net.portfolios.map((p) => (
            <Line key={p.id} label={p.name} value={p.value} />
          ))}
          <Line label="Diğer varlıklar" value={net.other} />
          {net.debts > 0 ? <Line label="Borçlar" value={-net.debts} /> : null}
          {net.unpriced.length > 0 ? (
            <Text variant="footnote" tone="secondary">
              {net.unpriced.map((w) => w.name).join(', ')}: kuru henüz yok, toplama girmedi.
            </Text>
          ) : null}
        </Card>
      ) : loaded ? (
        <Card style={{ gap: space.sm }}>
          <Text variant="callout">Portföyler dışındakileri de ekle</Text>
          <Text variant="footnote" tone="secondary">
            Ev, araba, alacak ya da kredi gibi kalemleri eklediğinde portföylerinle birlikte toplam
            servetin burada ve Portföy ekranında görünür.
          </Text>
        </Card>
      ) : null}

      {items.length > 0 ? (
        <View>
          <SectionHeader title="DİĞER VARLIKLAR VE BORÇLAR" style={{ marginBottom: space.sm }} />
          <View
            style={{
              backgroundColor: colors.surfaceAlt,
              borderRadius: radius.lg,
              paddingHorizontal: space.lg,
            }}>
            {items.map((w) => {
              const k = KIND[w.kind];
              const age = ageDays(w.updatedAt);
              const debt = w.kind === 'debt';
              return (
                <ListRow
                  key={w.id}
                  title={w.name}
                  subtitle={`${k.label} · ${formatDate(`${trDay(w.updatedAt)}T12:00:00Z`)}${
                    age > STALE_DAYS ? ' · güncellemeyi düşün' : ''
                  }`}
                  leading={
                    <IconWell background={debt ? colors.downSoft : colors.neutralSoft}>
                      <k.icon
                        size={18}
                        color={debt ? colors.down : colors.textSecondary}
                        strokeWidth={2.4}
                      />
                    </IconWell>
                  }
                  trailing={
                    <Money
                      value={debt ? -Number(w.value) : Number(w.value)}
                      currency={w.currency as CurrencyCode}
                      variant="numS"
                      decimals={0}
                    />
                  }
                  onPress={() => setEditing(w)}
                />
              );
            })}
          </View>
        </View>
      ) : null}

      <Text variant="footnote" tone="tertiary">
        Bu kalemlerin değerini sen girersin ve sen güncellersin; getiri, K/Z, dağılım ve analizlere
        girmez. Dövizli kalemler son kurla TL’ye çevrilir. Portföyler bugünkü değeriyle sayılır
        (örnek portföy hariç).
      </Text>

      <ItemSheet
        item={editing}
        onClose={() => setEditing(null)}
        key={editing === null ? 'none' : editing === 'new' ? 'new' : editing.id}
      />
    </Screen>
  );
}

function Line({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text variant="subhead" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </Text>
      <Money value={value} variant="numS" />
    </View>
  );
}

/** Add or change one item; a second tap on Sil deletes it. */
function ItemSheet({ item, onClose }: { item: WealthItem | 'new' | null; onClose: () => void }) {
  const save = useWealth((s) => s.save);
  const remove = useWealth((s) => s.remove);
  const old = item && item !== 'new' ? item : null;
  const [kind, setKind] = useState<WealthKind>(old?.kind ?? 'property');
  const [name, setName] = useState(old?.name ?? '');
  const [value, setValue] = useState(old ? old.value.replace('.', ',') : '');
  const [currency, setCurrency] = useState<CurrencyCode>((old?.currency as CurrencyCode) ?? 'TRY');
  const [note, setNote] = useState(old?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError(null);
    const v = parseDecimalInput(value);
    if (!name.trim()) return setError('Bir ad yaz.');
    if (v === null || Number(v) < 0) return setError('Değeri yaz (sıfır ya da daha büyük).');
    setBusy(true);
    await save({ id: old?.id, kind, name, value: v, currency, note });
    setBusy(false);
    toast.show({ message: old ? 'Güncellendi' : 'Eklendi', tone: 'success' });
    onClose();
  };

  const del = async () => {
    if (!old) return;
    if (!confirming) return setConfirming(true);
    await remove(old.id);
    toast.show({ message: `${old.name} silindi` });
    onClose();
  };

  return (
    <Sheet
      visible={item !== null}
      onClose={onClose}
      title={old ? old.name : 'Varlık ya da borç ekle'}
      subtitle={KIND[kind].hint}
      scroll>
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {KINDS.map((k) => (
            <Chip key={k} label={KIND[k].label} selected={kind === k} onPress={() => setKind(k)} />
          ))}
        </View>
        <TextField label="Ad" value={name} onChangeText={setName} placeholder="ör. Ev" />
        <TextField
          label={kind === 'debt' ? 'Kalan borç' : 'Bugünkü değer'}
          value={value}
          onChangeText={setValue}
          placeholder="0"
          keyboardType="decimal-pad"
        />
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          {(['TRY', 'USD', 'EUR'] as const).map((c) => (
            <Chip
              key={c}
              label={c === 'TRY' ? 'TL' : c}
              selected={currency === c}
              onPress={() => setCurrency(c)}
            />
          ))}
        </View>
        <TextField
          label="Not (isteğe bağlı)"
          value={note}
          onChangeText={setNote}
          placeholder="ör. ekspertiz değeri"
        />
        {error ? (
          <Text variant="footnote" tone="down">
            {error}
          </Text>
        ) : null}
        <Button label="Kaydet" fullWidth disabled={busy} onPress={submit} />
        {old ? (
          <Button
            label={confirming ? 'Silmek için tekrar dokun' : 'Sil'}
            variant={confirming ? 'danger' : 'ghost'}
            fullWidth
            onPress={del}
          />
        ) : null}
      </View>
    </Sheet>
  );
}
