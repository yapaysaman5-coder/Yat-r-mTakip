import { describe, expect, it } from '@jest/globals';

import { budgetRows } from '../view/budgetView';

describe('where the net P/L on the budget card comes from', () => {
  const summary = {
    unrealized: 1200,
    realized: -200,
    dividends: 50,
    accountFees: 30,
  };

  it('lists the parts that add up to it, costs taken off', () => {
    const rows = budgetRows(summary);
    expect(rows).toEqual([
      { key: 'unrealized', value: 1200 },
      { key: 'realized', value: -200 },
      { key: 'dividends', value: 50 },
      { key: 'accountFees', value: -30 },
    ]);
    expect(rows.reduce((t, r) => t + r.value, 0)).toBe(1020);
  });

  it('leaves out the parts that are nothing', () => {
    expect(budgetRows({ ...summary, realized: 0, dividends: 0.001, accountFees: 0 })).toEqual([
      { key: 'unrealized', value: 1200 },
    ]);
  });

  it('counts what cash lost against the dollar when shown in dollars', () => {
    expect(budgetRows({ ...summary, cashFxEffect: -8 }).at(-1)).toEqual({
      key: 'cashFxEffect',
      value: -8,
    });
  });
});
