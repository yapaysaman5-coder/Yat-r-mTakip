'use no memo'; // The widget library calls these as plain functions: no compiler memo hooks.

import { FlexWidget, TextWidget } from 'react-native-android-widget';

import type { Tone, WidgetSnapshot } from '@/data/view/widgetView';
import { resolveThemeId } from '@/theme/resolve';
import { THEMES, withColorBlindSafePalette } from '@/theme/themes';
import type { ThemeColors, ThemePreference } from '@/theme/types';

/**
 * The home screen widget (docs/01 §6.28): value and today's change; when wide enough, the
 * biggest holdings beside them. A tap opens the app.
 */
export interface WidgetSize {
  /** dp */
  width: number;
  height: number;
}

/** From this width on the holdings are listed beside the total. */
const WIDE_FROM = 250;
/** From this width on each holding also shows its value. */
const VALUES_FROM = 330;
const ROW_HEIGHT = 19;
const PADDING = 14;

const FONT = {
  regular: 'Inter_400Regular',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

type Color = `#${string}`;

const toneColor = (tone: Tone, colors: ThemeColors) =>
  (tone === 'up' ? colors.up : tone === 'down' ? colors.down : colors.textSecondary) as Color;

function line(
  text: string,
  fontSize: number,
  color: string,
  fontFamily: string = FONT.regular,
  shrink = false,
) {
  return (
    <TextWidget
      text={text}
      maxLines={1}
      truncate="END"
      // Widget sizes are fixed cells: a very large system font would push lines out.
      allowFontScaling={false}
      style={{ fontSize, color: color as Color, fontFamily, adjustsFontSizeToFit: shrink }}
    />
  );
}

function totals(snap: WidgetSnapshot, size: WidgetSize, colors: ThemeColors) {
  const tone = toneColor(snap.tone, colors);
  const tall = size.height >= 100;
  return (
    <FlexWidget
      style={{
        flex: 1,
        height: 'match_parent',
        flexDirection: 'column',
        justifyContent: 'center',
      }}>
      {tall ? line(snap.portfolio, 12, colors.textSecondary, FONT.semiBold) : null}
      {snap.total === null
        ? line(snap.changePct, 24, tone, FONT.bold)
        : line(snap.total, 22, colors.text, FONT.bold, true)}
      {snap.total === null ? line('bugün', 12, colors.textSecondary) : null}
      {snap.change !== null ? (
        <FlexWidget style={{ flexDirection: 'row', flexGap: 6 }}>
          {line(snap.change, 12, tone, FONT.semiBold)}
          {line(snap.changePct, 12, tone, FONT.semiBold)}
        </FlexWidget>
      ) : null}
      {tall && snap.priceTime ? line(`Fiyat ${snap.priceTime}`, 10, colors.textTertiary) : null}
    </FlexWidget>
  );
}

function holdings(snap: WidgetSnapshot, size: WidgetSize, colors: ThemeColors) {
  const fits = Math.max(1, Math.floor((size.height - 2 * PADDING) / ROW_HEIGHT));
  const withValue = size.width >= VALUES_FROM;
  return (
    <FlexWidget
      style={{
        flex: 1.2,
        height: 'match_parent',
        flexDirection: 'column',
        justifyContent: 'center',
        flexGap: 3,
      }}>
      {snap.rows.slice(0, fits).map((row) => (
        <FlexWidget
          key={row.symbol}
          style={{
            width: 'match_parent',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}>
          {line(row.symbol, 12, colors.text, FONT.semiBold)}
          {withValue && row.value !== null ? line(row.value, 11, colors.textSecondary) : null}
          {line(row.change, 12, toneColor(row.tone, colors), FONT.semiBold)}
        </FlexWidget>
      ))}
    </FlexWidget>
  );
}

export function portfolioWidget(
  snap: WidgetSnapshot | null,
  size: WidgetSize,
  colors: ThemeColors,
) {
  const message = !snap ? 'Uygulamayı aç' : snap.empty ? 'Henüz işlem yok' : null;
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'row',
        alignItems: 'center',
        flexGap: 12,
        padding: PADDING,
        borderRadius: 22,
        backgroundColor: colors.surface as Color,
      }}>
      {message ? line(message, 13, colors.textSecondary, FONT.semiBold) : null}
      {!message && snap ? totals(snap, size, colors) : null}
      {!message && snap && size.width >= WIDE_FROM && snap.rows.length
        ? holdings(snap, size, colors)
        : null}
    </FlexWidget>
  );
}

/** Day and night drawings; a theme chosen in the app is used for both. */
export function widgetRepresentation(
  snap: WidgetSnapshot | null,
  size: WidgetSize,
  preference: ThemePreference,
  colorBlindSafe: boolean,
) {
  const draw = (scheme: 'light' | 'dark') => {
    const base = THEMES[resolveThemeId(preference, scheme)];
    const theme = colorBlindSafe ? withColorBlindSafePalette(base) : base;
    return portfolioWidget(snap, size, theme.colors);
  };
  return { light: draw('light'), dark: draw('dark') };
}
