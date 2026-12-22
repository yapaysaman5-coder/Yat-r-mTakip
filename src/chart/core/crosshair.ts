/**
 * How the full-screen chart's crosshair looks (Tam ekran grafik › Grafik ayarları): the lines'
 * pattern, thickness and colour, and the dot where they cross. Stored as names, turned into
 * pixels here.
 */

export type CrossLine = 'dash' | 'long' | 'dot' | 'solid';
export type CrossWidth = 'thin' | 'normal' | 'thick';
export type CrossDot = 'none' | 'small' | 'medium' | 'large';

export interface CrosshairPrefs {
  line: CrossLine;
  width: CrossWidth;
  dot: CrossDot;
  /** -1: the theme's own (a quiet grey); otherwise one of the drawing colours. */
  color: number;
}

export const DEFAULT_CROSSHAIR: CrosshairPrefs = {
  line: 'dash',
  width: 'normal',
  dot: 'small',
  color: -1,
};

/** What the engine draws with. */
export interface CrossPaint {
  color: string;
  width: number;
  /** On/off lengths (null: a solid line). */
  dash: number[] | null;
  /** The dot's radius (0: none); a ring in the background colour goes round it. */
  dot: number;
}

const WIDTH: Record<CrossWidth, number> = { thin: 0.75, normal: 1, thick: 1.6 };
const DOT: Record<CrossDot, number> = { none: 0, small: 2.5, medium: 4, large: 5.5 };

export function crossPaint(
  p: CrosshairPrefs,
  colors: { auto: string; palette: readonly string[] },
): CrossPaint {
  const width = WIDTH[p.width] ?? 1;
  // Patterns grow with the line, so a thick dotted line still reads as dots.
  const k = Math.max(1, width);
  const dash =
    p.line === 'solid'
      ? null
      : p.line === 'long'
        ? [8 * k, 5 * k]
        : p.line === 'dot'
          ? [0.01, 3.5 * k]
          : [3 * k, 4 * k];
  return {
    color: p.color >= 0 && p.color < colors.palette.length ? colors.palette[p.color] : colors.auto,
    width,
    dash,
    dot: DOT[p.dot] ?? DOT.small,
  };
}

export const CROSS_LINES: { key: CrossLine; label: string }[] = [
  { key: 'dash', label: 'Kısa kesik' },
  { key: 'long', label: 'Uzun kesik' },
  { key: 'dot', label: 'Noktalı' },
  { key: 'solid', label: 'Düz' },
];
export const CROSS_WIDTHS: { key: CrossWidth; label: string }[] = [
  { key: 'thin', label: 'İnce' },
  { key: 'normal', label: 'Orta' },
  { key: 'thick', label: 'Kalın' },
];
export const CROSS_DOTS: { key: CrossDot; label: string }[] = [
  { key: 'none', label: 'Yok' },
  { key: 'small', label: 'Küçük' },
  { key: 'medium', label: 'Orta' },
  { key: 'large', label: 'Büyük' },
];
