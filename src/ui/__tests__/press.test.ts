import { describe, expect, it } from '@jest/globals';

import { pressTarget } from '../press';

describe('press feedback', () => {
  it('a whole row or card only dims: shrinking it would look like it slides', () => {
    for (const scaleTo of [0.98, 0.985, 0.99]) {
      expect(pressTarget(scaleTo)).toEqual({ scale: 1, opacity: 0.6 });
    }
  });

  it('a button or chip still squishes', () => {
    for (const scaleTo of [0.85, 0.9, 0.94, 0.97]) {
      expect(pressTarget(scaleTo)).toEqual({ scale: scaleTo, opacity: 1 });
    }
  });
});
