import { createContext, useContext, type ReactNode } from 'react';

import type { CurrencyCode } from '@/utils/format';

/**
 * The currency of the portfolio's own amounts inside a part of the screen. The home screen
 * shows them in lira or in dollars (docs/02-HESAPLAMA-MOTORU.md §20); a `Money` or money
 * `ChangeBadge` without a currency of its own takes this one. Prices and records pass theirs.
 */
const AmountCurrencyContext = createContext<CurrencyCode>('TRY');

export function AmountCurrency({
  currency,
  children,
}: {
  currency: CurrencyCode;
  children: ReactNode;
}) {
  return <AmountCurrencyContext value={currency}>{children}</AmountCurrencyContext>;
}

export function useAmountCurrency(): CurrencyCode {
  return useContext(AmountCurrencyContext);
}
