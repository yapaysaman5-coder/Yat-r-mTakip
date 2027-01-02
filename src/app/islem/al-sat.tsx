import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, TriangleAlert } from 'lucide-react-native';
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
import { priceText, toInput } from '@/components/form/numbers';
import { useSubmitLock } from '@/components/form/useSubmitLock';
import { getDatabase } from '@/data/database';
import { fxAssetId } from '@/data/engine';
import { getMarketRouter } from '@/data/market';
import { GOLD_COINS, instrumentFor } from '@/data/market/instruments';
import { closeOnDay, ensureAsset, type DayClose } from '@/data/service/trade';
import {
  amountQuantity,
  defaultFee,
  feeRule,
  previewTrade,
  sellableQuantity,
  tradeTime,
} from '@/data/trade';
import type { StoredAsset } from '@/data/types';
import { fxBaseOf, holdingMarketOf, unitDecimals, unitWord } from '@/data/view/assetKind';
import { dec, quantityAt, trDay, type Transaction } from '@/domain';
import { issueText, rejectionText } from '@/i18n/rejections';
import { currentEngine, usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { useSettings } from '@/state/settings';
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
  Toggle,
  toast,
} from '@/ui';
import {
  formatDate,
  CURRENCY_SYMBOL,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPrice,
  formatQuantity,
  parseDecimalInput,
  type CurrencyCode,
} from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

type Side = 'BUY' | 'SELL';
type Entry = 'quantity' | 'amount';
type Payment = 'cash' | 'external';

/** A Darphane coin's name and weight, for the price note. */
const coin = (id: string) => {
  const c = GOLD_COINS.find(([key]) => id === `COMMODITY:${key}`);
  return c ? { name: c[2], grams: c[3] } : null;
};
const avatarMarket = holdingMarketOf;
/** Bills and bonds are quoted for 100 nominal, as on their own page; records keep per unit. */
const priceUnit = (asset: StoredAsset | null) =>
  asset?.terms && asset.terms.kind !== 'deposit' ? 100 : 1;
const num = (text: string) => {
  const v = parseDecimalInput(text);
  return v === null ? null : Number(v);
};

