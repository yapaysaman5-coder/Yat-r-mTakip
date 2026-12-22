import type { ThemeColors } from '@/theme/types';

import type { CrossPaint } from '../core/crosshair';

/** Colours the engine draws its own parts with (series bring their own colours). */
export interface ChartTheme {
  /** Axis labels. */
  text: string;
  grid: string;
  crosshair: string;
  /** How the crosshair is drawn (the full-screen chart's settings; cards use the default). */
  cross?: CrossPaint;
  /** Crosshair labels on the axes. */
  pill: string;
  pillText: string;
  /** Two-finger / ruler measurement. */
  measureFill: string;
  measureLine: string;
  /** Behind dots and badges (the card's surface). */
  surface: string;
  /** Text drawn on top of a coloured badge (light and dark versions). */
  onLight: string;
  onDark: string;
  /** Colours the user picks for their drawings (`Drawing.color` is an index here). */
  drawings: string[];
  /** A position's profit and loss zones. */
  profit: string;
  loss: string;
}

export function chartTheme(c: ThemeColors, dark: boolean): ChartTheme {
  return {
    text: c.textTertiary,
    grid: dark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(20, 32, 58, 0.07)',
    crosshair: c.textSecondary,
    pill: dark ? '#E9EEF8' : '#1C2740',
    pillText: dark ? '#0B1830' : '#FFFFFF',
    measureFill: c.accentSoft,
    measureLine: c.accent,
    surface: c.surface,
    onLight: '#0B1830',
    onDark: '#FFFFFF',
    drawings: [c.accent, c.market.crypto, c.market.fund, c.market.cash, c.text],
    profit: c.up,
    loss: c.down,
  };
}
