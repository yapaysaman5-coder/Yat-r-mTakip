import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { PreviewNote } from '@/components/PreviewNote';
import { AssetPicker } from '@/components/form/AssetPicker';
import {
  chosenDay,
  DateChoiceField,
  dateValueFor,
  type DateValue,
} from '@/components/form/DateChoice';
import { toInput } from '@/components/form/numbers';
import { useSubmitLock } from '@/components/form/useSubmitLock';
import { getDatabase } from '@/data/database';
import { fxAssetId } from '@/data/engine';
import { getMarketRouter } from '@/data/market';
import { closeOnDay } from '@/data/service/trade';
import { defaultDividendTax, tradeTime } from '@/data/trade';
import type { StoredAsset } from '@/data/types';
import { holdingMarketOf } from '@/data/view/assetKind';
import { quantityAt, trDay, type Transaction } from '@/domain';
import { issueText, rejectionText } from '@/i18n/rejections';
import { usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  AssetAvatar,
  Button,
  PressableScale,
  Screen,
  SegmentedControl,
  StackHeader,
  Text,
  TextField,
  toast,
} from '@/ui';
import {
  formatMoney,
  formatPercent,
  formatPrice,
  parseDecimalInput,
  type CurrencyCode,
} from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

const num = (text: string) => {
  const v = parseDecimalInput(text);
  return v === null ? null : Number(v);
};
const avatarMarket = holdingMarketOf;

/**
 * Temettü: gross amount (in total or per share), withholding tax and the rate for USD. A
 * suggested dividend (docs/01 §6.22) opens it filled in: the ex-date, the gross total for the
 * shares held then and the withholding; nothing is saved until the person confirms.
 */
