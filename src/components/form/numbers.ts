/** A number for an input field, Turkish style: 312,4 → "312,40"; no thousands separators. */
export function toInput(n: number, decimals: number): string {
  if (!Number.isFinite(n)) return '';
  return n.toFixed(decimals).replace('.', ',');
}

/** Decimal places that suit a price: 2 above 1, more for small prices (crypto). */
export function priceDecimals(n: number): number {
  return n >= 1 ? 2 : n >= 0.01 ? 4 : 8;
}

/**
 * A day's price as filled into a form: exchange rates to 4 decimals, TEFAS prices to 6,
 * deposits and bills to 8 (their value is units times this price, so rounding it would
 * change the bank's amount), everything else by size.
 */
export function priceText(asset: { id: string; market: string }, price: number): string {
  if (asset.market === 'CUSTOM') {
    return toInput(price, 8).replace(/0{1,6}$/, '');
  }
  const decimals = asset.market === 'FX' ? 4 : asset.market === 'FUND' ? 6 : priceDecimals(price);
  return toInput(price, decimals);
}
