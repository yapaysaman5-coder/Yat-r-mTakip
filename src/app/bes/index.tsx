import { useRouter } from 'expo-router';
import { ArrowLeftRight, Landmark, Pencil, PiggyBank, Plus } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AssetPicker } from '@/components/form/AssetPicker';
import { parseDay } from '@/components/form/DateChoice';
import { CardTitle, Footnote, MeterRow, Stat, Stats, Verdict } from '@/components/science/bits';
import { useSubmitLock } from '@/components/form/useSubmitLock';
import { getDatabase } from '@/data/database';
import { getMarketRouter } from '@/data/market';
import { BES_ERROR, setStateBalance, switchFund } from '@/data/service/bes';
import {
  addYears,
  BES_RULES,
  besStatus,
  besSummary,
  exitEstimates,
  type BesStatus,
} from '@/data/view/besView';
import type { BesContract } from '@/data/types';
import { usePortfolioStore, usePortfolioView } from '@/state/portfolio';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import {
  AssetAvatar,
  Button,
  Card,
  Chip,
  EmptyState,
  IconButton,
  PressableScale,
  Screen,
  Sheet,
  StackHeader,
  Text,
  TextField,
  toast,
} from '@/ui';
import {
  formatDate,
  formatNumber,
  formatPercent,
  parseNumberInput,
  withPossessive,
} from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

const day = (iso: string) => formatDate(`${iso}T12:00:00Z`);
const pct = (r: number, d = 0) => formatPercent(r, { decimals: d });
function span(years: number) {
  const y = Math.floor(years);
  const m = Math.floor((years - y) * 12);
  return y > 0 ? `${y} yıl${m ? ` ${m} ay` : ''}` : `${m} ay`;
}

/**
 * Bireysel Emeklilik (docs/01-PROJE-DOKUMANI.md §6.14): the active BES portfolio's savings,
 * state contribution and its vesting, the road to retirement and what leaving would pay.
 */
export default function BesScreen() {
  const router = useRouter();
  const view = usePortfolioView();
  const contract = view.portfolio.bes;
  if (!contract) {
    return (
      <Screen header={<StackHeader title="Bireysel Emeklilik" />}>
        <EmptyState
          icon={PiggyBank}
          title="Bu portföy bir BES sözleşmesi değil"
          message="BES fonlarını, katkı paylarını ve devlet katkısını izlemek için bir BES portföyü oluştur."
          actionLabel="BES portföyü oluştur"
          onAction={() => router.push('/bes/kurulum')}
        />
      </Screen>
    );
  }
  return <BesBody contract={contract} />;
}

