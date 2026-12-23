import type { Market } from '@/domain';
import type { CurrencyCode } from '@/utils/format';

/**
 * How the app groups and words an asset, in one place (allocation, colours, filters, units,
 * the trade form). Döviz (USD, EUR) is held like any asset: the quantity is the amount of
 * currency and its price is the rate in lira (docs/01-PROJE-DOKUMANI.md §6.15).
 */
export type HoldingMarket = 'bist' | 'us' | 'crypto' | 'fund' | 'fx' | 'gold' | 'fixed';

export const HOLDING_MARKET_NAME: Record<HoldingMarket, string> = {
  bist: 'BIST',
  us: 'ABD',
  crypto: 'Kripto',
  fund: 'Fon',
  fx: 'Döviz',
  gold: 'Altın',
  fixed: 'Sabit getiri',
};

const KEY: Partial<Record<string, HoldingMarket>> = {
  BIST: 'bist',
  US: 'us',
  CRYPTO: 'crypto',
  FUND: 'fund',
  FX: 'fx',
  COMMODITY: 'gold',
  CUSTOM: 'fixed',
};

/**
 * Gold, silver and the gold coins are Altın; deposits, bills and bonds (CUSTOM) Sabit getiri;
 * indices (never held) fall under US.
 */
export const holdingMarketOf = (m: Market | string): HoldingMarket => KEY[m] ?? 'us';

/** Priced by the gram (the coins are counted in pieces). */
const GRAM_PRICED = new Set(['GAU', 'XAG']);

/** Currencies that can be held (their rate instruments are `FX:<CODE>TRY`). */
const HELD_CURRENCIES = ['USD', 'EUR'] as const;
type HeldCurrency = (typeof HELD_CURRENCIES)[number];

/** The currency a döviz asset holds ("USD/TRY" → USD); null for anything else. */
export function fxBaseOf(asset: { market: Market | string; symbol: string }): HeldCurrency | null {
  if (asset.market !== 'FX') return null;
  const code = asset.symbol.slice(0, 3).toUpperCase();
  return (HELD_CURRENCIES as readonly string[]).includes(code) ? (code as HeldCurrency) : null;
}

/**
 * The currency an asset's value moves with: the held currency for döviz, else the currency
 * it is priced in (a US share moves with the dollar, a BIST share with the lira).
 */
export function exposureOf(asset: {
  market: Market | string;
  symbol: string;
  currency: string;
}): CurrencyCode {
  return fxBaseOf(asset) ?? (asset.currency as CurrencyCode);
}

/** What one unit of the asset is called next to a quantity: "adet", "pay", "BTC", "USD". */
export function unitWord(asset: { market: Market | string; symbol: string }): string {
  if (asset.market === 'CRYPTO') return asset.symbol;
  if (asset.market === 'FUND') return 'pay';
  if (asset.market === 'COMMODITY') return GRAM_PRICED.has(asset.symbol) ? 'gram' : 'adet';
  // A deposit counts lira; a bill or bond counts nominal.
  if (asset.market === 'CUSTOM') return asset.symbol === 'MEVDUAT' ? 'TL' : 'nominal';
  return fxBaseOf(asset) ?? 'adet';
}

/**
 * Decimals of a quantity: BIST shares trade in whole units, US fractions to 4, fund units to
 * 6 (TEFAS), currency to the cent, crypto to 8.
 */
export function unitDecimals(m: Market | string): number {
  switch (m) {
    case 'BIST':
      return 0;
    case 'US':
      return 4;
    case 'FUND':
      return 6;
    case 'FX':
    case 'CUSTOM':
      return 2;
    default:
      return 8;
  }
}
