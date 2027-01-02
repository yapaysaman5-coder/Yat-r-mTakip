import { describe, expect, it } from '@jest/globals';

import { amountFormats, MASK } from '../format';

describe('amounts while privacy mode is on', () => {
  it('shows neither money nor quantities', () => {
    const hidden = amountFormats(true);
    expect(hidden.formatMoney(1234.5)).toBe(`₺${MASK}`);
    expect(hidden.formatMoney(-20, { currency: 'USD', sign: 'always' })).toBe(`$${MASK}`);
    expect(hidden.formatQuantity(1000)).toBe(MASK);
    expect(hidden.formatCompact(1_284_562)).toBe(MASK);
  });

  it('formats as usual when it is off', () => {
    const shown = amountFormats(false);
    expect(shown.formatMoney(1234.5)).toBe('₺1.234,50');
    expect(shown.formatQuantity(1000)).toBe('1.000');
    expect(shown.formatCompact(1_284_562)).toBe('1,28 Mn');
  });
});