function BesBody({ contract }: { contract: BesContract }) {
  const { formatMoney, formatQuantity } = useAmounts();
  const { colors } = useTheme();
  const router = useRouter();
  const view = usePortfolioView();
  const today = view.today;
  const s = besSummary(view, contract, today);
  const st = besStatus(contract, today);
  const exits = exitEstimates(s, contract, today);
  const [sheet, setSheet] = useState<'state' | 'switch' | null>(null);

  return (
    <Screen
      header={
        <StackHeader
          title={view.portfolio.name}
          right={
            <IconButton
              icon={Pencil}
              accessibilityLabel="Sözleşmeyi düzenle"
              onPress={() => router.push('/bes/kurulum?duzenle=1')}
            />
          }
        />
      }>
      <Card elevated style={{ gap: space.md }}>
        <Text variant="overline" tone="tertiary">
          TOPLAM BİRİKİM{contract.company ? ` · ${contract.company.toLocaleUpperCase('tr')}` : ''}
        </Text>
        <Text variant="numXL">{formatMoney(s.total, { decimals: 0 })}</Text>
        <Stats>
          <Stat
            label="Katkı payı birikimi"
            value={formatMoney(s.fundsValue + s.cash, { decimals: 0 })}
            sub={`ödenen ${formatMoney(s.paid, { decimals: 0 })}`}
          />
          <Stat
            label="Devlet katkısı"
            value={formatMoney(s.state.balance, { decimals: 0 })}
            sub={`bugün hak edilen %${formatNumber(st.vesting * 100)}`}
          />
          <Stat
            label="Getiri (katkı payı)"
            value={formatMoney(s.gain, { decimals: 0, sign: 'always' })}
            tone={s.gain >= 0 ? 'up' : 'down'}
            sub={
              s.gainRatio !== null
                ? formatPercent(s.gainRatio, { decimals: 1, sign: 'always' })
                : undefined
            }
          />
          <Stat
            label="Fon değişimi (bu yıl)"
            value={`${s.switchesThisYear} / ${BES_RULES.switchesPerYear}`}
            sub="yılda 12 hak"
            tone={s.switchesThisYear >= BES_RULES.switchesPerYear ? 'warning' : 'primary'}
          />
        </Stats>
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <ActionTile
            icon={Plus}
            label="Katkı payı ekle"
            primary
            onPress={() => router.push('/bes/katki')}
          />
          <ActionTile icon={Landmark} label="Devlet katkısı" onPress={() => setSheet('state')} />
          <ActionTile
            icon={ArrowLeftRight}
            label="Fon değiştir"
            onPress={() => setSheet('switch')}
          />
        </View>
        {contract.opening ? (
          <Text variant="caption" tone="tertiary">
            Takip {day(contract.opening.day)} tarihinde bakiyeyle başladı; o güne kadar ödenen{' '}
            {formatMoney(contract.opening.paid, { decimals: 0 })} katkı ve getirisi hesaba dahil.
            Portföy grafiği ve getirileri bu tarihten itibaren ölçülür.
          </Text>
        ) : null}
        {s.state.lastDate ? (
          <Text variant="caption" tone="tertiary">
            Devlet katkısı bakiyesi {day(s.state.lastDate)} tarihli; şirketinin uygulamasından
            güncelleyebilirsin.
          </Text>
        ) : null}
      </Card>

      <Timeline contract={contract} status={st} today={today} />

      <Card style={{ gap: space.md }}>
        <CardTitle title="FONLARIM" right="hedef dağılım = çizgi" />
        <Text variant="caption" tone="tertiary">
          Hedef, sözleşmeyi kurarken girdiğin dağılımdır; fon değişimi onu güncellemez.
        </Text>
        {s.funds.length === 0 ? (
          <Text variant="footnote" tone="secondary">
            Henüz fon yok. İlk katkı payını ekle ya da sözleşmeden pay adetlerini gir.
          </Text>
        ) : null}
        {s.funds.map((f) => (
          <View key={f.assetId} style={{ gap: space.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
              <AssetAvatar symbol={f.code} market="fund" size={32} />
              <View style={{ flex: 1 }}>
                <Text variant="callout" numberOfLines={1}>
                  {f.code} · {f.name}
                </Text>
                <Text variant="caption" tone="secondary">
                  {formatQuantity(f.units, 6)} pay · ₺
                  {formatNumber(f.price, { maxDecimals: 6, minDecimals: 4 })}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text variant="numM">{formatMoney(f.value, { decimals: 0 })}</Text>
                <Text variant="caption" tone={f.gain >= 0 ? 'up' : 'down'}>
                  {formatMoney(f.gain, { decimals: 0, sign: 'always' })}
                  {contract.opening ? ' takipten beri' : ''}
                </Text>
              </View>
            </View>
            <MeterRow
              label="Pay / hedef"
              value={`${pct(f.weight)} / ${pct(f.target)}`}
              ratio={f.weight}
              marker={f.target}
              color={colors.market.fund}
            />
          </View>
        ))}
      </Card>

      <Card style={{ gap: space.md }}>
        <CardTitle title="ÇIKARSAM NE ALIRIM?" right="bugünkü değerlerle" />
        {exits.map((e) => (
          <View
            key={e.key}
            style={{
              gap: 6,
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: e.key === 'bugun' ? colors.accentSoft : colors.surfaceAlt,
            }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="subhead">{e.label}</Text>
              <Text variant="caption" tone="tertiary">
                {day(e.date)}
              </Text>
            </View>
            <ExitLine label="Katkı payı birikimi" value={formatMoney(e.own, { decimals: 0 })} />
            <ExitLine
              label={`Getiri vergisi (stopaj %${formatNumber(e.taxRate * 100)})`}
              value={`−${formatMoney(e.ownTax, { decimals: 0 })}`}
              tone="down"
            />
            <ExitLine
              label={`Devlet katkısı (%${formatNumber(e.stateVesting * 100)} hak edilen)`}
              value={`+${formatMoney(e.stateVested, { decimals: 0 })}`}
              tone="up"
            />
            {e.stateTax ? (
              <ExitLine
                label="Devlet katkısı getirisi vergisi"
                value={`−${formatMoney(e.stateTax, { decimals: 0 })}`}
                tone="down"
              />
            ) : null}
            {e.stateLost > 0.5 ? (
              <ExitLine
                label="Geri ödenecek devlet katkısı"
                value={formatMoney(e.stateLost, { decimals: 0 })}
              />
            ) : null}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                paddingTop: 6,
                borderTopWidth: 1,
                borderTopColor: colors.border,
              }}>
              <Text variant="callout">Eline geçen</Text>
              <Text variant="numL" tone={e.key === 'bugun' ? 'accent' : 'primary'}>
                {formatMoney(e.net, { decimals: 0 })}
              </Text>
            </View>
          </View>
        ))}
        {exits.length > 1 ? (
          <Verdict
            tone="neutral"
            title={`Beklemek ${formatMoney(exits[exits.length - 1].net - exits[0].net, { decimals: 0 })} fark ediyor`}
            text="Aynı birikimle: devlet katkısının hak edilen kısmı artar, getiri vergisi düşer. Birikimin büyümesi bu farka dahil değil."
          />
        ) : null}
        <Footnote>
          Stopaj yalnızca getiriden kesilir: 10 yıldan önce %15, 10 yıl dolunca %10, emeklilikte (10
          yıl + 56 yaş) %5. Devlet katkısı hak edişi: 3 yılda %15, 6 yılda %35, 10 yılda %60,
          emeklilikte %100.
          {s.state.received === null
            ? ' Devlet katkısının getirisinden kesilecek vergi, yatan toplam bilinmediği için hesaba katılmadı (sözleşmeden girebilirsin).'
            : ''}{' '}
          Tahmindir; şirketin kesintileri ve kesin hesabı esastır.
        </Footnote>
      </Card>

      {sheet === 'state' ? (
        <StateSheet onClose={() => setSheet(null)} current={s.state.balance} />
      ) : null}
      {sheet === 'switch' ? (
        <SwitchSheet
          onClose={() => setSheet(null)}
          funds={s.funds.map((f) => ({ code: f.code, units: f.units, price: f.price }))}
        />
      ) : null}
    </Screen>
  );
}

function Timeline({
  contract,
  status,
  today,
}: {
  contract: BesContract;
  status: BesStatus;
  today: string;
}) {
  const { colors } = useTheme();
  const start = Date.parse(`${contract.startDate}T00:00:00Z`);
  const end = Date.parse(`${status.retirement}T00:00:00Z`);
  const now = Math.min(end, Date.parse(`${today}T00:00:00Z`));
  const at = (iso: string) =>
    Math.max(0, Math.min(1, (Date.parse(`${iso}T00:00:00Z`) - start) / (end - start || 1)));
  const marks = [
    ...BES_RULES.vesting.map((v) => ({
      date: addYears(contract.startDate, v.years),
      label: `${v.years}. yıl`,
      rate: v.rate,
    })),
    { date: status.retirement, label: 'Emeklilik', rate: 1 },
  ];
  const progress = Math.max(0, Math.min(1, (now - start) / (end - start || 1)));
  return (
    <Card style={{ gap: space.md }}>
      <CardTitle title="EMEKLİLİĞE YOL" right={`${span(status.yearsIn)} oldu`} />
      <View style={{ height: 28, justifyContent: 'center' }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt }} />
        <View
          style={{
            position: 'absolute',
            left: 0,
            width: `${progress * 100}%`,
            height: 6,
            borderRadius: 3,
            backgroundColor: colors.market.fund,
          }}
        />
        {marks.map((m) => (
          <View
            key={m.label}
            style={{
              position: 'absolute',
              left: `${at(m.date) * 100}%`,
              marginLeft: -7,
              width: 14,
              height: 14,
              borderRadius: 7,
              borderWidth: 2,
              borderColor: colors.surface,
              backgroundColor: m.date <= today ? colors.market.fund : colors.borderStrong,
            }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {marks.map((m) => (
          <View
            key={m.label}
            style={{
              flexBasis: '47%',
              flexGrow: 1,
              padding: space.sm,
              borderRadius: radius.sm,
              backgroundColor: colors.surfaceAlt,
            }}>
            <Text variant="caption" tone="secondary">
              {m.label} · DK %{formatNumber(m.rate * 100)}
            </Text>
            <Text variant="subhead">{day(m.date)}</Text>
          </View>
        ))}
      </View>
      <Text variant="footnote" tone="secondary">
        {status.stage === 'emeklilik'
          ? 'Emeklilik hakkı doldu: devlet katkısının tamamı senin, getiri vergisi %5.'
          : `Emeklilik ${day(status.retirement)}: ${span(
              (Date.parse(`${status.retirement}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
                (365.2425 * 86_400_000),
            )} kaldı (10 yıl ${day(status.tenYears)}, 56 yaş ${day(status.age56)}).`}
        {status.nextVesting
          ? ` Sonraki adım ${day(status.nextVesting.date)}: devlet katkısının ${withPossessive(`%${formatNumber(status.nextVesting.rate * 100)}`)}.`
          : ''}
      </Text>
    </Card>
  );
}

function StateSheet({ onClose, current }: { onClose: () => void; current: number }) {
  const view = usePortfolioView();
  const reload = usePortfolioStore((s) => s.reload);
  const [date, setDate] = useState(day(view.today));
  const [balance, setBalance] = useState(current ? formatNumber(current, { maxDecimals: 2 }) : '');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const d = parseDay(date);
    const b = parseNumberInput(balance);
    if (!d || !Number.isFinite(b) || b < 0) {
      setError('Tarihi GG.AA.YYYY, bakiyeyi sayı olarak yaz.');
      return;
    }
    const r = await setStateBalance(await getDatabase(), view.portfolio.id, d, b);
    if (!r.ok) {
      setError(BES_ERROR[r.error.code]);
      return;
    }
    await reload();
    toast.show({ message: 'Devlet katkısı güncellendi', tone: 'success' });
    onClose();
  };
  return (
    <Sheet
      visible
      onClose={onClose}
      title="Devlet katkısı bakiyesi"
      subtitle="Devlet katkısı fonları TEFAS’ta değil: bakiyeyi şirketinin uygulamasından ya da e-Devlet’ten oku.">
      <View style={{ gap: space.md }}>
        <TextField label="Tarih" value={date} onChangeText={setDate} placeholder="GG.AA.YYYY" />
        <TextField
          label="Bakiye"
          value={balance}
          onChangeText={setBalance}
          keyboardType="decimal-pad"
          prefix="₺"
        />
        {error ? (
          <Text variant="footnote" tone="down">
            {error}
          </Text>
        ) : null}
        <Button label="Kaydet" onPress={save} fullWidth />
      </View>
    </Sheet>
  );
}

function SwitchSheet({
  onClose,
  funds,
}: {
  onClose: () => void;
  funds: { code: string; units: number; price: number }[];
}) {
  const { formatMoney, formatQuantity } = useAmounts();
  const { colors } = useTheme();
  const view = usePortfolioView();
  const reload = usePortfolioStore((s) => s.reload);
  const [from, setFrom] = useState(funds[0]?.code ?? '');
  const [to, setTo] = useState<{ code: string; name: string } | null>(null);
  const [share, setShare] = useState<'all' | 'half' | 'custom'>('all');
  const [custom, setCustom] = useState('');
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useSubmitLock();
  const held = funds.find((f) => f.code === from);
  const units = !held
    ? 0
    : share === 'all'
      ? held.units
      : share === 'half'
        ? held.units / 2
        : parseNumberInput(custom);
  const save = async () => {
    if (!held || !to || !(units > 0) || units > held.units + 1e-9) {
      setError('Satılacak fonu, alınacak fonu ve pay adedini seç.');
      return;
    }
    if (!lock.take()) return;
    const r = await switchFund(
      await getDatabase(),
      view.portfolio.id,
      { day: view.today, from, to: to.code, units },
      { router: getMarketRouter() },
    );
    if (!r.ok) {
      lock.release();
      setError(
        r.error.code === 'NO_PRICE'
          ? `${BES_ERROR.NO_PRICE}: ${r.error.funds.join(', ')}`
          : BES_ERROR[r.error.code],
      );
      return;
    }
    await reload();
    toast.show({
      message: `${formatMoney(r.amount, { decimals: 0 })} ${to.code} fonuna geçti`,
      tone: 'success',
    });
    onClose();
  };
  return (
    <Sheet
      visible
      onClose={onClose}
      title="Fon değiştir"
      subtitle="Bugünkü fiyatlardan satılır ve alınır; yılda 12 değişiklik hakkından biri sayılır.">
      <View style={{ gap: space.md }}>
        <Text variant="caption" tone="secondary">
          Satılacak fon
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {funds.map((f) => (
            <Chip
              key={f.code}
              label={f.code}
              selected={f.code === from}
              onPress={() => setFrom(f.code)}
            />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: space.xs }}>
          <Chip label="Tümü" selected={share === 'all'} onPress={() => setShare('all')} />
          <Chip label="Yarısı" selected={share === 'half'} onPress={() => setShare('half')} />
          <Chip
            label="Pay adedi"
            selected={share === 'custom'}
            onPress={() => setShare('custom')}
          />
        </View>
        {share === 'custom' ? (
          <TextField
            label={`Pay adedi (elinde ${held ? formatQuantity(held.units, 6) : 0})`}
            value={custom}
            onChangeText={setCustom}
            keyboardType="decimal-pad"
          />
        ) : null}
        <Button
          label={to ? `Alınacak: ${to.code}` : 'Alınacak fonu seç'}
          variant="secondary"
          onPress={() => setPicking(true)}
          fullWidth
        />
        {held && units > 0 ? (
          <View
            style={{
              padding: space.md,
              borderRadius: radius.md,
              backgroundColor: colors.surfaceAlt,
            }}>
            <Text variant="footnote">
              ≈ {formatMoney(units * held.price, { decimals: 0 })} · {formatQuantity(units, 6)} pay{' '}
              {from}
            </Text>
          </View>
        ) : null}
        {error ? (
          <Text variant="footnote" tone="down">
            {error}
          </Text>
        ) : null}
        <Button
          label={lock.busy ? 'Kaydediliyor…' : 'Değiştir'}
          onPress={save}
          disabled={lock.busy}
          fullWidth
        />
      </View>
      {picking ? (
        <AssetPicker
          visible={picking}
          onClose={() => setPicking(false)}
          fundType="EMK"
          initialTab="FUND"
          onPick={(a) => setTo({ code: a.symbol, name: a.name ?? a.symbol })}
        />
      ) : null}
    </Sheet>
  );
}

function ExitLine({ label, value, tone }: { label: string; value: string; tone?: 'up' | 'down' }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
      <Text variant="footnote" tone="secondary" style={{ flex: 1 }}>
        {label}
      </Text>
      <Text variant="numS" tone={tone ?? 'primary'}>
        {value}
      </Text>
    </View>
  );
}

function ActionTile({
  icon: Icon,
  label,
  primary = false,
  onPress,
}: {
  icon: typeof Plus;
  label: string;
  primary?: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.96}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        flex: 1,
        alignItems: 'center',
        gap: 6,
        paddingVertical: space.md,
        paddingHorizontal: space.xs,
        borderRadius: radius.md,
        backgroundColor: primary ? colors.accent : colors.surfaceAlt,
      }}>
      <Icon size={20} color={primary ? colors.textOnAccent : colors.accent} strokeWidth={2.4} />
      <Text
        variant="caption"
        align="center"
        numberOfLines={2}
        style={{ color: primary ? colors.textOnAccent : colors.text }}>
        {label}
      </Text>
    </PressableScale>
  );
}
