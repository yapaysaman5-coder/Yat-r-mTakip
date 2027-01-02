import { describe, expect, it } from '@jest/globals';

import { scorecardReturns } from '../view/analysisView';

const short = { annualized: false, twr: 0.12, twrAnnual: null, xirr: null, mwr: 0.08 };
const long = { annualized: true, twr: 0.5, twrAnnual: 0.22, xirr: 0.15, mwr: 0.33 };

describe('the two returns on the scorecard', () => {
  it('are both totals while the history is under a year', () => {
    expect(scorecardReturns(short)).toEqual({
      yearly: false,
      picks: { value: 0.12, total: 0.12 },
      yours: { value: 0.08, total: 0.08 },
    });
  });

  it('are both yearly after a year, with the totals beside them', () => {
    expect(scorecardReturns(long)).toEqual({
      yearly: true,
      picks: { value: 0.22, total: 0.5 },
      yours: { value: 0.15, total: 0.33 },
    });
  });

  it('stay on the same span when the yearly one of them cannot be solved', () => {
    const r = scorecardReturns({ ...long, xirr: null });
    expect(r.yearly).toBe(false);
    expect([r.picks.value, r.yours.value]).toEqual([0.5, 0.33]);
  });
});
