/**
 * Tam ekran grafik › Çiz (docs/01-PROJE-DOKUMANI.md §6.17.1): the drawing tools row, the panel
 * of the selected drawing and the quantity sheet of a position.
 *
 * The chart only measures: a position shows what the levels the user set would mean (R/K, %
 * and amounts, which one the price reached first); it never suggests a level.
 */
import {
  ArrowDownRight,
  ArrowRightToLine,
  ArrowUpDown,
  ArrowUpRight,
  Check,
  Equal,
  Magnet,
  Minus,
  Trash2,
  TrendingUp,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import {
  flipped,
  positionMetrics,
  positionOutcome,
  trendChange,
  type Drawing,
  type DrawingKind,
  type PriceSource,
} from '@/chart/core/drawings';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, radius, space } from '@/theme/tokens';
import { Button, Chip, IconButton, PressableScale, Sheet, Text, TextField } from '@/ui';
import {
  formatNumber,
  formatPercent,
  formatPrice,
  parseNumberInput,
  type CurrencyCode,
} from '@/utils/format';
import { useAmounts } from '@/ui/useAmounts';

export const DRAW_TOOLS: {
  kind: DrawingKind;
  label: string;
  title: string;
  icon: LucideIcon;
  hint: string;
}[] = [
  {
    kind: 'hline',
    label: 'Yatay',
    title: 'Yatay çizgi',
    icon: Minus,
    hint: 'Bir seviyeye dokun ya da çizgiyi sürükleyerek yerleştir.',
  },
  {
    kind: 'trend',
    label: 'Trend',
    title: 'Trend çizgisi',
    icon: TrendingUp,
    hint: 'Başlangıçtan bitişe sürükle ya da bir noktaya dokun.',
  },
  {
    kind: 'channel',
    label: 'Kanal',
    title: 'Paralel kanal',
    icon: Equal,
    hint: 'Taban çizgisini sürükle; sonra ortadaki tutamaçla genişliği ayarla.',
  },
  {
    kind: 'long',
    label: 'Uzun',
    title: 'Uzun pozisyon',
    icon: ArrowUpRight,
    hint: 'Girişe dokun; hedef ve stop tutamaçlarını sürükleyerek kendi seviyeni koy.',
  },
  {
    kind: 'short',
    label: 'Kısa',
    title: 'Kısa pozisyon',
    icon: ArrowDownRight,
    hint: 'Girişe dokun; hedef ve stop tutamaçlarını sürükleyerek kendi seviyeni koy.',
  },
];

export const toolOf = (kind: DrawingKind) => DRAW_TOOLS.find((t) => t.kind === kind)!;

/**
 * The drawing tools, in place of the chart's dock while drawing: the tools as big buttons (as
 * large as the dock's), and above them the magnet, clearing and "Bitti" as full-size pills.
 * On its side the screen has little height: one row of pills.
 */
export function DrawToolbar({
  tool,
  onTool,
  magnet,
  onMagnet,
  count,
  onClearAll,
  onDone,
  landscape = false,
}: {
  tool: DrawingKind | null;
  onTool: (k: DrawingKind | null) => void;
  magnet: boolean;
  onMagnet: (v: boolean) => void;
  count: number;
  onClearAll: () => void;
  onDone: () => void;
  landscape?: boolean;
}) {
  const { colors } = useTheme();
  const pick = (k: DrawingKind) => onTool(tool === k ? null : k);
  const actions = (
    <>
      <ActionPill
        icon={Magnet}
        label={magnet ? 'Mıknatıs açık' : 'Mıknatıs'}
        active={magnet}
        onPress={() => onMagnet(!magnet)}
        accessibilityLabel={
          magnet ? 'Mıknatısı kapat' : 'Mıknatıs: mumların açılış, yüksek, düşük, kapanışına yapış'
        }
      />
      {count > 0 ? (
        <ActionPill
          icon={Trash2}
          label={`Sil (${count})`}
          onPress={onClearAll}
          accessibilityLabel={`Bu grafikteki ${count} çizimi sil`}
        />
      ) : null}
    </>
  );
  const done = (
    <ActionPill
      icon={Check}
      label="Bitti"
      filled
      onPress={onDone}
      accessibilityLabel="Çizimi bitir"
    />
  );

  if (landscape) {
    return (
      <ScrollView
        horizontal
        style={{ flexGrow: 0, flexShrink: 0 }}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.xs, alignItems: 'center', paddingHorizontal: GUTTER }}>
        {done}
        <Bar />
        {DRAW_TOOLS.map((t) => (
          <ActionPill
            key={t.kind}
            icon={t.icon}
            label={t.label}
            active={tool === t.kind}
            onPress={() => pick(t.kind)}
            accessibilityLabel={`Çizim aracı: ${t.title}`}
          />
        ))}
        <Bar />
        {actions}
      </ScrollView>
    );
  }
  return (
    <View style={{ gap: space.sm, paddingHorizontal: space.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
        <Text variant="overline" tone="secondary" style={{ flex: 1, paddingLeft: space.xs }}>
          ÇİZİM ARAÇLARI
        </Text>
        {actions}
        {done}
      </View>
      <View
        style={{
          flexDirection: 'row',
          padding: space.xs,
          gap: space.xs,
          borderRadius: radius.md,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
        }}>
        {DRAW_TOOLS.map((t) => (
          <ToolButton
            key={t.kind}
            icon={t.icon}
            label={t.label}
            active={tool === t.kind}
            onPress={() => pick(t.kind)}
            accessibilityLabel={`Çizim aracı: ${t.title}`}
          />
        ))}
      </View>
    </View>
  );
}

/** A tool: a big target with its icon and name; the one in hand is filled. */
function ToolButton({
  icon: Icon,
  label,
  active,
  onPress,
  accessibilityLabel,
}: {
  icon: LucideIcon;
  label: string;
  active: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const fg = active ? colors.accent : colors.text;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.92}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}
      style={{
        flex: 1,
        minHeight: 64,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        borderRadius: radius.sm,
        borderWidth: 1.5,
        borderColor: active ? colors.accent : 'transparent',
        backgroundColor: active ? colors.accentSoft : colors.surfaceAlt,
      }}>
      <Icon size={24} color={fg} strokeWidth={2.2} />
      <Text
        variant="caption"
        numberOfLines={1}
        color={active ? colors.accent : colors.textSecondary}
        style={{ fontSize: 12.5 }}>
        {label}
      </Text>
    </PressableScale>
  );
}

