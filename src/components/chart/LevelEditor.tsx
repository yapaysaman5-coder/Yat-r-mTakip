/**
 * Yatay çizgiler (docs/01-PROJE-DOKUMANI.md §6.17.2): a lower-pane indicator's levels (RSI's
 * 70 and 30, MATEA's 0) and how they and the pane's value grid look. The user can change each
 * level, add or remove one, and pick the line, its width and colour; "Varsayılana dön" brings
 * the indicator's own back.
 */
import { Minus, Plus, RotateCcw, X } from 'lucide-react-native';
import { useState } from 'react';
import { TextInput, View } from 'react-native';

import { INDICATORS } from '@/chart/core/indicators';
import {
  LEVEL_WIDTHS,
  levelsOf,
  type IndicatorChoice,
  type LevelColor,
  type LevelDash,
  type LevelLook,
} from '@/chart/models/full';
import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { PressableScale, SegmentedControl, Sheet, Text, Toggle } from '@/ui';
import { formatNumber, parseNumberInput } from '@/utils/format';

const DASHES: { key: LevelDash; label: string }[] = [
  { key: 'dashed', label: 'Kesik' },
  { key: 'dotted', label: 'Noktalı' },
  { key: 'solid', label: 'Düz' },
];
type WidthKey = keyof typeof LEVEL_WIDTHS;
const WIDTHS: { key: WidthKey; label: string }[] = [
  { key: 'thin', label: 'İnce' },
  { key: 'mid', label: 'Orta' },
  { key: 'thick', label: 'Kalın' },
];
const COLORS: { key: LevelColor; label: string }[] = [
  { key: 'soft', label: 'Soluk' },
  { key: 'ink', label: 'Belirgin' },
  { key: 'red', label: 'Kırmızı' },
  { key: 'green', label: 'Yeşil' },
  { key: 'blue', label: 'Mavi' },
  { key: 'yellow', label: 'Sarı' },
];

const widthKey = (w: number | undefined): WidthKey =>
  w === undefined || w <= LEVEL_WIDTHS.thin ? 'thin' : w <= LEVEL_WIDTHS.mid ? 'mid' : 'thick';

/** The step of the − and + buttons: about a tenth of the levels' size. */
function stepOf(values: readonly number[]): number {
  const top = Math.max(0, ...values.map(Math.abs));
  if (top >= 50) return 5;
  if (top >= 10) return 1;
  if (top >= 2) return 0.5;
  return 0.1;
}

const write = (v: number) => formatNumber(v, { minDecimals: 0, maxDecimals: 4 });

/** Whether an indicator draws in its own pane, where levels mean something. */
export const hasLevels = (c: IndicatorChoice) => {
  const def = INDICATORS[c.id];
  return !!def && def.place === 'pane' && !def.external;
};

