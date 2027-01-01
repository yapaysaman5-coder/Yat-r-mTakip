'use no memo'; // The widget library calls these as plain functions: no compiler memo hooks.

import { FlexWidget, TextWidget } from 'react-native-android-widget';

import type { Tone, WidgetSnapshot } from '@/data/view/widgetView';
import { resolveThemeId } from '@/theme/resolve';
import { THEMES, withColorBlindSafePalette } from '@/theme/themes';
import type { ThemeColors, ThemePreference } from '@/theme/types';

/**
 * The home screen widget (docs/01 §6.28), drawn like the app's main card: the theme's gradient,
 * white figures, a triangle for the direction. Value and today's change; when wide enough, the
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
/** Below this height (one row of the home screen) only the figures are left. */
const TALL_FROM = 100;
const ROW_HEIGHT = 19;
const GAP = 12;
/** How much wider the holdings are than the total's column. */
const HOLDINGS_SHARE = 1.2;

/** The library's colour type (theme colours are "#…" or "rgba(…)", both of which it takes). */
type Color = `#${string}`;

const FONT = {
  regular: 'Inter_400Regular',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

/** How the parts are sized for one widget. */
interface Look {
  colors: ThemeColors;
  tall: boolean;
  padding: number;
  /** Text grows with the widget, as far as both its height and its width allow. */
  scale: number;
}

function lookFor(size: WidgetSize, colors: ThemeColors): Look {
  const tall = size.height >= TALL_FROM;
  const byWidth = size.width / (size.width >= WIDE_FROM ? 320 : 150);
  return {
    colors,
    tall,
    padding: tall ? 14 : 8,
    scale: Math.max(1, Math.min(1.35, size.height / 130, byWidth)),
  };
}

/** "+₺1.250" → "▲ ₺1.250": the triangle carries the sign, as on the app's card. */
function arrowed(text: string, tone: Tone): string {
  if (tone === 'flat') return text;
  return `${tone === 'up' ? '▲' : '▼'} ${text.replace(/^[+-]/, '')}`;
}

const unsigned = (text: string) => text.replace(/^[+-]/, '');

function line(
  look: Look,
  text: string,
  fontSize: number,
  {
    font = FONT.regular,
    faint = false,
    shrink = false,
  }: { font?: string; faint?: boolean; shrink?: boolean } = {},
) {
  const color = faint ? look.colors.heroTextSecondary : look.colors.heroText;
  return (
    <TextWidget
      text={text}
      maxLines={1}
      truncate="END"
      // Widget sizes are fixed cells: a very large system font would push lines out.
      allowFontScaling={false}
      style={{
        fontSize: Math.round(fontSize * look.scale),
        color: color as Color,
        fontFamily: font,
        adjustsFontSizeToFit: shrink,
      }}
    />
  );
}

/** Rough width (dp) of one character of the pill's text. */
const PILL_CHAR = 7;

/** Today's change, in a glass pill: the amount and the percent, or the percent alone. */
function pill(look: Look, snap: WidgetSnapshot, change: string, room: number) {
  const percent = unsigned(snap.changePct);
  const needed = (change.length + percent.length) * PILL_CHAR * look.scale + 24;
  return (
    <FlexWidget
      style={{
        flexDirection: 'row',
        flexGap: 8,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: 11,
        backgroundColor: look.colors.heroGlass as Color,
      }}>
      {needed <= room
        ? [
            line(look, arrowed(change, snap.tone), 12, { font: FONT.semiBold }),
            line(look, percent, 12, { font: FONT.semiBold }),
          ]
        : line(look, arrowed(snap.changePct, snap.tone), 12, { font: FONT.semiBold })}
    </FlexWidget>
  );
}

function totals(look: Look, snap: WidgetSnapshot, room: number) {
  const figures = (
    <FlexWidget style={{ flexDirection: 'column', flexGap: 3 }}>
      {snap.total === null
        ? line(look, arrowed(snap.changePct, snap.tone), 24, { font: FONT.bold })
        : line(look, snap.total, 22, { font: FONT.bold, shrink: true })}
      {snap.total === null ? line(look, 'bugün', 12, { faint: true }) : null}
      {snap.change !== null ? pill(look, snap, snap.change, room) : null}
    </FlexWidget>
  );
  // Only real parts: space between them is shared out, and an empty one would take a share.
  const parts = [
    look.tall ? line(look, snap.portfolio, 12, { font: FONT.semiBold, faint: true }) : null,
    figures,
    look.tall && snap.priceTime ? line(look, `Fiyat ${snap.priceTime}`, 10, { faint: true }) : null,
  ].filter((part) => part !== null);
  return (
    <FlexWidget
      style={{
        flex: 1,
        height: 'match_parent',
        flexDirection: 'column',
        justifyContent: parts.length > 1 ? 'space-between' : 'center',
      }}>
      {parts}
    </FlexWidget>
  );
}

/** The holdings as three columns, so that values and percents line up. */
function holdings(look: Look, snap: WidgetSnapshot, size: WidgetSize) {
  const room = size.height - 2 * look.padding;
  const fits = Math.max(1, Math.floor(room / (ROW_HEIGHT * look.scale)));
  const rows = snap.rows.slice(0, fits);
  const withValue = size.width >= VALUES_FROM && rows.every((r) => r.value !== null);
  const column = (texts: string[], align: 'flex-start' | 'flex-end', faint = false) => (
    <FlexWidget
      style={{
        height: 'match_parent',
        flexDirection: 'column',
        alignItems: align,
        justifyContent: look.tall ? 'space-evenly' : 'center',
      }}>
      {texts.map((text) =>
        line(look, text, 12, { font: faint ? FONT.regular : FONT.semiBold, faint }),
      )}
    </FlexWidget>
  );
  return (
    <FlexWidget
      style={{
        flex: HOLDINGS_SHARE,
        height: 'match_parent',
        flexDirection: 'row',
        justifyContent: 'space-between',
      }}>
      {column(
        rows.map((r) => r.symbol),
        'flex-start',
      )}
      {withValue
        ? column(
            rows.map((r) => r.value ?? ''),
            'flex-end',
            true,
          )
        : null}
      {column(
        rows.map((r) => arrowed(r.change, r.tone)),
        'flex-end',
      )}
    </FlexWidget>
  );
}

export function portfolioWidget(
  snap: WidgetSnapshot | null,
  size: WidgetSize,
  colors: ThemeColors,
) {
  const look = lookFor(size, colors);
  const message = !snap ? 'Uygulamayı aç' : snap.empty ? 'Henüz işlem yok' : null;
  const gradient = colors.heroGradient;
  const listed = !!snap && !snap.empty && size.width >= WIDE_FROM && snap.rows.length > 0;
  // The width (dp) left for the total's column.
  const inner = size.width - 2 * look.padding;
  const room = listed ? (inner - GAP) / (1 + HOLDINGS_SHARE) : inner;
  return (
    <FlexWidget
      clickAction="OPEN_APP"
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'row',
        alignItems: 'center',
        flexGap: GAP,
        padding: look.padding,
        borderRadius: 22,
        backgroundGradient: {
          from: gradient[0] as Color,
          to: gradient[gradient.length - 1] as Color,
          orientation: 'TL_BR',
        },
      }}>
      {message ? line(look, message, 13, { font: FONT.semiBold }) : null}
      {!message && snap ? totals(look, snap, room) : null}
      {listed ? holdings(look, snap, size) : null}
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
