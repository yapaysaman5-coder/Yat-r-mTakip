/**
 * Göstergeler arayüzü (docs/01-PROJE-DOKUMANI.md §6.17.2):
 *
 * - `ChartLegend`: every indicator on the chart with its values at the crosshair (or the last
 *   point), TradingView style; tapping one opens its settings.
 * - `IndicatorSheet`: what is on the chart, the favourites, then every indicator by group
 *   (MavilimW family, Kıvanç Özbilgiç · Anıl Özekşi, averages, bands, oscillators) with a
 *   search, a ☆ to favour and an ⓘ that says what it shows and who made it.
 * - `IndicatorEditSheet`: one indicator's parameters, favourite and removal.
 */
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Info,
  Minus,
  Plus,
  Settings2,
  SlidersHorizontal,
  Star,
  X,
  type LucideIcon,
} from 'lucide-react-native';
import { useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInRight } from 'react-native-reanimated';

import {
  GROUPS,
  INDICATORS,
  paramsOf,
  type IndicatorDef,
  type IndicatorParam,
} from '@/chart/core/indicators';
import { formatValue } from '@/chart/core/scale';
import { choiceKey, type IndicatorChoice, type LegendItem } from '@/chart/models/full';
import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, radius, space } from '@/theme/tokens';
import { IconButton, ListRow, PressableScale, Sheet, Text, Toggle } from '@/ui';
import { formatNumber } from '@/utils/format';

import { hasLevels, LevelEditor } from './LevelEditor';

const num = (v: number, d: number) => formatNumber(v, { minDecimals: d, maxDecimals: d });

// ── Choices ──────────────────────────────────────────────────────────────────

/** Rows the sheet offers: one per indicator; the averages as their usual lengths. */
export const TEMPLATES: IndicatorChoice[] = Object.values(INDICATORS).flatMap((def) =>
  def.id === 'sma'
    ? [20, 50, 200].map((n) => ({ id: 'sma', params: { n } }))
    : def.id === 'ema'
      ? [20, 50].map((n) => ({ id: 'ema', params: { n } }))
      : [{ id: def.id }],
);

/** Lower-pane oscillators read prices: the portfolio chart offers its overlays and the fall. */
export const offeredOn = (def: IndicatorDef, asset: boolean) =>
  asset || def.place === 'main' || def.id === 'drawdown';

/** Averages are matched by length (HO 50 and HO 200 are two rows); others by indicator. */
const byKey = (id: string) => INDICATORS[id]?.group === 'average';

export function isOn(list: readonly IndicatorChoice[], t: IndicatorChoice): boolean {
  return byKey(t.id)
    ? list.some((c) => choiceKey(c) === choiceKey(t))
    : list.some((c) => c.id === t.id);
}

export function toggleChoice(list: readonly IndicatorChoice[], t: IndicatorChoice) {
  if (!isOn(list, t)) return [...list, t];
  return byKey(t.id)
    ? list.filter((c) => choiceKey(c) !== choiceKey(t))
    : list.filter((c) => c.id !== t.id);
}

export const isFavorite = (favs: readonly IndicatorChoice[], c: IndicatorChoice) =>
  favs.some((f) => choiceKey(f) === choiceKey(c));

export const toggleFavorite = (favs: readonly IndicatorChoice[], c: IndicatorChoice) =>
  isFavorite(favs, c) ? favs.filter((f) => choiceKey(f) !== choiceKey(c)) : [...favs, c];

export const labelOf = (c: IndicatorChoice) => {
  const def = INDICATORS[c.id];
  return def ? def.short(paramsOf(c.id, c.params)) : c.id;
};

// ── Legend ───────────────────────────────────────────────────────────────────

/**
 * The chart's legend: each line's name and, for indicators, their values at point `at` (the
 * crosshair, or the last point in view).
 */
