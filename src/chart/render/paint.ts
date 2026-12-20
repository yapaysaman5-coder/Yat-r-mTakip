/**
 * Paint helpers shared by the chart's drawing steps (worklets: they run on the UI thread).
 */
import {
  PaintStyle,
  Skia,
  StrokeCap,
  StrokeJoin,
  type SkCanvas,
  type SkFont,
  type SkPaint,
} from '@shopify/react-native-skia';

import type { ChartTheme } from './theme';

// ── Paint helpers ─────────────────────────────────────────────────────────────

export function fill(color: string): SkPaint {
  'worklet';
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(color));
  return p;
}

export function stroke(color: string, width: number, dash?: number[]): SkPaint {
  'worklet';
  const p = fill(color);
  p.setStyle(PaintStyle.Stroke);
  p.setStrokeWidth(width);
  p.setStrokeCap(StrokeCap.Round);
  p.setStrokeJoin(StrokeJoin.Round);
  if (dash && dash.length >= 2) p.setPathEffect(Skia.PathEffect.MakeDash(dash, 0));
  return p;
}

/** A colour with its opacity multiplied (gradients that fade out). */
export function faded(color: string, k: number) {
  'worklet';
  const c = Skia.Color(color);
  return Float32Array.of(c[0], c[1], c[2], c[3] * k);
}

/** Dark or light text for a badge of this colour. */
export function textOn(color: string, theme: ChartTheme): string {
  'worklet';
  const c = Skia.Color(color);
  const lum = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return lum > 0.6 ? theme.onLight : theme.onDark;
}

export function textWidth(font: SkFont, text: string): number {
  'worklet';
  return font.measureText(text).width;
}

/** A rounded label box with text, anchored at (x, cy) to the left, centre or right. */
export function pill(
  canvas: SkCanvas,
  text: string,
  x: number,
  cy: number,
  bg: string,
  fg: string,
  font: SkFont,
  align: 'left' | 'center' | 'right',
  minX: number,
  maxX: number,
) {
  'worklet';
  const w = textWidth(font, text) + 10;
  const h = font.getSize() + 7;
  let left = align === 'left' ? x : align === 'center' ? x - w / 2 : x - w;
  left = Math.max(minX, Math.min(maxX - w - 3, left));
  const rect = Skia.XYWHRect(left, cy - h / 2, w, h);
  canvas.drawRRect(Skia.RRectXY(rect, 4, 4), fill(bg));
  canvas.drawText(text, left + 5, cy + font.getSize() * 0.36, fill(fg), font);
}