/** A full-height pill (40 pt) for the actions around the tools. */
function ActionPill({
  icon: Icon,
  label,
  active = false,
  filled = false,
  onPress,
  accessibilityLabel,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  filled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const fg = filled ? colors.textOnAccent : active ? colors.accent : colors.text;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.94}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 40,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: filled
          ? colors.ctaGradient[0]
          : active
            ? colors.accentSoft
            : colors.surfaceAlt,
      }}>
      <Icon size={18} color={fg} strokeWidth={2.3} />
      <Text variant="subhead" color={fg}>
        {label}
      </Text>
    </PressableScale>
  );
}

function Bar() {
  const { colors } = useTheme();
  return (
    <View style={{ width: 1, height: 24, backgroundColor: colors.border, marginHorizontal: 2 }} />
  );
}

/**
 * What the selected drawing says, and what can be changed on it: colour, carrying a line on,
 * the side and the quantity of a position, deleting it.
 */
export function DrawingPanel({
  drawing,
  times,
  prices,
  last,
  currency,
  palette,
  onChange,
  onDelete,
  onClose,
  onQty,
}: {
  drawing: Drawing;
  times: readonly number[];
  prices: PriceSource;
  /** The latest price (for a level's distance). */
  last: number | null;
  currency: CurrencyCode;
  palette: string[];
  onChange: (d: Drawing) => void;
  onDelete: () => void;
  onClose: () => void;
  onQty: () => void;
}) {
  const { formatMoney, formatQuantity } = useAmounts();
  const { colors } = useTheme();
  const tool = toolOf(drawing.kind);
  const position = drawing.kind === 'long' || drawing.kind === 'short';
  const line = drawing.kind === 'trend' || drawing.kind === 'channel';
  const price = (v: number) => formatPrice(v, currency);

  let facts: ReactNode = null;
  let grid: ReactNode = null;
  if (drawing.kind === 'hline') {
    const level = drawing.points[0].p;
    facts = (
      <Fact>
        {price(level)}
        {last ? ` · son fiyata ${formatPercent(level / last - 1, { sign: 'always' })}` : ''}
      </Fact>
    );
  } else if (line) {
    const ch = trendChange(drawing, times);
    facts = (
      <Fact>
        {formatPercent(ch.pct, { sign: 'always' })} · {Math.abs(ch.bars)} mum
        {drawing.kind === 'channel' ? ' · taban çizgisine göre' : ''}
      </Fact>
    );
  } else if (position) {
    const m = positionMetrics(drawing);
    const o = positionOutcome(drawing, times, prices);
    const state =
      o.state === 'target'
        ? `Hedefe ulaştı · ${o.bars} mum`
        : o.state === 'stop'
          ? `Stop oldu · ${o.bars} mum`
          : o.state === 'both'
            ? 'Aynı mumda ikisi de görüldü'
            : o.state === 'open'
              ? `Açık · ${formatPercent(o.openPct, { sign: 'always' })}`
              : 'Henüz başlamadı';
    const amount = (v: number | null) =>
      v === null ? null : formatMoney(v, { currency, sign: 'always', decimals: 0 });
    facts = (
      <Fact>
        Giriş {price(m.entry)} · {state}
      </Fact>
    );
    grid = (
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Measure
          label="HEDEF"
          color={colors.up}
          value={price(m.target)}
          change={formatPercent(m.targetPct, { sign: 'always' })}
          amount={amount(m.targetAmount)}
        />
        <Measure
          label="STOP"
          color={colors.down}
          value={price(m.stop)}
          change={formatPercent(m.stopPct, { sign: 'always' })}
          amount={amount(m.stopAmount)}
        />
        <Measure
          label="R/K"
          color={colors.textSecondary}
          value={m.ratio === null ? '—' : formatNumber(m.ratio, { minDecimals: 2, maxDecimals: 2 })}
          change={null}
          amount={drawing.qty ? `${formatQuantity(drawing.qty)} adet` : 'adet yok'}
        />
      </View>
    );
  }

  return (
    <View
      style={{
        marginHorizontal: GUTTER,
        marginTop: space.xs,
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        gap: space.xs,
      }}
      accessibilityLabel={`Seçili çizim: ${tool.title}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subhead" style={{ fontWeight: '600' }} numberOfLines={1}>
            {tool.title}
          </Text>
          {facts}
        </View>
        <IconButton icon={Trash2} accessibilityLabel="Çizimi sil" onPress={onDelete} />
        <IconButton icon={X} accessibilityLabel="Seçimi kaldır" onPress={onClose} />
      </View>
      {grid}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flexGrow: 0 }}
        contentContainerStyle={{ gap: space.xs, alignItems: 'center' }}>
        {palette.map((c, i) => (
          <PressableScale
            key={c + i}
            onPress={() => onChange({ ...drawing, color: i })}
            haptic="selection"
            accessibilityRole="button"
            accessibilityState={{ selected: drawing.color === i }}
            accessibilityLabel={`Renk ${i + 1}`}
            style={{
              width: 28,
              height: 28,
              borderRadius: 14,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: drawing.color === i ? c : 'transparent',
            }}>
            <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: c }} />
          </PressableScale>
        ))}
        <View
          style={{ width: 1, height: 22, backgroundColor: colors.border, marginHorizontal: 2 }}
        />
        {WIDTHS.map((w) => {
          const on = (drawing.width ?? 2) === w.value;
          return (
            <PressableScale
              key={w.value}
              onPress={() =>
                onChange(
                  w.value === 2 ? { ...drawing, width: undefined } : { ...drawing, width: w.value },
                )
              }
              haptic="selection"
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Kalınlık: ${w.label}`}
              style={{
                width: 34,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? colors.accentSoft : colors.surfaceAlt,
              }}>
              <View
                style={{
                  width: 16,
                  height: w.px,
                  borderRadius: w.px,
                  backgroundColor: on ? colors.accent : colors.textSecondary,
                }}
              />
            </PressableScale>
          );
        })}
        {line ? (
          <Chip
            size="sm"
            icon={ArrowRightToLine}
            label="Sağa uzat"
            selected={!!drawing.extend}
            onPress={() => onChange({ ...drawing, extend: !drawing.extend })}
            accessibilityLabel={drawing.extend ? 'Uzatmayı kapat' : 'Çizgiyi sağ kenara uzat'}
          />
        ) : null}
        {position ? (
          <>
            <Chip
              size="sm"
              icon={ArrowUpDown}
              label={drawing.kind === 'long' ? 'Kısaya çevir' : 'Uzuna çevir'}
              onPress={() => onChange(flipped(drawing))}
              accessibilityLabel="Pozisyonun yönünü çevir"
            />
            <Chip
              size="sm"
              label={drawing.qty ? `Adet ${formatQuantity(drawing.qty)}` : 'Adet gir'}
              onPress={onQty}
              accessibilityLabel="Tutarları görmek için adet gir"
            />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const WIDTHS: { value: 1 | 2 | 3; label: string; px: number }[] = [
  { value: 1, label: 'İnce', px: 1.5 },
  { value: 2, label: 'Orta', px: 2.5 },
  { value: 3, label: 'Kalın', px: 4 },
];

/** One measure of a position: its name, price, change and money. */
function Measure({
  label,
  color,
  value,
  change,
  amount,
}: {
  label: string;
  color: string;
  value: string;
  change: string | null;
  amount: string | null;
}) {
  return (
    <View style={{ flex: 1, gap: 1 }}>
      <Text variant="caption" color={color} style={{ fontWeight: '700' }}>
        {label}
      </Text>
      <Text variant="footnote" numberOfLines={1} style={{ fontWeight: '600' }}>
        {value}
        {change ? (
          <Text variant="footnote" tone="secondary">
            {` ${change}`}
          </Text>
        ) : null}
      </Text>
      {amount ? (
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {amount}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * The watch mark picked: when and at what price the instrument was put on the watchlist, and
 * how far the price has moved since. Dragging the cross moves it.
 */
export function WatchMarkPanel({
  at,
  price,
  last,
  currency,
  onClose,
}: {
  at: number;
  price: number;
  last: number | null;
  currency: CurrencyCode;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const when = new Date(at).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Istanbul',
  });
  return (
    <View
      style={{
        marginHorizontal: GUTTER,
        marginTop: space.xs,
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
      }}
      accessibilityLabel="Seçili: izleme işareti">
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="subhead" style={{ fontWeight: '600' }} numberOfLines={1}>
          İzleme işareti
        </Text>
        <Fact>
          {when} · {formatPrice(price, currency)}
          {last ? ` · o günden beri ${formatPercent(last / price - 1, { sign: 'always' })}` : ''}
        </Fact>
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          Artıyı sürükleyerek tarihini ve fiyatını değiştir.
        </Text>
      </View>
      <IconButton icon={X} accessibilityLabel="Seçimi kaldır" onPress={onClose} />
    </View>
  );
}

/** A price alarm picked on the chart: its level, how far it is, and removing it. */
export function AlertMarkPanel({
  price,
  last,
  currency,
  onDelete,
  onClose,
}: {
  price: number;
  last: number | null;
  currency: CurrencyCode;
  onDelete: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        marginHorizontal: GUTTER,
        marginTop: space.xs,
        paddingVertical: space.xs,
        paddingHorizontal: space.sm,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
      }}
      accessibilityLabel="Seçili: fiyat alarmı">
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="subhead" style={{ fontWeight: '600' }} numberOfLines={1}>
          Fiyat alarmı · {formatPrice(price, currency)}
        </Text>
        <Fact>
          {last
            ? `${price >= last ? 'Yükselişte' : 'Düşüşte'} çalar · şu an ${formatPercent(price / last - 1, { sign: 'always' })} uzakta`
            : 'Fiyat bu seviyeye gelince çalar'}
        </Fact>
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          Seviyeyi değiştirmek için çizgiyi sürükle.
        </Text>
      </View>
      <IconButton icon={Trash2} accessibilityLabel="Alarmı sil" onPress={onDelete} />
      <IconButton icon={X} accessibilityLabel="Seçimi kaldır" onPress={onClose} />
    </View>
  );
}

function Fact({ children }: { children: ReactNode }) {
  return (
    <Text variant="footnote" tone="secondary" numberOfLines={1}>
      {children}
    </Text>
  );
}

/** How many units a position is for (the amounts at its levels). */
export function QtySheet({
  drawing,
  holding,
  onClose,
  onSave,
}: {
  drawing: Drawing | null;
  /** The units held now (offered as a shortcut). */
  holding: number | null;
  onClose: () => void;
  onSave: (qty: number | undefined) => void;
}) {
  return (
    <Sheet
      visible={!!drawing}
      onClose={onClose}
      title="Pozisyon adedi"
      subtitle="Hedef ve stop tutarları bu adede göre hesaplanır.">
      {drawing ? (
        <QtyForm key={drawing.id} drawing={drawing} holding={holding} onSave={onSave} />
      ) : null}
    </Sheet>
  );
}

function QtyForm({
  drawing,
  holding,
  onSave,
}: {
  drawing: Drawing;
  holding: number | null;
  onSave: (qty: number | undefined) => void;
}) {
  const { formatQuantity } = useAmounts();
  const [text, setText] = useState(
    drawing.qty ? formatNumber(drawing.qty, { minDecimals: 0, maxDecimals: 8 }) : '',
  );
  const value = text.trim() === '' ? NaN : parseNumberInput(text);
  const bad = text.trim() !== '' && !(value > 0);
  return (
    <View style={{ gap: space.md }}>
      <TextField
        label="Adet"
        value={text}
        onChangeText={setText}
        keyboardType="decimal-pad"
        autoFocus
        error={bad ? 'Sıfırdan büyük bir sayı gir.' : null}
        hint={holding ? `Elindeki: ${formatQuantity(holding)}` : undefined}
      />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {holding ? (
          <Button
            label="Elimdeki adet"
            variant="secondary"
            onPress={() => setText(formatNumber(holding, { minDecimals: 0, maxDecimals: 8 }))}
            style={{ flex: 1 }}
          />
        ) : null}
        {drawing.qty ? (
          <Button
            label="Adedi kaldır"
            variant="secondary"
            onPress={() => onSave(undefined)}
            style={{ flex: 1 }}
          />
        ) : null}
      </View>
      <Button label="Kaydet" disabled={bad || !(value > 0)} onPress={() => onSave(value)} />
    </View>
  );
}