export function ChartLegend({
  items,
  at,
  onPress,
  onRemove,
  onToggleName,
  onLines,
  actions,
}: {
  items: LegendItem[];
  at: number;
  /** An indicator's settings (for one the screen computes, its "Neden?" page). */
  onPress: (choice: IndicatorChoice) => void;
  /** Take an indicator off the chart. */
  onRemove?: (choice: IndicatorChoice) => void;
  /** Hide or show an indicator's name (legend and pane). */
  onToggleName?: (choice: IndicatorChoice) => void;
  /** A lower-pane indicator's horizontal lines (levels, grid). */
  onLines?: (choice: IndicatorChoice) => void;
  /** Items that do something when tapped (the cost line shows the trades), by item id. */
  actions?: Record<string, { on: boolean; onLabel: string; hint: string; onPress: () => void }>;
}) {
  const { colors } = useTheme();
  // The indicator whose buttons (settings, name, remove) are showing.
  const [open, setOpen] = useState<string | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const xs = useRef<Record<string, number>>({});
  if (items.length === 0) return null;
  return (
    <ScrollView
      ref={scroll}
      horizontal
      style={{ flexGrow: 0, flexShrink: 0 }}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.xs, paddingHorizontal: GUTTER, paddingTop: space.xs }}>
      {items.map((l) => {
        const body = (
          <>
            <View
              style={{
                width: 12,
                height: l.dash ? 0 : 3,
                borderRadius: 2,
                backgroundColor: l.dash ? 'transparent' : l.color,
                borderTopWidth: l.dash ? 2 : 0,
                borderStyle: 'dashed',
                borderColor: l.color,
              }}
            />
            {l.nameHidden ? null : (
              <Text
                variant="caption"
                tone={actions?.[l.id]?.on ? undefined : 'secondary'}
                color={actions?.[l.id]?.on ? colors.accent : undefined}>
                {actions?.[l.id]?.on ? actions[l.id].onLabel : l.name}
              </Text>
            )}
            {l.read && l.format
              ? l.read
                  .filter((r) => Number.isFinite(r.values[at]))
                  .map((r) => (
                    <Text key={r.name} variant="numS" color={r.color}>
                      {formatValue(r.values[at], l.format!)}
                    </Text>
                  ))
              : null}
            {l.note && !l.read?.some((r) => Number.isFinite(r.values[at])) ? (
              <Text variant="caption" tone="tertiary">
                {l.note}
              </Text>
            ) : null}
          </>
        );
        const style = {
          flexDirection: 'row' as const,
          alignItems: 'center' as const,
          gap: 5,
          height: 26,
          paddingHorizontal: l.choice ? space.sm : 2,
          borderRadius: radius.pill,
          backgroundColor: l.choice ? colors.surfaceAlt : 'transparent',
        };
        const action = actions?.[l.id];
        if (action) {
          return (
            <PressableScale
              key={l.id}
              onPress={action.onPress}
              haptic="selection"
              accessibilityRole="button"
              accessibilityState={{ selected: action.on }}
              accessibilityLabel={l.name}
              accessibilityHint={action.hint}
              style={{
                ...style,
                paddingHorizontal: space.sm,
                backgroundColor: action.on ? colors.accentSoft : colors.surfaceAlt,
              }}>
              {body}
            </PressableScale>
          );
        }
        if (l.choice) {
          const choice = l.choice;
          const isOpen = open === l.id;
          const external = !!INDICATORS[choice.id]?.external;
          const tool = (
            icon: LucideIcon,
            label: string,
            hint: string,
            run: () => void,
            tint: string = colors.text,
          ) => {
            const Icon = icon;
            return (
              <PressableScale
                key={label}
                onPress={() => {
                  setOpen(null);
                  run();
                }}
                haptic="selection"
                accessibilityRole="button"
                accessibilityLabel={hint}
                hitSlop={3}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  height: 30,
                  paddingHorizontal: 10,
                  borderRadius: 15,
                  backgroundColor: colors.surface,
                }}>
                <Icon size={15} color={tint} strokeWidth={2.2} />
                <Text variant="caption" color={tint}>
                  {label}
                </Text>
              </PressableScale>
            );
          };
          return (
            <View
              key={l.id}
              onLayout={(e) => {
                xs.current[l.id] = e.nativeEvent.layout.x;
              }}
              style={{
                ...style,
                paddingRight: isOpen ? 3 : style.paddingHorizontal,
                backgroundColor: isOpen ? colors.accentSoft : style.backgroundColor,
                height: 36,
              }}>
              <PressableScale
                onPress={() => {
                  const next = isOpen ? null : l.id;
                  setOpen(next);
                  // The opened menu slides out to the right: bring the item to the left edge.
                  if (next !== null) {
                    const x = xs.current[l.id] ?? 0;
                    setTimeout(
                      () =>
                        scroll.current?.scrollTo({ x: Math.max(0, x - GUTTER), animated: true }),
                      30,
                    );
                  }
                }}
                haptic="selection"
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                accessibilityLabel={l.name}
                accessibilityHint="Ayarlar, çizgiler, isim gizleme ve kaldırma seçeneklerini yana açar"
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 36 }}>
                {body}
                {isOpen ? (
                  <ChevronLeft size={13} color={colors.accent} />
                ) : (
                  <ChevronRight size={12} color={colors.textTertiary} />
                )}
              </PressableScale>
              {isOpen ? (
                <Animated.View
                  entering={FadeInRight.duration(200)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  {external
                    ? tool(Info, 'Neden?', `${l.name}: neden bu kademe?`, () => onPress(choice))
                    : tool(Settings2, 'Ayarlar', `${l.name} ayarları`, () => onPress(choice))}
                  {onLines && hasLevels(choice)
                    ? tool(SlidersHorizontal, 'Çizgiler', `${l.name}: yatay çizgiler`, () =>
                        onLines(choice),
                      )
                    : null}
                  {onToggleName
                    ? tool(
                        l.nameHidden ? Eye : EyeOff,
                        l.nameHidden ? 'İsmi göster' : 'İsmi gizle',
                        l.nameHidden ? `${l.name}: ismi göster` : `${l.name}: ismi gizle`,
                        () => onToggleName(choice),
                      )
                    : null}
                  {onRemove
                    ? tool(X, 'Kaldır', `${l.name} kaldır`, () => onRemove(choice), colors.down)
                    : null}
                </Animated.View>
              ) : null}
            </View>
          );
        }
        return (
          <View key={l.id} style={style}>
            {body}
          </View>
        );
      })}
    </ScrollView>
  );
}

