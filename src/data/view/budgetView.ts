import type { Summary } from './portfolioView';

export type BudgetRowKey = 'unrealized' | 'realized' | 'dividends' | 'accountFees' | 'cashFxEffect';

/**
 * The parts of the net P/L (docs/02-HESAPLAMA-MOTORU.md §6), as shown when the budget card is
 * opened: account costs count against it, and a part that is nothing is not listed.
 */
export function budgetRows(
  summary: Pick<Summary, 'unrealized' | 'realized' | 'dividends' | 'accountFees' | 'cashFxEffect'>,
): { key: BudgetRowKey; value: number }[] {
  const parts: { key: BudgetRowKey; value: number }[] = [
    { key: 'unrealized', value: summary.unrealized },
    { key: 'realized', value: summary.realized },
    { key: 'dividends', value: summary.dividends },
    { key: 'accountFees', value: -summary.accountFees },
    // In dollars only: what lira cash lost or gained against the dollar.
    { key: 'cashFxEffect', value: summary.cashFxEffect ?? 0 },
  ];
  return parts.filter((p) => Math.abs(p.value) >= 0.005);
}
