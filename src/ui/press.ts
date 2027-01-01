/** From this scale up the pressed surface is a whole row or card, not a button. */
const WIDE_FROM = 0.98;

/**
 * What a pressed surface does. A button squishes; a full-width row dims instead, because even
 * 1,5 % of its width is a few pixels, and the row looks as if it slid aside and back.
 */
export function pressTarget(scaleTo: number): { scale: number; opacity: number } {
  return scaleTo >= WIDE_FROM ? { scale: 1, opacity: 0.6 } : { scale: scaleTo, opacity: 1 };
}