/** Al / Sat formu (docs/01-PROJE-DOKUMANI.md §6.4). */
export default function TradeScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    side?: string;
    assetId?: string;
    id?: string;
    /** Prefilled quantity (e.g. a matured deposit's whole principal). */
    quantity?: string;
  }>();
  const view = usePortfolioView();
  const save = usePortfolioStore((s) => s.save);
  const fees = useSettings((s) => s.fees);
  const amounts = useAmounts();
  const remove = usePortfolioStore((s) => s.remove);

  const editing = params.id ? view.history.find((h) => h.id === params.id)?.source : undefined;
  const [now] = useState(() => new Date());
  const initialAsset = (() => {
    const id = editing?.assetId ?? params.assetId;
    if (!id) return null;
    const known = view.data.assets.get(id);
    if (known) return known;
    const inst = instrumentFor(id);
    return inst
      ? { id, symbol: inst.symbol, name: inst.name, market: inst.market, currency: inst.currency }
      : null;
  })();

  const [side, setSide] = useState<Side>(
    (editing?.type ?? params.side) === 'SELL' ? 'SELL' : 'BUY',
  );
  const [asset, setAsset] = useState<StoredAsset | null>(initialAsset);
  const [picking, setPicking] = useState(false);
  const [date, setDate] = useState<DateValue>(() => dateValueFor(editing?.ts, now));
  const [entry, setEntry] = useState<Entry>('quantity');
  const [quantity, setQuantity] = useState(
    (editing?.quantity ?? params.quantity)?.replace('.', ',') ?? '',
  );
  const [amount, setAmount] = useState('');
  const [price, setPrice] = useState(() =>
    editing?.price
      ? dec(editing.price).times(priceUnit(initialAsset)).toFixed().replace('.', ',')
      : '',
  );
  const [fx, setFx] = useState(
    editing?.fxRate && editing.fxRate !== '1' ? editing.fxRate.replace('.', ',') : '',
  );
  const [fee, setFee] = useState(editing?.fee?.replace('.', ',') ?? '');
  // A commission that is just the automatic one keeps following the amount while editing.
  const [feeTouched, setFeeTouched] = useState(
    () =>
      !!editing &&
      (!initialAsset ||
        Number(editing.fee ?? 0) !==
          defaultFee(initialAsset.market, Number(editing.quantity) * Number(editing.price), fees)),
  );
  const [note, setNote] = useState(editing?.note ?? '');
  const [payment, setPayment] = useState<Payment>('cash');
  const [withdraw, setWithdraw] = useState(!!editing?.withdrawProceeds);
  // Typed by hand (or loaded for an edit): never replaced by a suggestion.
  const [priceTouched, setPriceTouched] = useState(!!editing);
  const [fxTouched, setFxTouched] = useState(!!editing);
  const [closeHint, setCloseHint] = useState<DayClose | null>(null);
  const [fxHint, setFxHint] = useState<DayClose | null>(null);
  const [error, setError] = useState<string | null>(null);
  const lock = useSubmitLock();

  const day = chosenDay(date, now);
  const foreign = !!asset && asset.currency !== 'TRY';
  const ccy = (asset?.currency ?? 'TRY') as CurrencyCode;
  // Döviz: the quantity is an amount of currency and the price is its rate in lira.
  const held$ = asset ? fxBaseOf(asset) : null;
  const coinInfo = asset ? coin(asset.id) : null;
  const qtyWord = held$ ? 'miktar' : 'adet';

  const buy = side === 'BUY';
  const accent = buy ? colors.up : colors.down;

  // The chosen day's close (and USD/TRY) to suggest; fetched once per asset and day.
  useEffect(() => {
    let alive = true;
    if (!asset || !day) return;
    (async () => {
      const db = await getDatabase();
      const router = view.isDemo ? null : getMarketRouter();
      const c = await closeOnDay(db, router, asset.id, day);
      const r =
        asset.currency === 'TRY'
          ? null
          : await closeOnDay(db, router, fxAssetId(view.portfolio.kind, asset.currency), day);
      if (!alive) return;
      setCloseHint(c);
      setFxHint(r);
      // Fill with the day's figures (never over what was typed); a day without one leaves
      // the field empty rather than holding another day's figure.
      if (!priceTouched) setPrice(c ? priceText(asset, c.close * priceUnit(asset)) : '');
      if (!fxTouched) setFx(r ? toInput(r.close, 4) : '');
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [asset, day, view.isDemo, view.portfolio.kind, priceTouched, fxTouched]);

  const per = priceUnit(asset);
  const typedPrice = parseDecimalInput(price);
  const priceN = typedPrice === null ? null : dec(typedPrice).div(per).toNumber();
  const fxN = foreign ? num(fx) : 1;
  const amountN = num(amount);
  const qtyN =
    entry === 'amount' && asset && priceN && fxN && amountN
      ? amountQuantity(amountN, priceN, fxN, unitDecimals(asset.market))
      : num(quantity);
  const gross = qtyN && priceN ? qtyN * priceN : 0;
  const autoFee = asset ? defaultFee(asset.market, gross, fees) : 0;
  const feeN = feeTouched ? (num(fee) ?? 0) : autoFee;

  const ts = asset && day ? tradeTime(asset.market, day, now, date.time, editing?.ts) : null;
  const draft: Transaction | null =
    asset && ts && qtyN && qtyN > 0 && priceN !== null && fxN
      ? {
          id: editing?.id ?? '__draft__',
          type: side,
          ts,
          assetId: asset.id,
          quantity: String(qtyN),
          price: String(priceN),
          fee: String(feeN),
          fxRate: foreign ? String(fxN) : '1',
          ...(side === 'SELL' && withdraw ? { withdrawProceeds: true } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        }
      : null;
  const existing = view.data.txns.filter((t) => !t.isAuto);
  const preview = draft ? previewTrade(existing, draft, currentEngine()) : null;
  // What was held on the chosen day, and how much of it is still free to sell.
  const others = existing.filter((t) => t.id !== editing?.id);
  const held = asset && ts ? quantityAt(others, asset.id, ts).toNumber() : 0;
  const sellable = asset && ts && !buy ? sellableQuantity(others, asset.id, ts) : dec(0);
  const totalAsset = buy ? gross + feeN : gross - feeN;
  const totalTRY = totalAsset * (fxN ?? 1);

  const submit = async () => {
    setError(null);
    if (!asset) return setError('Önce varlığı seç.');
    if (asset.market === 'INDEX') {
      return setError('Endeks alınıp satılmaz; İzleme listesinde takip edebilirsin.');
    }
    if (!day) return setError('Tarihi GG.AA.YYYY olarak yaz.');
    if (day > trDay(now)) return setError('İleri tarihli kayıt eklenemez.');
    if (!qtyN || qtyN <= 0) {
      return setError(held$ ? 'Miktar sıfırdan büyük olmalı.' : 'Adet sıfırdan büyük olmalı.');
    }
    if (priceN === null || priceN < 0) return setError('Fiyatı yaz.');
    if (foreign && !fxN) return setError('Kuru yaz (1 USD kaç TL).');
    if (!draft || !lock.take()) return;
    const db = await getDatabase();
    if (!view.isDemo) await ensureAsset(db, asset);

    // "Dışarıdan yeni para": the whole cost comes in as a deposit right before the purchase.
    let depositId: string | null = null;
    if (buy && payment === 'external' && !editing) {
      const dep = await save({
        id: '',
        type: 'DEPOSIT',
        ts: draft.ts,
        amount: String(Math.ceil(totalTRY * 100) / 100),
        note: `${asset.symbol} alışı için`,
      });
      if (dep.ok) depositId = dep.txn.id;
    }
    const result = await save({ ...draft, id: editing?.id ?? '' });
    if (!result.ok) {
      if (depositId) await remove(depositId);
      lock.release();
      const r = result.rejection;
      setError(r.code === 'INVALID' ? issueText(r.issues[0]) : rejectionText(r, view.history));
      return;
    }
    toast.show({
      message: editing
        ? 'İşlem güncellendi'
        : buy
          ? `${asset.symbol} alışı kaydedildi`
          : `${asset.symbol} satışı kaydedildi`,
      tone: 'success',
    });
    router.back();
  };

  return (
    <Screen header={<StackHeader title={editing ? 'İşlemi Düzenle' : 'İşlem Ekle'} />}>
      {view.isDemo ? (
        <PreviewNote text="Örnek portföydesin: bu kayıt örnekle birlikte silinir." />
      ) : null}
      <SegmentedControl
        value={side}
        onChange={(s) => {
          setSide(s);
          setError(null);
        }}
        options={[
          { key: 'BUY', label: 'AL' },
          { key: 'SELL', label: 'SAT' },
        ]}
      />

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
          borderWidth: 1.5,
          borderColor: asset ? accent : colors.border,
        }}>
        {asset ? (
          <AssetAvatar symbol={asset.symbol} market={avatarMarket(asset.market)} size={38} />
        ) : null}
        <View style={{ flex: 1 }}>
          <Text variant="caption" tone="secondary">
            Varlık
          </Text>
          <Text variant="bodyStrong" numberOfLines={1}>
            {asset
              ? `${asset.symbol} · ${asset.name ?? ''}`
              : 'Seç: hisse, fon, kripto, döviz veya altın'}
          </Text>
        </View>
        <ChevronRight size={18} color={colors.textTertiary} strokeWidth={2.4} />
      </PressableScale>

      <DateChoiceField value={date} onChange={setDate} />

      {!buy && asset ? (
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text variant="footnote" tone="secondary">
            O tarihte elindeki: {amounts.formatQuantity(held)} {unitWord(asset)}
            {sellable.lt(held)
              ? ` · sonraki satışlar yüzünden en fazla ${amounts.formatQuantity(sellable.toNumber())}`
              : ''}
          </Text>
          <Button
            label="Tümünü sat"
            size="sm"
            variant="ghost"
            onPress={() => {
              setEntry('quantity');
              setQuantity(sellable.toFixed().replace('.', ','));
            }}
          />
        </View>
      ) : null}

      <SegmentedControl
        size="sm"
        value={entry}
        onChange={setEntry}
        options={[
          { key: 'quantity', label: held$ ? 'Miktar ile' : 'Adet ile' },
          { key: 'amount', label: 'Tutar (₺) ile' },
        ]}
      />
      {entry === 'quantity' ? (
        <TextField
          label={held$ ? `Miktar (${held$})` : 'Adet'}
          value={quantity}
          onChangeText={setQuantity}
          placeholder={held$ ? '0,00' : '0'}
          keyboardType="decimal-pad"
          prefix={held$ ? CURRENCY_SYMBOL[held$] : undefined}
          large
        />
      ) : (
        <TextField
          label="Tutar (TL)"
          value={amount}
          onChangeText={setAmount}
          placeholder="0,00"
          keyboardType="decimal-pad"
          prefix="₺"
          large
          hint={qtyN ? `≈ ${formatQuantity(qtyN)} ${asset ? unitWord(asset) : 'adet'}` : undefined}
        />
      )}

      <TextField
        label={
          held$
            ? `Kur (1 ${held$} kaç ₺)`
            : per === 100
              ? `Fiyat (100 nominal için, ${CURRENCY_SYMBOL[ccy]})`
              : `Fiyat (${CURRENCY_SYMBOL[ccy]})`
        }
        value={price}
        onChangeText={(t) => {
          setPriceTouched(true);
          setPrice(t);
        }}
        placeholder="0,00"
        keyboardType="decimal-pad"
        hint={
          closeHint
            ? `${closeHint.date === day ? 'Seçilen gün' : formatDate(`${closeHint.date}T12:00:00Z`)} kapanışı: ${formatPrice(closeHint.close * per, ccy)}`
            : asset
              ? 'Kapanış fiyatı bulunamadı; elle yaz.'
              : undefined
        }
      />
      {coinInfo ? (
        <Text variant="caption" tone="secondary">
          {coinInfo.name}: {formatNumber(coinInfo.grams, { maxDecimals: 3 })} g, 22 ayar. Önerilen
          fiyat has altın değeridir; kuyumcunun alış-satış farkı ve işçilik dahil değil. Ödediğin ya
          da aldığın tutarı yaz.
        </Text>
      ) : null}
      {asset && closeHint && price !== priceText(asset, closeHint.close * per) ? (
        <Button
          label={`${held$ ? 'Kapanış kurunu' : 'Kapanışı'} kullan (${formatPrice(closeHint.close * per, ccy)})`}
          size="sm"
          variant="ghost"
          onPress={() => setPrice(priceText(asset, closeHint.close * per))}
        />
      ) : null}

      {foreign ? (
        <TextField
          label={`Kur (1 ${asset?.currency} kaç ₺)`}
          value={fx}
          onChangeText={(t) => {
            setFxTouched(true);
            setFx(t);
          }}
          placeholder="0,0000"
          keyboardType="decimal-pad"
          hint={
            fxHint
              ? `${formatDate(`${fxHint.date}T12:00:00Z`)} kuru: ${toInput(fxHint.close, 4)}`
              : undefined
          }
        />
      ) : null}

      <TextField
        label={`Komisyon (${CURRENCY_SYMBOL[ccy]})`}
        value={feeTouched ? fee : toInput(autoFee, 2)}
        onChangeText={(t) => {
          setFeeTouched(true);
          setFee(t);
        }}
        placeholder="0,00"
        keyboardType="decimal-pad"
        hint={
          !feeTouched && asset && feeRule(asset.market, fees)
            ? `${feeRule(asset.market, fees)} · değiştirebilirsin`
            : undefined
        }
      />

      {asset && preview ? (
        <View
          style={{
            padding: space.lg,
            borderRadius: radius.lg,
            backgroundColor: colors.surfaceAlt,
            gap: space.sm,
          }}>
          <Row
            label={buy ? 'Toplam tutar' : 'Satış tutarı (komisyon düşülmüş)'}
            value={
              foreign
                ? `${formatPrice(totalAsset, ccy)} · ${formatMoney(totalTRY)}`
                : formatMoney(totalTRY)
            }
            strong
          />
          {buy ? (
            <>
              <Row
                label={
                  per === 100 ? 'Yeni ortalama maliyet (100 nominal)' : 'Yeni ortalama maliyet'
                }
                value={
                  preview.averageCostAfter
                    ? formatPrice(preview.averageCostAfter.times(per).toNumber(), ccy)
                    : '—'
                }
              />
              <Row
                label={`Yeni ${qtyWord}`}
                value={formatQuantity(preview.quantityAfter.toNumber())}
              />
              {!editing ? (
                <View style={{ gap: space.xs, marginTop: space.xs }}>
                  <Text variant="caption" tone="secondary">
                    Ödeme
                  </Text>
                  <SegmentedControl
                    size="sm"
                    value={payment}
                    onChange={setPayment}
                    options={[
                      {
                        key: 'cash',
                        label: `Portföy nakdi (${amounts.formatMoney(preview.cashBefore.toNumber(), { decimals: 0 })})`,
                      },
                      { key: 'external', label: 'Dışarıdan yeni para' },
                    ]}
                  />
                </View>
              ) : null}
              {payment === 'cash' && preview.autoDeposit ? (
                <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
                  <TriangleAlert size={16} color={colors.warning} strokeWidth={2.4} />
                  <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
                    Nakit yetersiz: {formatMoney(preview.autoDeposit.toNumber())} için otomatik para
                    yatırma eklenir (Canlı Bütçe’de “Yatırılan”).
                  </Text>
                </View>
              ) : null}
              {payment === 'external' && !editing ? (
                <Text variant="footnote" tone="secondary">
                  Alışla aynı anda {formatMoney(Math.ceil(totalTRY * 100) / 100)} para girişi de
                  kaydedilir.
                </Text>
              ) : null}
            </>
          ) : (
            <>
              <Row
                label={`Kalan ${qtyWord}`}
                value={formatQuantity(Math.max(0, preview.quantityAfter.toNumber()))}
              />
              {preview.realization ? (
                <Row
                  label="Tahmini gerçekleşen K/Z"
                  value={`${amounts.formatMoney(preview.realization.pnlTRY.toNumber(), { sign: 'always' })} (${formatPercent(
                    preview.realization.costBasisTRY.gt(0)
                      ? preview.realization.pnlTRY.div(preview.realization.costBasisTRY).toNumber()
                      : 0,
                    { decimals: 1, sign: 'always' },
                  )})`}
                  tone={preview.realization.pnlTRY.gte(0) ? 'up' : 'down'}
                />
              ) : null}
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginTop: space.xs,
                }}>
                <View style={{ flex: 1 }}>
                  <Text variant="subhead">Hesaptan çek</Text>
                  <Text variant="caption" tone="tertiary">
                    {withdraw
                      ? 'Satış tutarı portföyden çıkar (Çekilen artar)'
                      : 'Satış tutarı nakitte kalır'}
                  </Text>
                </View>
                <Toggle
                  value={withdraw}
                  onValueChange={setWithdraw}
                  accessibilityLabel="Hesaptan çek"
                />
              </View>
            </>
          )}
          {preview.issues.length ? (
            <Text variant="footnote" tone="down">
              {preview.issues[0].code === 'OVERSELL'
                ? `O tarihte en fazla ${formatQuantity(Number(preview.issues[0].available ?? 0))} satılabilir.`
                : 'Bu kayıt nakdi eksiye düşürür.'}
            </Text>
          ) : null}
        </View>
      ) : null}

      <TextField
        label="Not (isteğe bağlı)"
        value={note}
        onChangeText={setNote}
        maxLength={120}
        placeholder="ör. uzun vade"
      />

      {error ? (
        <View
          style={{ padding: space.md, borderRadius: radius.md, backgroundColor: colors.downSoft }}>
          <Text variant="footnote" tone="down">
            {error}
          </Text>
        </View>
      ) : null}

      <Button
        label={editing ? 'Kaydet' : buy ? 'ALIŞI KAYDET' : 'SATIŞI KAYDET'}
        variant={buy ? 'buy' : 'sell'}
        onPress={submit}
        disabled={lock.busy || !!preview?.issues.length}
        fullWidth
      />

      <AssetPicker
        visible={picking}
        onClose={() => setPicking(false)}
        heldOnly={!buy}
        onPick={(a) => {
          setAsset(a);
          setPrice('');
          setFx('');
          setPriceTouched(false);
          setFxTouched(false);
          setCloseHint(null);
          setFxHint(null);
        }}
      />
    </Screen>
  );
}

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: 'up' | 'down';
}) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
      <Text variant={strong ? 'subhead' : 'footnote'} tone="secondary" style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Text variant={strong ? 'numM' : 'numS'} tone={tone} align="right">
        {value}
      </Text>
    </View>
  );
}
