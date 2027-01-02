import { useLocalSearchParams, useRouter } from 'expo-router';
import { Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AssetPicker } from '@/components/form/AssetPicker';
import { parseDay } from '@/components/form/DateChoice';
import { Footnote } from '@/components/science/bits';
import { getDatabase } from '@/data/database';
import { getMarketRouter } from '@/data/market';
import { BES_ERROR, createBesPortfolio, updateBesContract } from '@/data/service/bes';
import { BES_RULES } from '@/data/view/besView';
import { trDay } from '@/domain';
import { usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  AssetAvatar,
  Button,
  Card,
  PressableScale,
  Screen,
  SectionHeader,
  StackHeader,
  Text,
  TextField,
  toast,
} from '@/ui';
import { formatDate, formatNumber, parseNumberInput, withPossessive } from '@/utils/format';

interface Row {
  code: string;
  name: string;
  share: string;
  units: string;
}

const showDay = (iso?: string) => (iso ? formatDate(`${iso}T12:00:00Z`) : '');

/**
 * BES sözleşmesi: a new BES portfolio (with today's balance, optionally) or the contract of the
 * active one. The funds come from TEFAS's pension fund list.
 */
export default function BesSetupScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { duzenle } = useLocalSearchParams<{ duzenle?: string }>();
  const view = usePortfolioView();
  const reload = usePortfolioStore((s) => s.reload);
  const select = usePortfolioStore((s) => s.select);
  const editing = duzenle ? view.portfolio.bes : undefined;

  const [name, setName] = useState('Bireysel Emeklilik');
  const [company, setCompany] = useState(editing?.company ?? '');
  const [start, setStart] = useState(showDay(editing?.startDate));
  const [birth, setBirth] = useState(showDay(editing?.birthDate));
  const [monthly, setMonthly] = useState(editing?.monthly ? String(editing.monthly) : '');
  const [rows, setRows] = useState<Row[]>(
    editing
      ? Object.entries(editing.allocation).map(([code, w]) => ({
          code,
          name: view.holdings.find((h) => h.symbol === code)?.name ?? code,
          share: formatNumber(w * 100, { maxDecimals: 1 }),
          units: '',
        }))
      : [],
  );
  const [paid, setPaid] = useState('');
  const [stateBalance, setStateBalance] = useState('');
  const [stateReceived, setStateReceived] = useState(
    editing?.stateReceived ? String(editing.stateReceived) : '',
  );
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shares = rows.map((r) => parseNumberInput(r.share || '0'));
  const sum = shares.reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0);
  const update = (i: number, patch: Partial<Row>) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    const startDate = parseDay(start);
    const birthDate = parseDay(birth);
    if (!startDate || !birthDate) {
      setError('Sözleşme başlangıcını ve doğum tarihini GG.AA.YYYY olarak yaz.');
      return;
    }
    if (birthDate >= startDate) {
      setError('Doğum tarihi sözleşme başlangıcından önce olmalı.');
      return;
    }
    if (rows.length === 0 || Math.abs(sum - 100) > 0.5) {
      setError(
        `Fon dağılımının toplamı %100 olmalı (şu an %${formatNumber(sum, { maxDecimals: 1 })}).`,
      );
      return;
    }
    const allocation = Object.fromEntries(rows.map((r, i) => [r.code, shares[i] / 100]));
    const monthlyN = monthly ? parseNumberInput(monthly) : undefined;
    const receivedN = stateReceived ? parseNumberInput(stateReceived) : undefined;
    const contract = {
      company: company.trim() || undefined,
      startDate,
      birthDate,
      monthly: monthlyN !== undefined && Number.isFinite(monthlyN) ? monthlyN : undefined,
      allocation,
      stateReceived: receivedN !== undefined && Number.isFinite(receivedN) ? receivedN : undefined,
    };
    if (!editing) {
      const anyUnits = rows.some((r) => parseNumberInput(r.units || '0') > 0);
      if (!anyUnits && parseNumberInput(paid || '0') > 0) {
        setError('Ödediğin toplam katkıyı kaydetmek için fonlardaki pay adedini de yaz.');
        return;
      }
    }
    setError(null);
    setBusy(true);
    try {
      const db = await getDatabase();
      if (editing) {
        await updateBesContract(db, view.portfolio.id, contract);
        await reload();
        toast.show({ message: 'Sözleşme güncellendi', tone: 'success' });
        router.back();
        return;
      }
      const units = Object.fromEntries(
        rows
          .map((r) => [r.code, parseNumberInput(r.units || '0')])
          .filter(([, u]) => (u as number) > 0),
      );
      const paidN = parseNumberInput(paid || '0');
      const stateN = parseNumberInput(stateBalance || '0');
      const r = await createBesPortfolio(
        db,
        {
          name,
          contract,
          fundNames: Object.fromEntries(rows.map((x) => [x.code, x.name])),
          // The state contribution balance is kept also without fund units.
          opening: {
            units,
            paid: Number.isFinite(paidN) ? paidN : 0,
            stateBalance: Number.isFinite(stateN) && stateN > 0 ? stateN : undefined,
          },
          day: trDay(new Date()),
        },
        { router: getMarketRouter() },
      );
      if (!r.ok) {
        setError(
          r.error.code === 'NO_PRICE'
            ? `${BES_ERROR.NO_PRICE}: ${r.error.funds.join(', ')}. İnternet bağlantısını kontrol et.`
            : BES_ERROR[r.error.code],
        );
        return;
      }
      await select(r.portfolioId);
      toast.show({ message: 'BES portföyü oluşturuldu', tone: 'success' });
      router.replace('/bes');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen header={<StackHeader title={editing ? 'BES sözleşmesi' : 'Yeni BES portföyü'} />}>
      <Card style={{ gap: space.md }}>
        <SectionHeader title="SÖZLEŞME" />
        {!editing ? (
          <TextField label="Portföy adı" value={name} onChangeText={setName} maxLength={40} />
        ) : null}
        <TextField
          label="Emeklilik şirketi (isteğe bağlı)"
          value={company}
          onChangeText={setCompany}
          placeholder="ör. Anadolu Hayat"
          maxLength={40}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <TextField
            label="Sözleşme başlangıcı"
            value={start}
            onChangeText={setStart}
            placeholder="GG.AA.YYYY"
            keyboardType="numbers-and-punctuation"
            style={{ flex: 1 }}
          />
          <TextField
            label="Doğum tarihin"
            value={birth}
            onChangeText={setBirth}
            placeholder="GG.AA.YYYY"
            keyboardType="numbers-and-punctuation"
            style={{ flex: 1 }}
          />
        </View>
        <TextField
          label="Aylık katkı payı (isteğe bağlı)"
          value={monthly}
          onChangeText={setMonthly}
          keyboardType="decimal-pad"
          prefix="₺"
        />
        <Footnote>
          10 yıl ve 56 yaş birlikte dolunca emeklilik hakkı doğar; devlet katkısının hak edişi
          sözleşme başlangıcından sayılır. 2026’dan itibaren devlet katkısı katkı payının{' '}
          {withPossessive(`%${formatNumber(BES_RULES.stateRate * 100)}`)}.
        </Footnote>
      </Card>

      <Card style={{ gap: space.md }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <SectionHeader title="FON DAĞILIMI" />
          <Text variant="caption" tone={Math.abs(sum - 100) > 0.5 ? 'warning' : 'tertiary'}>
            toplam %{formatNumber(sum, { maxDecimals: 1 })}
          </Text>
        </View>
        {rows.map((r, i) => (
          <View
            key={r.code}
            style={{
              gap: space.sm,
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceAlt,
            }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <AssetAvatar symbol={r.code} market="fund" size={30} />
              <View style={{ flex: 1 }}>
                <Text variant="callout">{r.code}</Text>
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  {r.name}
                </Text>
              </View>
              <PressableScale
                onPress={() => setRows(rows.filter((_, j) => j !== i))}
                accessibilityRole="button"
                accessibilityLabel={`${r.code} çıkar`}
                style={{ padding: space.xs }}>
                <X size={18} color={colors.textTertiary} strokeWidth={2.2} />
              </PressableScale>
            </View>
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <TextField
                label="Pay (%)"
                value={r.share}
                onChangeText={(t) => update(i, { share: t })}
                keyboardType="decimal-pad"
                style={{ flex: 1 }}
              />
              {!editing ? (
                <TextField
                  label="Bugün elindeki pay adedi"
                  value={r.units}
                  onChangeText={(t) => update(i, { units: t })}
                  keyboardType="decimal-pad"
                  placeholder="isteğe bağlı"
                  style={{ flex: 2 }}
                />
              ) : null}
            </View>
          </View>
        ))}
        <Button
          label="Fon ekle"
          icon={Plus}
          variant="secondary"
          onPress={() => setPicking(true)}
          fullWidth
        />
        <Footnote>
          Fonlar TEFAS’taki emeklilik fonları listesinden; fon kodu veya adıyla ara. Pay adetlerini
          şirketinin uygulamasında ya da e-Devlet › Bireysel Emeklilik’te görebilirsin.
        </Footnote>
      </Card>

      {!editing ? (
        <Card style={{ gap: space.md }}>
          <SectionHeader title="BUGÜNKÜ BAKİYEM (İSTEĞE BAĞLI)" />
          <TextField
            label="Bugüne kadar ödediğin toplam katkı payı"
            value={paid}
            onChangeText={setPaid}
            keyboardType="decimal-pad"
            prefix="₺"
          />
          <TextField
            label="Devlet katkısı bakiyesi"
            value={stateBalance}
            onChangeText={setStateBalance}
            keyboardType="decimal-pad"
            prefix="₺"
          />
          <Footnote>
            Pay adetleri ve ödenen toplam katkıyla bugünden başlanır: getirin şimdiden doğru
            görünür, sonraki her katkı payı üstüne eklenir. Boş bırakırsan ilk katkı payınla
            başlarsın.
          </Footnote>
        </Card>
      ) : null}

      <Card style={{ gap: space.md }}>
        <SectionHeader title="DEVLET KATKISI (İSTEĞE BAĞLI)" />
        <TextField
          label="Devlet katkısı olarak yatan toplam (getirisiz)"
          value={stateReceived}
          onChangeText={setStateReceived}
          keyboardType="decimal-pad"
          prefix="₺"
        />
        <Footnote>
          Biliniyorsa çıkış hesabında devlet katkısının getirisinden kesilecek vergi de hesaplanır.
        </Footnote>
      </Card>

      {error ? (
        <Text variant="footnote" tone="down">
          {error}
        </Text>
      ) : null}
      <Button
        label={busy ? 'Kaydediliyor…' : editing ? 'Kaydet' : 'BES portföyünü oluştur'}
        onPress={save}
        disabled={busy}
        fullWidth
      />

      {picking ? (
        <AssetPicker
          visible={picking}
          onClose={() => setPicking(false)}
          fundType="EMK"
          initialTab="FUND"
          onPick={(a) => {
            if (!rows.some((r) => r.code === a.symbol)) {
              setRows([
                ...rows,
                { code: a.symbol, name: a.name ?? a.symbol, share: '', units: '' },
              ]);
            }
          }}
        />
      ) : null}
    </Screen>
  );
}
