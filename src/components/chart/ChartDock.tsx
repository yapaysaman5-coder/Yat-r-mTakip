/**
 * Tam ekran grafiğin alt paneli (docs/01-PROJE-DOKUMANI.md §6.17): the range pills and a row of
 * large buttons (view, scale, indicators, favourites, ruler, drawing). The view, scale and
 * favourites buttons open their options in a panel above the row; the whole bar folds to the
 * range row alone, leaving the height to the chart (remembered).
 */
import {
  Activity,
  ChartArea,
  ChartCandlestick,
  ChartLine,
  ChevronDown,
  ChevronUp,
  PenLine,
  Ruler,
  Scale,
  Settings2,
  Star,
  type LucideIcon,
} from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { GUTTER, radius, space } from '@/theme/tokens';
import { Chip, PressableScale, Text } from '@/ui';

export interface DockOption<K extends string> {
  key: K;
  label: string;
}

export interface DockFavorite {
  key: string;
  label: string;
  color?: string;
  on: boolean;
}

type Panel = 'view' | 'scale' | 'favorites';

const TYPE_ICON: Record<string, LucideIcon> = {
  line: ChartLine,
  area: ChartArea,
  candles: ChartCandlestick,
};

export function ChartDock<R extends string, T extends string, P extends string, S extends string>({
  ranges,
  range,
  onRange,
  types,
  type,
  onType,
  periods,
  period,
  onPeriod,
  scales,
  scale,
  onScale,
  indicatorCount,
  onIndicators,
  favorites,
  onFavorite,
  onEditFavorites,
  ruler,
  onRuler,
  drawCount,
  onDraw,
  open,
  onOpen,
  landscape,
}: {
  ranges: readonly R[];
  range: R;
  onRange: (r: R) => void;
  types: DockOption<T>[];
  type: T;
  onType: (t: T) => void;
  /** Candle periods, shown when candles are drawn (null: none). */
  periods: DockOption<P>[] | null;
  period: P;
  onPeriod: (p: P) => void;
  scales: DockOption<S>[];
  scale: S;
  onScale: (s: S) => void;
  indicatorCount: number;
  onIndicators: () => void;
  favorites: DockFavorite[];
  onFavorite: (key: string) => void;
  onEditFavorites: () => void;
  ruler: boolean;
  onRuler: () => void;
  /** Drawing tools (price charts only); null hides the button. */
  drawCount: number | null;
  onDraw: () => void;
  open: boolean;
  onOpen: (open: boolean) => void;
  landscape: boolean;
}) {
  const { colors } = useTheme();
  const [panel, setPanel] = useState<Panel | null>(null);
  const shown = open ? panel : null;
  const flip = (p: Panel) => setPanel((x) => (x === p ? null : p));
  const typeLabel = types.find((t) => t.key === type)?.label ?? '';
  const periodLabel = periods?.find((p) => p.key === period)?.label;

  const rangePills = ranges.map((r) => (
    <PressableScale
      key={r}
      onPress={() => onRange(r)}
      haptic="selection"
      accessibilityRole="button"
      accessibilityState={{ selected: r === range }}
      accessibilityLabel={`Aralık ${r}`}
      style={{
        paddingHorizontal: space.sm + 2,
        minWidth: 38,
        height: 34,
        borderRadius: radius.pill,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: r === range ? colors.accentSoft : 'transparent',
      }}>
      <Text variant="subhead" color={r === range ? colors.accent : colors.textSecondary}>
        {r}
      </Text>
    </PressableScale>
  ));

  const fold = (
    <PressableScale
      onPress={() => onOpen(!open)}
      haptic="selection"
      accessibilityRole="button"
      accessibilityLabel={open ? 'Alt paneli küçült' : 'Alt paneli aç'}
      hitSlop={6}
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceAlt,
      }}>
      {open ? (
        <ChevronDown size={18} color={colors.textSecondary} strokeWidth={2.3} />
      ) : (
        <ChevronUp size={18} color={colors.textSecondary} strokeWidth={2.3} />
      )}
    </PressableScale>
  );

  const buttons = (
    <>
      <DockButton
        icon={TYPE_ICON[type] ?? ChartLine}
        label={periodLabel && type === 'candles' ? `${typeLabel} · ${periodLabel}` : typeLabel}
        active={shown === 'view'}
        onPress={() => flip('view')}
        compact={landscape}
        accessibilityLabel={`Görünüm: ${typeLabel}${periodLabel && type === 'candles' ? `, ${periodLabel}` : ''}`}
      />
      {scales.length > 1 ? (
        <DockButton
          icon={Scale}
          label={scales.find((s) => s.key === scale)?.label ?? ''}
          active={shown === 'scale'}
          onPress={() => flip('scale')}
          compact={landscape}
          accessibilityLabel="Ölçek"
        />
      ) : null}
      <DockButton
        icon={Activity}
        label="Gösterge"
        badge={indicatorCount || undefined}
        onPress={onIndicators}
        compact={landscape}
        accessibilityLabel={`Göstergeler, ${indicatorCount} açık`}
      />
      <DockButton
        icon={Star}
        label="Favoriler"
        active={shown === 'favorites'}
        onPress={() => flip('favorites')}
        compact={landscape}
        accessibilityLabel="Favori göstergeler"
      />
      <DockButton
        icon={Ruler}
        label="Cetvel"
        active={ruler}
        onPress={onRuler}
        compact={landscape}
        accessibilityLabel={ruler ? 'Cetveli kapat' : 'Cetvel: tek parmakla ölç'}
      />
      {drawCount !== null ? (
        <DockButton
          icon={PenLine}
          label="Çiz"
          badge={drawCount || undefined}
          onPress={onDraw}
          compact={landscape}
          accessibilityLabel="Çizim araçları: yatay, trend, kanal, uzun ve kısa pozisyon"
        />
      ) : null}
    </>
  );

  const panelBody: ReactNode =
    shown === 'view' ? (
      <View style={{ gap: space.sm }}>
        <PanelTitle>Grafik türü</PanelTitle>
        <ChipRow>
          {types.map((t) => (
            <Chip
              key={t.key}
              label={t.label}
              icon={TYPE_ICON[t.key]}
              selected={t.key === type}
              onPress={() => onType(t.key)}
              accessibilityLabel={`Grafik türü: ${t.label}`}
            />
          ))}
        </ChipRow>
        {periods ? (
          <>
            <PanelTitle>Mum süresi</PanelTitle>
            <ChipRow>
              {periods.map((p) => (
                <Chip
                  key={p.key}
                  label={p.label}
                  selected={p.key === period}
                  onPress={() => onPeriod(p.key)}
                  accessibilityLabel={`Mum süresi: ${p.label}`}
                />
              ))}
            </ChipRow>
          </>
        ) : null}
      </View>
    ) : shown === 'scale' ? (
      <View style={{ gap: space.sm }}>
        <PanelTitle>Fiyat ölçeği</PanelTitle>
        <ChipRow>
          {scales.map((s) => (
            <Chip
              key={s.key}
              label={s.label}
              selected={s.key === scale}
              onPress={() => onScale(s.key)}
              accessibilityLabel={`Ölçek: ${s.label}`}
            />
          ))}
        </ChipRow>
      </View>
    ) : shown === 'favorites' ? (
      <View style={{ gap: space.sm }}>
        <PanelTitle>Favori göstergeler · dokun, aç kapa</PanelTitle>
        <ChipRow wrap>
          {favorites.map((f) => (
            <Chip
              key={f.key}
              label={f.label}
              dotColor={f.on ? f.color : undefined}
              selected={f.on}
              onPress={() => onFavorite(f.key)}
              accessibilityLabel={`${f.label}: ${f.on ? 'kapat' : 'aç'}`}
            />
          ))}
          <Chip
            icon={Settings2}
            label="Düzenle"
            onPress={onEditFavorites}
            accessibilityLabel="Favorileri düzenle"
          />
        </ChipRow>
        {favorites.length === 0 ? (
          <Text variant="footnote" tone="tertiary">
            Göstergeler sayfasında ☆ ile işaretlediklerin burada tek dokunuşla açılır.
          </Text>
        ) : null}
      </View>
    ) : null;

  const panelView = panelBody ? (
    <View
      style={{
        marginHorizontal: GUTTER - space.xs,
        marginBottom: space.xs,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: colors.surface,
        borderWidth: 1,
        borderColor: colors.border,
      }}>
      {panelBody}
    </View>
  ) : null;

  if (landscape) {
    return (
      <View style={{ paddingTop: space.xs }}>
        {panelView}
        <ScrollView
          horizontal
          style={{ flexGrow: 0, flexShrink: 0 }}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            gap: space.xs,
            alignItems: 'center',
            paddingHorizontal: GUTTER,
          }}>
          {rangePills}
          {open ? (
            <>
              <Divider />
              {buttons}
            </>
          ) : null}
          {fold}
        </ScrollView>
      </View>
    );
  }
  return (
    <View style={{ paddingTop: space.xs, gap: space.xs }}>
      {panelView}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: space.sm,
          gap: space.xs,
        }}>
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between' }}>
          {rangePills}
        </View>
        {fold}
      </View>
      {open ? (
        <View
          style={{
            flexDirection: 'row',
            marginHorizontal: space.sm,
            paddingVertical: space.xs,
            borderRadius: radius.md,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
          }}>
          {buttons}
        </View>
      ) : null}
    </View>
  );
}