export default function DividendScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    assetId?: string;
    id?: string;
    /** From a suggestion: ex-date (yyyy-mm-dd), gross total and withholding in %. */
    date?: string;
    gross?: string;
    taxPct?: string;
  }>();
  const view = usePortfolioView();
  const save = usePortfolioStore((s) => s.save);
  const amounts = useAmounts();
  const editing = params.id ? view.history.find((h) => h.id === params.id)?.source : undefined;
  const [now] = useState(() => new Date());
  const [asset, setAsset] = useState<StoredAsset | null>(
    view.data.assets.get(editing?.assetId ?? params.assetId ?? '') ?? null,
  );
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState<DateValue>(() =>
    !editing && params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date)
      ? { ...dateValueFor(`${params.date}T09:00:00Z`, now), time: '' }
      : dateValueFor(editing?.ts, now),
  );
  const [mode, setMode] = useState<'total' | 'perShare'>('total');
  const [gross, setGross] = useState(
    editing?.amount?.replace('.', ',') ?? params.gross?.replace('.', ',') ?? '',
  );
  const [taxPct, setTaxPct] = useState(() => {
    if (editing?.amount && editing.tax)
      return toInput((Number(editing.tax) / Number(editing.amount)) * 100, 2);
    if (params.taxPct && Number(params.taxPct) >= 0) return toInput(Number(params.taxPct), 2);
    const a = view.data.assets.get(params.assetId ?? '');
    return a ? toInput(defaultDividendTax(a.market) * 100, 0) : '15';
  });
  const [fx, setFx] = useState(
    editing?.fxRate && editing.fxRate !== '1' ? editing.fxRate.replace('.', ',') : '',
  );
  // Typed by hand (or loaded for an edit): the day's rate does not replace it.
  const [fxTouched, setFxTouched] = useState(!!editing);
  const [note, setNote] = useState(editing?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const lock = useSubmitLock();

  const day = chosenDay(date, now);
  const foreign = !!asset && asset.currency !== 'TRY';
  const ccy = (asset?.currency ?? 'TRY') as CurrencyCode;

  useEffect(() => {
    let alive = true;
    if (!asset || !day || asset.currency === 'TRY') return;
    (async () => {
      const db = await getDatabase();
      const r = await closeOnDay(
        db,
        view.isDemo ? null : getMarketRouter(),
        fxAssetId(view.portfolio.kind, asset.currency),
        day,
      );
      if (alive && !fxTouched) setFx(r ? toInput(r.close, 4) : '');
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [asset, day, view.isDemo, view.portfolio.kind, fxTouched]);

  const ts = asset && day ? tradeTime(asset.market, day, now, date.time, editing?.ts) : null;
  const held = asset && ts ? quantityAt(view.data.txns, asset.id, ts).toNumber() : 0;
  const grossInput = num(gross);
  const grossN = grossInput === null ? null : mode === 'perShare' ? grossInput * held : grossInput;
  const taxN = grossN !== null ? grossN * ((num(taxPct) ?? 0) / 100) : 0;
  const fxN = foreign ? num(fx) : 1;
  const netTRY = grossN !== null && fxN ? (grossN - taxN) * fxN : null;

  const submit = async () => {
    setError(null);
    if (!asset) return setError('Önce varlığı seç.');
    if (!day || !ts) return setError('Tarihi GG.AA.YYYY olarak yaz.');
    if (day > trDay(now)) return setError('İleri tarihli kayıt eklenemez.');
    if (!grossN || grossN <= 0) return setError('Brüt temettü tutarını yaz.');
    if (foreign && !fxN) return setError('Kuru yaz.');
    const txn: Transaction = {
      id: editing?.id ?? '',
      type: 'DIVIDEND',
      ts,
      assetId: asset.id,
      amount: String(Math.round(grossN * 1e8) / 1e8),
      tax: String(Math.round(taxN * 1e8) / 1e8),
      fxRate: foreign ? String(fxN) : '1',
      ...(note.trim() ? { note: note.trim() } : {}),
    };
    if (!lock.take()) return;
    const r = await save(txn);
    if (!r.ok) {
      lock.release();
      setError(
        r.rejection.code === 'INVALID'
          ? issueText(r.rejection.issues[0])
          : rejectionText(r.rejection, view.history),
      );
      return;
    }
    toast.show({
      message: editing ? 'Temettü güncellendi' : 'Temettü kaydedildi',
      tone: 'success',
    });
    router.back();
  };

  return (
    <Screen header={<StackHeader title={editing ? 'Temettüyü Düzenle' : 'Temettü'} />}>
      {view.isDemo ? (
        <PreviewNote text="Örnek portföydesin: bu kayıt örnekle birlikte silinir." />
      ) : null}
      <PressableScale
        highlight
        onPress={() => setPicking(true)}
        haptic="selection"
        accessibilityRole="button"
        accessibilityLabel="Varlık seç"
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.md,
          padding: space.md,
          borderRadius: radius.md,
          backgroundColor: colors.surfaceAlt,
        }}>
        {asset ? (
          <AssetAvatar symbol={asset.symbol} market={avatarMarket(asset.market)} size={38} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="secondary">
            Varlık
          </Text>
          <Text variant="bodyStrong" numberOfLines={1}>
            {asset ? `${asset.symbol} · ${asset.name ?? ''}` : 'Temettü veren varlığı seç'}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} strokeWidth={2.4} />
      </PressableScale>

      <DateChoiceField value={date} onChange={setDate} />
      {asset ? (
        <Text variant="footnote" tone="secondary">
          O tarihte elindeki: {amounts.formatQuantity(held)} adet
        </Text>
      ) : null}

      <SegmentedControl
        size="sm"
        value={mode}
        onChange={setMode}
        options={[
          { key: 'total', label: 'Toplam brüt' },
          { key: 'perShare', label: 'Hisse başına' },
        ]}
      />
      <TextField
        label={`${mode === 'total' ? 'Brüt temettü' : 'Hisse başına brüt'} (${ccy === 'TRY' ? '₺' : '$'})`}
        value={gross}
        onChangeText={setGross}
        placeholder="0,00"
        keyboardType="decimal-pad"
        large
        hint={
          mode === 'perShare' && grossN ? `Toplam brüt: ${formatPrice(grossN, ccy)}` : undefined
        }
      />
      <TextField
        label="Stopaj (%)"
        value={taxPct}
        onChangeText={setTaxPct}
        keyboardType="decimal-pad"
        hint={
          asset?.market === 'US'
            ? 'ABD temettülerinde genellikle %20 kesilir'
            : 'BIST temettülerinde %15 stopaj kesilir'
        }
      />
      {foreign ? (
        <TextField
          label={`Kur (1 ${asset?.currency} kaç ₺)`}
          value={fx}
          onChangeText={(t) => {
            setFxTouched(true);
            setFx(t);
          }}
          keyboardType="decimal-pad"
        />
      ) : null}

      {netTRY !== null ? (
        <View
          style={{
            padding: space.lg,
            borderRadius: radius.lg,
            backgroundColor: colors.surfaceAlt,
            gap: space.sm,
          }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text variant="subhead" tone="secondary">
              Hesaba geçen (net)
            </Text>
            <Text variant="numM" tone="up">
              {formatMoney(netTRY, { sign: 'always' })}
            </Text>
          </View>
          <Text variant="caption" tone="tertiary">
            Brüt {formatPrice(grossN ?? 0, ccy)} − stopaj {formatPrice(taxN, ccy)} (
            {formatPercent((num(taxPct) ?? 0) / 100, { decimals: 0 })})
          </Text>
        </View>
      ) : null}

      <TextField label="Not (isteğe bağlı)" value={note} onChangeText={setNote} maxLength={120} />
      {error ? (
        <View
          style={{ padding: space.md, borderRadius: radius.md, backgroundColor: colors.downSoft }}>
          <Text variant="footnote" tone="down">
            {error}
          </Text>
        </View>
      ) : null}
      <Button
        label={editing ? 'Kaydet' : 'Temettüyü Kaydet'}
        onPress={submit}
        disabled={lock.busy}
        fullWidth
      />

      <AssetPicker
        visible={picking}
        onClose={() => setPicking(false)}
        heldOnly
        exclude={['FX']}
        onPick={(a) => {
          setAsset(a);
          setFx('');
          setFxTouched(false);
          if (!editing) setTaxPct(toInput(defaultDividendTax(a.market) * 100, 0));
        }}
      />
    </Screen>
  );
}