// ── Parameters ───────────────────────────────────────────────────────────────

const decimalsOf = (p: IndicatorParam) => {
  const step = p.step ?? 1;
  return step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
};

/** Steppers for an indicator's parameters, kept inside each one's limits. */
export function ParamEditor({
  def,
  params,
  onChange,
}: {
  def: IndicatorDef;
  params: Record<string, number>;
  onChange: (params: Record<string, number>) => void;
}) {
  const { colors } = useTheme();
  if (def.params.length === 0) {
    return (
      <Text variant="footnote" tone="tertiary">
        Ayarı yok: orijinal tanımıyla hesaplanır.
      </Text>
    );
  }
  return (
    <View style={{ gap: space.xs }}>
      {def.params.map((p) => {
        const d = decimalsOf(p);
        const v = params[p.key] ?? p.value;
        const set = (next: number) => {
          const k = 10 ** d;
          const clean = Math.round(Math.min(p.max, Math.max(p.min, next)) * k) / k;
          onChange({ ...params, [p.key]: clean });
        };
        const step = p.step ?? 1;
        if (p.toggle) {
          return (
            <View
              key={p.key}
              style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
              <View style={{ flex: 1 }}>
                <Text variant="callout">{p.label}</Text>
                <Text variant="caption" tone="tertiary">
                  {`varsayılan ${p.value === 1 ? 'açık' : 'kapalı'}`}
                </Text>
              </View>
              <Toggle
                value={v === 1}
                onValueChange={(on) => onChange({ ...params, [p.key]: on ? 1 : 0 })}
                accessibilityLabel={p.label}
              />
            </View>
          );
        }
        return (
          <View
            key={p.key}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
            <View style={{ flex: 1 }}>
              <Text variant="callout">{p.label}</Text>
              <Text variant="caption" tone="tertiary">
                {`${num(p.min, d)}–${num(p.max, d)} · varsayılan ${num(p.value, d)}`}
              </Text>
            </View>
            <Stepper
              icon={Minus}
              label={`${p.label} azalt`}
              disabled={v <= p.min}
              onPress={() => set(v - step)}
            />
            <Text
              variant="numM"
              style={{ minWidth: 48, textAlign: 'center' }}
              color={v === p.value ? colors.text : colors.accent}>
              {num(v, d)}
            </Text>
            <Stepper
              icon={Plus}
              label={`${p.label} artır`}
              disabled={v >= p.max}
              onPress={() => set(v + step)}
            />
          </View>
        );
      })}
    </View>
  );
}

function Stepper({
  icon: Icon,
  label,
  disabled,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={disabled ? undefined : onPress}
      haptic="selection"
      scaleTo={0.9}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceAlt,
        opacity: disabled ? 0.4 : 1,
      }}>
      <Icon size={18} color={colors.text} strokeWidth={2.4} />
    </PressableScale>
  );
}

function StarButton({ on, onPress, name }: { on: boolean; onPress: () => void; name: string }) {
  const { colors } = useTheme();
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.85}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? `${name}: favorilerden çıkar` : `${name}: favorilere ekle`}
      style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
      <Star
        size={20}
        color={on ? colors.market.crypto : colors.textTertiary}
        fill={on ? colors.market.crypto : 'transparent'}
        strokeWidth={2}
      />
    </PressableScale>
  );
}

