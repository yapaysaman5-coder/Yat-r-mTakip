import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { chosenDay, DateChoiceField, parseDay, type DateValue } from '@/components/form/DateChoice';
import { useSubmitLock } from '@/components/form/useSubmitLock';
import { getDatabase } from '@/data/database';
import { fxAssetId } from '@/data/engine';
import { newId } from '@/data/ids';
import { getMarketRouter } from '@/data/market';
import { closeOnDay, ensureAsset } from '@/data/service/trade';
import { tradeTime } from '@/data/trade';
import type { StoredAsset } from '@/data/types';
import {
  addDays,
  billYield,
  dayCount,
  depositInterest,
  trDay,
  type CustomTerms,
  type Transaction,
} from '@/domain';
import { issueText, rejectionText } from '@/i18n/rejections';
import { usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { space } from '@/theme/tokens';
import {
  Button,
  Card,
  Chip,
  Screen,
  SegmentedControl,
  StackHeader,
  Text,
  TextField,
  toast,
} from '@/ui';
import {
  formatDate,
  formatMoney,
  formatPercent,
  parseDecimalInput,
  type CurrencyCode,
} from '@/utils/format';

type Kind = CustomTerms['kind'];
type Payment = 'cash' | 'external';

const num = (text: string): number | null => {
  const v = parseDecimalInput(text);
  return v === null ? null : Number(v);
};
const show = (day: string) => formatDate(`${day}T12:00:00Z`);
const TERMS = [32, 92, 181, 365];

/**
 * Mevduat / Tahvil ekle (docs/01-PROJE-DOKUMANI.md §6.24): a time deposit, a discount bill or a
 * bond / eurobond. Saves the holding with its terms and its purchase; prices follow from the
 * terms (deposit, bill) or from the values the person enters (bond).
 */
export default function FixedIncomeScreen() {
  const router = useRouter();
  const view = usePortfolioView();
  const save = usePortfolioStore((s) => s.save);
  const remove = usePortfolioStore((s) => s.remove);
  const [now] = useState(() => new Date());
  const today = trDay(now);

  const [kind, setKind] = useState<Kind>('deposit');
  const [name, setName] = useState('');
  const [date, setDate] = useState<DateValue>({ choice: 'today', other: '', time: '' });
  // Deposit
  const [principal, setPrincipal] = useState('');
  const [rate, setRate] = useState('');
  const [termDays, setTermDays] = useState('32');
  const [taxPct, setTaxPct] = useState('');
  // Bill and bond
  const [nominal, setNominal] = useState('');
  const [buyPrice, setBuyPrice] = useState('');
  const [endText, setEndText] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('TRY');
  const [paid, setPaid] = useState('');
  const [fx, setFx] = useState('');
  const [fxTouched, setFxTouched] = useState(false);
  const [payment, setPayment] = useState<Payment>('cash');
  const [error, setError] = useState<string | null>(null);
  const lock = useSubmitLock();

  const start = chosenDay(date, now);
  const foreign = kind === 'bond' && currency !== 'TRY';
  const fxN = foreign ? num(fx) : 1;

  // The day's dollar or euro rate, for a eurobond bought in that currency.
  useEffect(() => {
    if (!foreign || !start || fxTouched || view.isDemo) return;
    let alive = true;
    (async () => {
      const db = await getDatabase();
      const r = await closeOnDay(
        db,
        getMarketRouter(),
        fxAssetId(view.portfolio.kind, currency),
        start,
      );
      if (alive && r) setFx(String(Math.round(r.close * 10_000) / 10_000).replace('.', ','));
    })().catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [foreign, start, fxTouched, currency, view.isDemo, view.portfolio.kind]);

  // What the form would save: the terms, the units bought and the price per unit.
  const plan = ((): {
    terms: CustomTerms;
    symbol: string;
    quantity: number;
    price: number;
    cost: number;
  } | null => {
    if (!start) return null;
    if (kind === 'deposit') {
      const p = num(principal);
      const r = num(rate);
      const n = num(termDays);
      const t = num(taxPct);
      if (!p || p <= 0 || r === null || r < 0 || !n || n < 1 || t === null || t < 0 || t > 100) {
        return null;
      }
      const terms: CustomTerms = {
        kind: 'deposit',
        start,
        end: addDays(start, Math.round(n)),
        rate: String(r),
        taxPct: String(t),
      };
      return { terms, symbol: 'MEVDUAT', quantity: p, price: 1, cost: p };
    }
    if (kind === 'bill') {
      const q = num(nominal);
      const p = num(buyPrice);
      const t = num(taxPct);
      const end = parseDay(endText);
      if (!q || q <= 0 || !p || p <= 0 || p > 100 || t === null || t < 0 || t > 100) return null;
      if (!end || end <= start) return null;
      const terms: CustomTerms = {
        kind: 'bill',
        start,
        end,
        buyPrice: String(p),
        taxPct: String(t),
      };
      return { terms, symbol: 'BONO', quantity: q, price: p / 100, cost: (q * p) / 100 };
    }
    const q = num(nominal);
    const total = num(paid);
    const end = endText.trim() ? parseDay(endText) : undefined;
    if (!q || q <= 0 || !total || total <= 0 || end === null) return null;
    const unit = total / q;
    const terms: CustomTerms = {
      kind: 'bond',
      ...(end ? { end } : {}),
      marks: [[start, String(unit)]],
    };
    return {
      terms,
      symbol: currency === 'TRY' ? 'TAHVİL' : 'EUROBOND',
      quantity: q,
      price: unit,
      cost: total,
    };
  })();

  const submit = async () => {
    setError(null);
    if (!name.trim()) return setError('Bir ad yaz (ör. banka ve vade).');
    if (!start) return setError('Tarihi GG.AA.YYYY olarak yaz.');
    if (start > today) return setError('İleri tarihli kayıt eklenemez.');
    if (kind !== 'deposit' && endText.trim() && !parseDay(endText)) {
      return setError('Vade gününü GG.AA.YYYY olarak yaz.');
    }
    if (!plan) return setError('Eksik ya da geçersiz alanları doldur.');
    if (foreign && !fxN) return setError(`Kuru yaz (1 ${currency} kaç TL).`);
    if (view.isDemo) return setError('Örnek portföye ekleme yapılamaz.');

    if (!lock.take()) return;
    const db = await getDatabase();
    const asset: StoredAsset = {
      id: `CUSTOM:${newId('c')}`,
      market: 'CUSTOM',
      symbol: plan.symbol,
      name: name.trim(),
      currency: kind === 'bond' ? currency : 'TRY',
      terms: plan.terms,
    };
    await ensureAsset(db, asset);
    const ts = tradeTime('CUSTOM', start, now);
    let depositId: string | null = null;
    if (payment === 'external') {
      const dep = await save({
        id: '',
        type: 'DEPOSIT',
        ts,
        amount: String(Math.ceil(plan.cost * (fxN ?? 1) * 100) / 100),
        note: `${asset.name} için`,
      });
      if (dep.ok) depositId = dep.txn.id;
    }
    const buy: Transaction = {
      id: '',
      type: 'BUY',
      ts,
      assetId: asset.id,
      quantity: String(plan.quantity),
      price: String(plan.price),
      fee: '0',
      fxRate: foreign ? String(fxN) : '1',
    };
    const result = await save(buy);
    if (!result.ok) {
      if (depositId) await remove(depositId);
      lock.release();
      const r = result.rejection;
      setError(r.code === 'INVALID' ? issueText(r.issues[0]) : rejectionText(r, view.history));
      return;
    }
    toast.show({ message: `${asset.name} eklendi`, tone: 'success' });
    router.back();
  };

  return (
    <Screen header={<StackHeader title="Mevduat / Tahvil Ekle" />}>
      <SegmentedControl
        value={kind}
        onChange={(k) => {
          setKind(k);
          setError(null);
        }}
        options={[
          { key: 'deposit', label: 'Vadeli mevduat' },
          { key: 'bill', label: 'Bono' },
          { key: 'bond', label: 'Tahvil / Eurobond' },
        ]}
      />
      <Text variant="footnote" tone="secondary">
        {kind === 'deposit'
          ? 'Faiz her gün işler (anapara × faiz × gün / 36500, stopaj düşülerek); vade sonunda sabitlenir.'
          : kind === 'bill'
            ? 'İskontolu bono: alış fiyatından vadede 100’e, alış fiyatının verdiği sabit getiriyle yürür.'
            : 'Değeri bankanın gösterdiği tutardan sen güncellersin. Kuponları Temettü / kupon olarak kaydet.'}
      </Text>

      <TextField
        label="Ad"
        value={name}
        onChangeText={setName}
        placeholder={
          kind === 'deposit'
            ? 'ör. Banka 32 gün'
            : kind === 'bill'
              ? 'ör. Hazine bonosu Temmuz 2027'
              : 'ör. Türkiye 2030 USD'
        }
      />
      <DateChoiceField value={date} onChange={setDate} showTime={false} />

      {kind === 'deposit' ? (
        <>
          <TextField
            label="Anapara (₺)"
            value={principal}
            onChangeText={setPrincipal}
            placeholder="0,00"
            keyboardType="decimal-pad"
          />
          <TextField
            label="Yıllık brüt faiz (%)"
            value={rate}
            onChangeText={setRate}
            placeholder="ör. 42,5"
            keyboardType="decimal-pad"
          />
          <View style={{ gap: space.xs }}>
            <TextField
              label="Vade (gün)"
              value={termDays}
              onChangeText={setTermDays}
              keyboardType="number-pad"
              hint={
                start && num(termDays)
                  ? `Vade sonu: ${show(addDays(start, Math.round(num(termDays)!)))}`
                  : undefined
              }
            />
            <View style={{ flexDirection: 'row', gap: space.xs, flexWrap: 'wrap' }}>
              {TERMS.map((n) => (
                <Chip
                  key={n}
                  size="sm"
                  label={`${n} gün`}
                  selected={termDays === String(n)}
                  onPress={() => setTermDays(String(n))}
                />
              ))}
            </View>
          </View>
        </>
      ) : (
        <>
          {kind === 'bond' ? (
            <View style={{ flexDirection: 'row', gap: space.xs }}>
              {(['TRY', 'USD', 'EUR'] as const).map((c) => (
                <Chip
                  key={c}
                  label={c === 'TRY' ? 'TL' : c}
                  selected={currency === c}
                  onPress={() => {
                    setCurrency(c);
                    setFxTouched(false);
                    setFx('');
                  }}
                />
              ))}
            </View>
          ) : null}
          <TextField
            label="Nominal"
            value={nominal}
            onChangeText={setNominal}
            placeholder="ör. 10.000"
            keyboardType="decimal-pad"
          />
          {kind === 'bill' ? (
            <TextField
              label="Alış fiyatı (100 nominal için)"
              value={buyPrice}
              onChangeText={setBuyPrice}
              placeholder="ör. 82,15"
              keyboardType="decimal-pad"
            />
          ) : (
            <TextField
              label={`Ödenen toplam (${currency === 'TRY' ? '₺' : currency})`}
              value={paid}
              onChangeText={setPaid}
              placeholder="0,00"
              keyboardType="decimal-pad"
              hint="İşlemiş faiz dahil, dekontta yazan tutar."
            />
          )}
          {foreign ? (
            <TextField
              label={`Kur (1 ${currency} kaç ₺)`}
              value={fx}
              onChangeText={(t) => {
                setFxTouched(true);
                setFx(t);
              }}
              placeholder="0,0000"
              keyboardType="decimal-pad"
            />
          ) : null}
          <TextField
            label={kind === 'bill' ? 'Vade günü (GG.AA.YYYY)' : 'Vade günü (isteğe bağlı)'}
            value={endText}
            onChangeText={setEndText}
            placeholder="ör. 14.07.2027"
            keyboardType="numbers-and-punctuation"
          />
        </>
      )}

      {kind !== 'bond' ? (
        <TextField
          label="Stopaj (%)"
          value={taxPct}
          onChangeText={setTaxPct}
          placeholder={kind === 'deposit' ? 'ör. 17,5' : 'ör. 0'}
          keyboardType="decimal-pad"
          hint={
            kind === 'deposit'
              ? 'Dekontta yazan oran. Oran vadeye göre değişir ve dönem dönem güncellenir.'
              : 'Banka bonoda stopaj kesiyorsa oranı; kesmiyorsa 0.'
          }
        />
      ) : null}

      {plan ? <Summary plan={plan} fx={fxN ?? 1} /> : null}

      <View style={{ gap: space.xs }}>
        <Text variant="caption" tone="secondary">
          Ödeme
        </Text>
        <SegmentedControl
          size="sm"
          value={payment}
          onChange={setPayment}
          options={[
            { key: 'cash', label: 'Portföy nakdi' },
            { key: 'external', label: 'Dışarıdan yeni para' },
          ]}
        />
        <Text variant="footnote" tone="secondary">
          {payment === 'cash'
            ? 'Nakit yetmezse eksik kısım için otomatik para yatırma eklenir.'
            : 'Tutar kadar para girişi de aynı anda kaydedilir.'}
        </Text>
      </View>

      {error ? (
        <Text variant="footnote" tone="down">
          {error}
        </Text>
      ) : null}
      <Button label="Kaydet" fullWidth disabled={lock.busy} onPress={submit} />
    </Screen>
  );
}

/** What the holding comes to: the term's interest, or the bill's yield. */
function Summary({
  plan,
  fx,
}: {
  plan: { terms: CustomTerms; quantity: number; cost: number };
  fx: number;
}) {
  const t = plan.terms;
  const lines: [string, string][] = [];
  if (t.kind === 'deposit') {
    const r = depositInterest(String(plan.quantity), t);
    lines.push(
      ['Vade sonu', `${show(t.end)} · ${r.days} gün`],
      ['Brüt faiz', formatMoney(r.gross.toNumber())],
      ['Stopaj', formatMoney(r.tax.toNumber())],
      ['Net faiz', formatMoney(r.net.toNumber())],
      ['Vadede', formatMoney(r.net.plus(plan.quantity).toNumber())],
    );
  } else if (t.kind === 'bill') {
    const y = billYield(t);
    const gain = plan.quantity - plan.cost;
    const tax = (gain * Number(t.taxPct)) / 100;
    lines.push(
      ['Ödenen', formatMoney(plan.cost)],
      ['Vade sonu', `${show(t.end)} · ${dayCount(t.start, t.end)} gün`],
      ['Vadede (stopaj sonrası)', formatMoney(plan.quantity - tax)],
      [
        'Yıllık getiri',
        `${formatPercent(y.compound, { decimals: 2 })} bileşik · ${formatPercent(y.simple, { decimals: 2 })} basit`,
      ],
    );
  } else {
    lines.push(
      [
        'Fiyat (100 nominal)',
        (plan.cost / plan.quantity) * 100 > 0
          ? ((plan.cost / plan.quantity) * 100).toFixed(4).replace('.', ',')
          : '—',
      ],
      ['Tutar (₺)', formatMoney(plan.cost * fx)],
    );
  }
  return (
    <Card style={{ gap: space.xs }}>
      {lines.map(([k, v]) => (
        <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="footnote" tone="secondary">
            {k}
          </Text>
          <Text variant="footnote" style={{ fontVariant: ['tabular-nums'] }}>
            {v}
          </Text>
        </View>
      ))}
    </Card>
  );
}