export function LevelEditor({
  choice,
  onChange,
}: {
  choice: IndicatorChoice;
  onChange: (next: IndicatorChoice) => void;
}) {
  const { colors } = useTheme();
  const look = choice.look ?? {};
  const values = levelsOf(choice);
  const own = INDICATORS[choice.id]?.levels ?? [];
  const step = stepOf(values.length ? values : own.length ? own : [10]);
  const set = (patch: Partial<LevelLook>) => {
    const next: LevelLook = { ...look, ...patch };
    for (const k of Object.keys(next) as (keyof LevelLook)[])
      if (next[k] === undefined) delete next[k];
    const { look: _, ...rest } = choice;
    onChange(Object.keys(next).length ? { ...rest, look: next } : rest);
  };
  const setValues = (list: number[]) => {
    const clean = [...new Set(list.map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => b - a);
    const same = clean.length === own.length && clean.every((v, i) => v === own[i]);
    set({ values: same ? undefined : clean });
  };
  const swatch: Record<LevelColor, string> = {
    soft: colors.textTertiary,
    ink: colors.textSecondary,
    red: colors.down,
    green: colors.up,
    blue: colors.market.us,
    yellow: colors.market.crypto,
    orange: colors.warning,
    purple: colors.market.fund,
    aqua: colors.market.cash,
    olive: colors.textSecondary,
    maroon: colors.down,
  };
  const changed = Object.keys(look).length > 0;

  return (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        {values.length === 0 ? (
          <Text variant="footnote" tone="tertiary">
            Bu panelde yatay çizgi yok. Aşağıdan ekleyebilirsin.
          </Text>
        ) : null}
        {values.map((v, i) => (
          <LevelRow
            key={`${i}:${v}`}
            value={v}
            step={step}
            onChange={(x) => setValues(values.map((y, j) => (j === i ? x : y)))}
            onRemove={() => setValues(values.filter((_, j) => j !== i))}
          />
        ))}
        <PressableScale
          onPress={() => {
            const top = values.length ? Math.max(...values) : 0;
            setValues([...values, values.length ? top + step * 10 : 0]);
          }}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel="Yatay çizgi ekle"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            height: 40,
            borderRadius: radius.pill,
            backgroundColor: colors.surfaceAlt,
          }}>
          <Plus size={17} color={colors.accent} strokeWidth={2.4} />
          <Text variant="subhead" color={colors.accent}>
            Çizgi ekle
          </Text>
        </PressableScale>
      </View>

      <View style={{ gap: space.xs }}>
        <Text variant="caption" tone="secondary">
          Çizgi
        </Text>
        <SegmentedControl
          size="sm"
          options={DASHES}
          value={look.dash ?? 'dashed'}
          onChange={(k) => set({ dash: k === 'dashed' ? undefined : k })}
        />
        <SegmentedControl
          size="sm"
          options={WIDTHS}
          value={widthKey(look.width)}
          onChange={(k) => set({ width: k === 'thin' ? undefined : LEVEL_WIDTHS[k] })}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, paddingTop: 2 }}>
          {COLORS.map((c) => {
            const on = (look.color ?? 'soft') === c.key;
            return (
              <PressableScale
                key={c.key}
                onPress={() => set({ color: c.key === 'soft' ? undefined : c.key })}
                haptic="selection"
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Renk: ${c.label}`}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  height: 34,
                  paddingHorizontal: space.sm,
                  borderRadius: radius.pill,
                  borderWidth: 1.5,
                  borderColor: on ? colors.accent : 'transparent',
                  backgroundColor: colors.surfaceAlt,
                }}>
                <View
                  style={{ width: 14, height: 3, borderRadius: 2, backgroundColor: swatch[c.key] }}
                />
                <Text variant="caption" tone={on ? undefined : 'secondary'}>
                  {c.label}
                </Text>
              </PressableScale>
            );
          })}
        </View>
      </View>

      <SwitchRow
        title="Değerleri eksende yaz"
        hint="Her çizginin değeri sağdaki eksende kutu içinde"
        value={!!look.labels}
        onChange={(on) => set({ labels: on || undefined })}
      />
      <SwitchRow
        title="Izgara çizgileri"
        hint="Eksendeki yuvarlak sayıların (20, 0, -20 gibi) soluk çizgileri; sayılar kalır"
        value={look.grid !== false}
        onChange={(on) => set({ grid: on ? undefined : false })}
      />

      {changed ? (
        <PressableScale
          onPress={() => {
            const { look: _, ...rest } = choice;
            onChange(rest);
          }}
          haptic="selection"
          accessibilityRole="button"
          accessibilityLabel="Çizgileri varsayılana döndür"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: 6,
            height: 40,
            paddingHorizontal: space.md,
            borderRadius: radius.pill,
            backgroundColor: colors.surfaceAlt,
          }}>
          <RotateCcw size={16} color={colors.text} />
          <Text variant="subhead">Çizgileri varsayılana döndür</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

function SwitchRow({
  title,
  hint,
  value,
  onChange,
}: {
  title: string;
  hint: string;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
      <View style={{ flex: 1 }}>
        <Text variant="callout">{title}</Text>
        <Text variant="caption" tone="tertiary">
          {hint}
        </Text>
      </View>
      <Toggle value={value} onValueChange={onChange} accessibilityLabel={title} />
    </View>
  );
}

/** One level: − value + and a remove button; the value can be typed too. */
function LevelRow({
  value,
  step,
  onChange,
  onRemove,
}: {
  value: number;
  step: number;
  onChange: (v: number) => void;
  onRemove: () => void;
}) {
  const { colors } = useTheme();
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const v = parseNumberInput(text);
    setText(null);
    if (Number.isFinite(v) && v !== value) onChange(v);
  };
  const round = (v: number) => Math.round(v / step) * step;
  const button = (Icon: typeof Plus, label: string, run: () => void, tint = colors.text) => (
    <PressableScale
      onPress={run}
      haptic="selection"
      scaleTo={0.9}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors.surfaceAlt,
      }}>
      <Icon size={18} color={tint} strokeWidth={2.4} />
    </PressableScale>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44 }}>
      {button(Minus, `${write(value)} çizgisini azalt`, () => onChange(round(value - step)))}
      <TextInput
        value={text ?? write(value)}
        onChangeText={setText}
        onEndEditing={commit}
        onBlur={commit}
        onSubmitEditing={commit}
        keyboardType="numbers-and-punctuation"
        selectTextOnFocus
        accessibilityLabel="Çizginin değeri"
        style={{
          flex: 1,
          minWidth: 0,
          width: 0,
          height: 40,
          borderRadius: radius.sm,
          paddingHorizontal: space.md,
          backgroundColor: colors.surfaceAlt,
          color: colors.text,
          fontSize: 16,
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
        }}
      />
      {button(Plus, `${write(value)} çizgisini artır`, () => onChange(round(value + step)))}
      {button(X, `${write(value)} çizgisini kaldır`, onRemove, colors.down)}
    </View>
  );
}

/** The levels on their own (from the legend's "Çizgiler"). */
export function LevelSheet({
  choice,
  onClose,
  onChange,
}: {
  choice: IndicatorChoice | null;
  onClose: () => void;
  onChange: (next: IndicatorChoice) => void;
}) {
  const def = choice ? INDICATORS[choice.id] : null;
  return (
    <Sheet
      visible={!!choice && !!def}
      onClose={onClose}
      title="Yatay çizgiler"
      subtitle={def?.name}
      scroll>
      {choice ? <LevelEditor choice={choice} onChange={onChange} /> : null}
    </Sheet>
  );
}