// ── One indicator ────────────────────────────────────────────────────────────

export function IndicatorEditSheet({
  choice,
  onClose,
  onChange,
  onRemove,
  favorites,
  onFavorites,
  note,
}: {
  choice: IndicatorChoice | null;
  onClose: () => void;
  onChange: (next: IndicatorChoice) => void;
  onRemove: () => void;
  favorites: readonly IndicatorChoice[];
  onFavorites: (list: IndicatorChoice[]) => void;
  /** A line under the description (e.g. a line chart computes highs and lows from closes). */
  note?: string | null;
}) {
  const { colors } = useTheme();
  const def = choice ? INDICATORS[choice.id] : null;
  const params = choice ? paramsOf(choice.id, choice.params) : {};
  return (
    <Sheet
      visible={!!choice && !!def}
      onClose={onClose}
      title={def ? def.short(params) : ''}
      subtitle={def?.credit ?? def?.name}
      scroll>
      {def && choice ? (
        <View style={{ gap: space.md }}>
          <Text variant="footnote" tone="secondary">
            {def.about}
          </Text>
          {note && def.usesRange ? (
            <Text variant="footnote" tone="tertiary">
              {note}
            </Text>
          ) : null}
          <ParamEditor
            def={def}
            params={params}
            onChange={(p) => onChange({ ...choice, params: p })}
          />
          {hasLevels(choice) ? (
            <Animated.View entering={FadeIn} style={{ gap: space.sm }}>
              <Text variant="title3">Yatay çizgiler</Text>
              <LevelEditor choice={choice} onChange={onChange} />
            </Animated.View>
          ) : null}
          <View style={{ flexDirection: 'row', gap: space.sm, flexWrap: 'wrap' }}>
            <ActionPill
              icon={Star}
              label={isFavorite(favorites, choice) ? 'Favoride' : 'Favorilere ekle'}
              active={isFavorite(favorites, choice)}
              onPress={() => onFavorites(toggleFavorite(favorites, choice))}
            />
            {def.params.length ? (
              <ActionPill
                icon={Settings2}
                label="Varsayılana dön"
                onPress={() =>
                  onChange({ id: choice.id, hideName: choice.hideName, look: choice.look })
                }
              />
            ) : null}
            <ActionPill icon={X} label="Grafikten kaldır" color={colors.down} onPress={onRemove} />
          </View>
        </View>
      ) : null}
    </Sheet>
  );
}

function ActionPill({
  icon: Icon,
  label,
  onPress,
  active,
  color,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  active?: boolean;
  color?: string;
}) {
  const { colors } = useTheme();
  const fg = color ?? (active ? colors.accent : colors.text);
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 40,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        backgroundColor: active ? colors.accentSoft : colors.surfaceAlt,
      }}>
      <Icon size={17} color={fg} strokeWidth={2.2} />
      <Text variant="subhead" color={fg}>
        {label}
      </Text>
    </PressableScale>
  );
}

// ── The list ─────────────────────────────────────────────────────────────────

