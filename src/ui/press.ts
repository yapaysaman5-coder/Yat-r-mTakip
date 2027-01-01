import type { ViewStyle } from 'react-native';

/** Corners of a row's highlight and of the swipe buttons: concentric with the card's 22. */
export const ROW_RADIUS = 14;
/** How far a row's highlight and swipe buttons stay inside its top and bottom. */
export const ROW_INSET = 4;
/** How far a row without side padding of its own reaches past its content. */
export const ROW_BLEED = 8;
/** How far the highlight of a row without padding grows past its text. */
const TIGHT_BLEED = 6;

export interface HighlightBox {
  top: number;
  right: number;
  bottom: number;
  left: number;
  borderRadius: number;
}

/**
 * Where the press highlight of a row or card is drawn, from the surface's own style. A card
 * or tile (it has corners) is filled exactly. A bare row gets breathing room around its
 * content without leaving the card it sits in.
 */
export function highlightBox(style: ViewStyle): HighlightBox {
  if (typeof style.borderRadius === 'number') {
    return { top: 0, right: 0, bottom: 0, left: 0, borderRadius: style.borderRadius };
  }
  const pad = (...values: unknown[]) =>
    values.find((v) => typeof v === 'number') as number | undefined;
  const side = (own: unknown) =>
    (pad(own, style.paddingHorizontal, style.padding) ?? 0) >= ROW_BLEED ? ROW_INSET : -ROW_BLEED;
  const edge = (own: unknown) =>
    (pad(own, style.paddingVertical, style.padding) ?? 0) >= ROW_BLEED ? ROW_INSET : -TIGHT_BLEED;
  return {
    top: edge(style.paddingTop),
    right: side(style.paddingRight),
    bottom: edge(style.paddingBottom),
    left: side(style.paddingLeft),
    borderRadius: ROW_RADIUS,
  };
}