function DockButton({
  icon: Icon,
  label,
  active = false,
  badge,
  onPress,
  compact,
  accessibilityLabel,
}: {
  icon: LucideIcon;
  label: string;
  active?: boolean;
  badge?: number;
  onPress: () => void;
  compact: boolean;
  accessibilityLabel: string;
}) {
  const { colors } = useTheme();
  const fg = active ? colors.accent : colors.text;
  const badgeView = badge ? (
    <View
      style={{
        position: compact ? 'relative' : 'absolute',
        top: compact ? 0 : -4,
        right: compact ? 0 : -10,
        minWidth: 16,
        height: 16,
        borderRadius: 8,
        paddingHorizontal: 4,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.accent,
      }}>
      <Text variant="overline" color={colors.textOnAccent} style={{ letterSpacing: 0 }}>
        {badge}
      </Text>
    </View>
  ) : null;
  return (
    <PressableScale
      onPress={onPress}
      haptic="selection"
      scaleTo={0.92}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}
      style={
        compact
          ? {
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              height: 34,
              paddingHorizontal: space.md,
              borderRadius: radius.pill,
              backgroundColor: active ? colors.accentSoft : colors.surfaceAlt,
            }
          : {
              flex: 1,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 3,
              minHeight: 52,
              marginHorizontal: 2,
              borderRadius: radius.sm,
              backgroundColor: active ? colors.accentSoft : 'transparent',
            }
      }>
      <View>
        <Icon size={compact ? 16 : 21} color={fg} strokeWidth={2.1} />
        {compact ? null : badgeView}
      </View>
      <Text
        variant="caption"
        numberOfLines={1}
        color={active ? colors.accent : colors.textSecondary}
        style={compact ? undefined : { fontSize: 11, lineHeight: 14 }}>
        {label}
      </Text>
      {compact ? badgeView : null}
    </PressableScale>
  );
}

function PanelTitle({ children }: { children: ReactNode }) {
  return (
    <Text variant="overline" tone="secondary">
      {typeof children === 'string' ? children.toLocaleUpperCase('tr-TR') : children}
    </Text>
  );
}

function ChipRow({ children, wrap }: { children: ReactNode; wrap?: boolean }) {
  if (wrap) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>{children}</View>
    );
  }
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.xs }}>
      {children}
    </ScrollView>
  );
}

function Divider() {
  const { colors } = useTheme();
  return (
    <View style={{ width: 1, height: 20, backgroundColor: colors.border, marginHorizontal: 2 }} />
  );
}