const fold = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export function IndicatorSheet({
  visible,
  onClose,
  indicators,
  onIndicators,
  favorites,
  onFavorites,
  onEdit,
  asset,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  indicators: readonly IndicatorChoice[];
  onIndicators: (list: IndicatorChoice[]) => void;
  favorites: readonly IndicatorChoice[];
  onFavorites: (list: IndicatorChoice[]) => void;
  /** Opens one indicator's settings. */
  onEdit: (choice: IndicatorChoice) => void;
  asset: boolean;
  /** Comparisons and the goal line (portfolio), under the indicators. */
  footer?: ReactNode;
}) {
  const { colors } = useTheme();
  const [about, setAbout] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const q = fold(query.trim());
  const matches = (t: IndicatorChoice) => {
    const def = INDICATORS[t.id];
    if (!def || !offeredOn(def, asset)) return false;
    if (!q) return true;
    return [def.name, def.short(paramsOf(t.id, t.params)), def.credit ?? '', def.id].some((s) =>
      fold(s).includes(q),
    );
  };

  const row = (t: IndicatorChoice, keyPrefix: string) => {
    const def = INDICATORS[t.id];
    const key = `${keyPrefix}:${choiceKey(t)}`;
    const label = def.short(paramsOf(t.id, t.params));
    const title = def.group === 'average' || label === def.name ? label : `${def.name} · ${label}`;
    return (
      <ListRow
        key={key}
        title={
          def.group === 'average'
            ? `${def.name.split(' (')[0]} · ${label}`
            : label.startsWith(def.name.split(' ')[0])
              ? label
              : title
        }
        subtitle={about === key ? def.about : def.credit}
        leading={
          <IconButton
            icon={Info as LucideIcon}
            size={32}
            variant="plain"
            accessibilityLabel={`${def.name} nedir?`}
            onPress={() => setAbout((a) => (a === key ? null : key))}
          />
        }
        trailing={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
            <StarButton
              on={isFavorite(favorites, t)}
              name={label}
              onPress={() => onFavorites(toggleFavorite(favorites, t))}
            />
            <Toggle
              value={isOn(indicators, t)}
              onValueChange={() => onIndicators(toggleChoice(indicators, t))}
              accessibilityLabel={label}
            />
          </View>
        }
      />
    );
  };

  const active = indicators.filter((c) => INDICATORS[c.id] && offeredOn(INDICATORS[c.id], asset));
  const favs = favorites.filter(matches);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Göstergeler"
      subtitle={`${active.length} grafikte · seçimler hatırlanır`}
      scroll>
      <View style={{ gap: space.md }}>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Gösterge ara: MavilimW, OTT, RSI…"
          placeholderTextColor={colors.textTertiary}
          accessibilityLabel="Gösterge ara"
          autoCorrect={false}
          style={{
            height: 44,
            borderRadius: radius.sm,
            paddingHorizontal: space.md,
            backgroundColor: colors.surfaceAlt,
            color: colors.text,
            fontSize: 15,
          }}
        />
        {!q && active.length > 0 ? (
          <View>
            <Text variant="overline" tone="secondary">
              GRAFİKTE
            </Text>
            {active.map((c) => {
              const def = INDICATORS[c.id];
              const label = def.short(paramsOf(c.id, c.params));
              return (
                <ListRow
                  key={`on:${choiceKey(c)}`}
                  title={label}
                  subtitle={def.credit ?? def.name}
                  onPress={() => onEdit(c)}
                  trailing={
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}>
                      <StarButton
                        on={isFavorite(favorites, c)}
                        name={label}
                        onPress={() => onFavorites(toggleFavorite(favorites, c))}
                      />
                      <IconButton
                        icon={def.external ? Info : Settings2}
                        size={34}
                        accessibilityLabel={def.external ? `${label}: neden?` : `${label} ayarları`}
                        onPress={() => onEdit(c)}
                      />
                      <IconButton
                        icon={X}
                        size={34}
                        accessibilityLabel={`${label}: kaldır`}
                        onPress={() =>
                          onIndicators(indicators.filter((x) => choiceKey(x) !== choiceKey(c)))
                        }
                      />
                    </View>
                  }
                />
              );
            })}
          </View>
        ) : null}
        {favs.length > 0 ? (
          <View>
            <Text variant="overline" tone="secondary">
              FAVORİLER
            </Text>
            {favs.map((t) => row(t, 'fav'))}
          </View>
        ) : null}
        {GROUPS.map((g) => {
          const list = TEMPLATES.filter((t) => INDICATORS[t.id].group === g.key && matches(t));
          if (list.length === 0) return null;
          return (
            <View key={g.key}>
              <Text variant="overline" tone="secondary">
                {g.title.toLocaleUpperCase('tr-TR')}
              </Text>
              {list.map((t) => row(t, g.key))}
            </View>
          );
        })}
        {q && !TEMPLATES.some(matches) ? (
          <Text variant="footnote" tone="tertiary">
            {`"${query.trim()}" ile eşleşen gösterge yok.`}
          </Text>
        ) : null}
        {!asset ? (
          <Text variant="footnote" tone="tertiary">
            Portföy grafiğinde fiyat osilatörleri (RSI, MACD…) yok: para girişi yükseliş gibi
            görünürdü. Zirveden düşüş getiri endeksiyle ölçülür.
          </Text>
        ) : null}
        <Text variant="footnote" tone="tertiary">
          Ucuzluk dışındakiler orijinal Pine Script kaynaklarından birebir hesaplanır; Ucuzluk bu
          uygulamanın kendi araştırmasıdır (docs/arastirma/ucuzluk). Hacim gerektirenler (VWAP, MFI,
          OBV) yok: uygulama hacim verisi tutmuyor. Göstergeler ölçüm aracıdır, al-sat önerisi
          değildir.
        </Text>
        {footer}
      </View>
    </Sheet>
  );
}
