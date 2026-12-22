import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, space } from '@/theme/tokens';
import { Button, IconButton, PressableScale, Sheet, Text, TextField } from '@/ui';
import { formatDate } from '@/utils/format';

import { parseDay } from './DateChoice';

const MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];
const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];

const pad = (n: number) => String(n).padStart(2, '0');
const dayOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

/** The days of a month laid out Monday first: null for the blanks before the 1st. */
export function monthGrid(year: number, month: number): (number | null)[] {
  const first = new Date(Date.UTC(year, month, 1)).getUTCDay(); // 0 = Sunday
  const blanks = (first + 6) % 7;
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return [...Array<null>(blanks).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
}

/**
 * Tarih seç: a month calendar (Monday first) between `min` and `max` (YYYY-MM-DD), and a
 * GG.AA.YYYY field for a day far away.
 */
export function DayPickerSheet({
  visible,
  title = 'Tarih seç',
  subtitle,
  value,
  min,
  max,
  onClose,
  onPick,
}: {
  visible: boolean;
  title?: string;
  subtitle?: string;
  value: string | null;
  min: string;
  max: string;
  onClose: () => void;
  onPick: (day: string) => void;
}) {
  const { colors } = useTheme();
  const start = value ?? max;
  const [shown, setShown] = useState({
    y: Number(start.slice(0, 4)),
    m: Number(start.slice(5, 7)) - 1,
  });
  const [text, setText] = useState('');
  const [openedFor, setOpenedFor] = useState<string | null>(null);
  const key = visible ? (value ?? '') : null;
  if (key !== openedFor) {
    setOpenedFor(key);
    if (visible) {
      setShown({ y: Number(start.slice(0, 4)), m: Number(start.slice(5, 7)) - 1 });
      setText('');
    }
  }

  const step = (by: number) => {
    const m = shown.m + by;
    setShown({ y: shown.y + Math.floor(m / 12), m: ((m % 12) + 12) % 12 });
  };
  const monthStart = dayOf(shown.y, shown.m, 1);
  const monthEnd = dayOf(
    shown.y,
    shown.m,
    new Date(Date.UTC(shown.y, shown.m + 1, 0)).getUTCDate(),
  );
  const canBack = monthStart > min;
  const canForward = monthEnd < max;
  const typed = parseDay(text);
  const typedOk = typed !== null && typed >= min && typed <= max;
  const pick = (day: string) => {
    onPick(day);
    onClose();
  };
  const cells = monthGrid(shown.y, shown.m);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={
        subtitle ?? `${formatDate(`${min}T12:00:00Z`)} – ${formatDate(`${max}T12:00:00Z`)}`
      }>
      <View style={{ gap: space.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
          <IconButton
            icon={ChevronLeft}
            accessibilityLabel="Önceki ay"
            onPress={() => (!canBack ? undefined : step(-1))}
            style={{ opacity: !canBack ? 0.35 : 1 }}
          />
          <Text variant="title3" style={{ flex: 1, textAlign: 'center' }}>
            {MONTHS[shown.m]} {shown.y}
          </Text>
          <IconButton
            icon={ChevronRight}
            accessibilityLabel="Sonraki ay"
            onPress={() => (!canForward ? undefined : step(1))}
            style={{ opacity: !canForward ? 0.35 : 1 }}
          />
        </View>
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((w) => (
            <Text
              key={w}
              variant="caption"
              tone="tertiary"
              style={{ flex: 1, textAlign: 'center' }}>
              {w}
            </Text>
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 4 }}>
          {cells.map((d, i) => {
            if (d === null)
              return <View key={`b${i}`} style={{ width: `${100 / 7}%`, height: 40 }} />;
            const day = dayOf(shown.y, shown.m, d);
            const on = day >= min && day <= max;
            const selected = day === value;
            return (
              <View key={day} style={{ width: `${100 / 7}%`, alignItems: 'center' }}>
                <PressableScale
                  onPress={() => (on ? pick(day) : undefined)}
                  disabled={!on}
                  haptic="selection"
                  accessibilityRole="button"
                  accessibilityState={{ selected, disabled: !on }}
                  accessibilityLabel={formatDate(`${day}T12:00:00Z`)}
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: radius.pill,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: selected ? colors.accent : 'transparent',
                    borderWidth: day === max && !selected ? 1 : 0,
                    borderColor: colors.border,
                  }}>
                  <Text
                    variant="callout"
                    style={{
                      color: selected
                        ? colors.textOnAccent
                        : on
                          ? colors.text
                          : colors.textTertiary,
                      opacity: on ? 1 : 0.4,
                    }}>
                    {d}
                  </Text>
                </PressableScale>
              </View>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <TextField
              label="Ya da yaz"
              value={text}
              onChangeText={setText}
              placeholder="GG.AA.YYYY"
              keyboardType="numbers-and-punctuation"
              error={text.trim() && !typedOk ? 'Aralıkta geçerli bir tarih değil' : null}
            />
          </View>
          <Button label="Seç" disabled={!typedOk} onPress={() => typed && pick(typed)} />
        </View>
      </View>
    </Sheet>
  );
}
