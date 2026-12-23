import type { Market } from '@/domain';

import { FIXED_INSTRUMENTS } from '../market/instruments';
import { searchInstruments } from '../market/search';
import type { StoredAsset } from '../types';
import { holdingMarketOf, type HoldingMarket } from '../view/assetKind';
import { fold } from './rows';

/** The asset a row's "Varlık" and "Piyasa" cells mean. */
export type Resolved =
  { ok: true; asset: StoredAsset; unverified?: boolean } | { ok: false; message: string };

const SYMBOL = /^[A-Z0-9.-]{1,12}$/;

const FX_NAMES: Record<string, string> = {
  usd: 'FX:USDTRY',
  dolar: 'FX:USDTRY',
  'usd try': 'FX:USDTRY',
  usdtry: 'FX:USDTRY',
  eur: 'FX:EURTRY',
  euro: 'FX:EURTRY',
  'eur try': 'FX:EURTRY',
  eurtry: 'FX:EURTRY',
};

const GOLD_NAMES: Record<string, string> = {
  altin: 'COMMODITY:GAU',
  'gram altin': 'COMMODITY:GAU',
  gumus: 'COMMODITY:XAG',
  'gram gumus': 'COMMODITY:XAG',
};

const PRICED: Partial<Record<HoldingMarket, Market>> = {
  bist: 'BIST',
  us: 'US',
  crypto: 'CRYPTO',
  fund: 'FUND',
};

/** Gold coins, silver and currencies, by their symbol or name. */
function fixedAsset(name: string, market: 'fx' | 'gold'): StoredAsset | null {
  const key = fold(name);
  const id = market === 'fx' ? FX_NAMES[key] : GOLD_NAMES[key];
  const inst = FIXED_INSTRUMENTS.find(
    (i) =>
      (i.market === 'FX' || i.market === 'COMMODITY') &&
      holdingMarketOf(i.market) === market &&
      (i.id === id || fold(i.symbol) === key || fold(i.name) === key),
  );
  return inst
    ? {
        id: inst.id,
        market: inst.market,
        symbol: inst.symbol,
        name: inst.name,
        currency: inst.currency,
      }
    : null;
}

/**
 * Looks among the assets already recorded, then the catalogs. Without a market the symbol has
 * to point to one asset only; with one, a ticker outside the catalog is taken as typed.
 */
export function resolveAsset(
  raw: string,
  market: HoldingMarket | undefined,
  recorded: readonly StoredAsset[],
): Resolved {
  let symbol = raw.trim().toUpperCase().replace(/İ/g, 'I');
  let wanted = market;
  if (symbol.endsWith('.IS')) {
    symbol = symbol.slice(0, -3);
    wanted ??= 'bist';
  }
  const same = (a: StoredAsset) =>
    fold(a.symbol) === fold(symbol) && (!wanted || holdingMarketOf(a.market) === wanted);
  const found = new Map<string, StoredAsset>();
  for (const a of recorded) if (!a.id.startsWith('demo:') && same(a)) found.set(a.id, a);
  if (found.size === 1) return { ok: true, asset: [...found.values()][0] };

  for (const m of ['fx', 'gold'] as const) {
    if (wanted && wanted !== m) continue;
    const a = fixedAsset(raw, m);
    if (a) found.set(a.id, a);
  }
  const priced = wanted ? PRICED[wanted] : undefined;
  if (!wanted || priced) {
    for (const r of searchInstruments(symbol, { market: priced, limit: 200 })) {
      if (r.unverified || r.symbol !== symbol) continue;
      if (r.market !== 'BIST' && r.market !== 'US' && r.market !== 'CRYPTO') continue;
      found.set(r.id, {
        id: r.id,
        market: r.market,
        symbol: r.symbol,
        name: r.name,
        currency: r.currency,
      });
    }
  }
  if (found.size === 1) return { ok: true, asset: [...found.values()][0] };
  if (found.size > 1) {
    return { ok: false, message: `${symbol} birden çok piyasada var; Piyasa sütununu yaz` };
  }
  if (priced && SYMBOL.test(symbol)) {
    return {
      ok: true,
      unverified: true,
      asset: {
        id: `${priced}:${symbol}`,
        market: priced,
        symbol,
        name: symbol,
        currency: priced === 'US' || priced === 'CRYPTO' ? 'USD' : 'TRY',
      },
    };
  }
  if (wanted === 'fixed') {
    return { ok: false, message: 'Sabit getiri kayıtları içe aktarılamaz; Ekle ekranından gir' };
  }
  return {
    ok: false,
    message: wanted
      ? `“${raw}” bulunamadı`
      : `“${raw}” bulunamadı; Piyasa sütununu yaz (BIST, ABD, Kripto, Fon, Döviz, Altın)`,
  };
}
