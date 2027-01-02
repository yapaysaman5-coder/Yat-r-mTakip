import { describe, expect, it } from '@jest/globals';

import { itemDrop, type RowBox } from '@/lib/reorder';
import { createRowHeights } from '@/lib/rowHeights';

/**
 * A shared value as the JavaScript side of a phone sees it: a write reaches the UI thread later,
 * and until then a read still returns what was there before. (On the web it lands at once.)
 */
function phoneShared(initial: Record<string, number>) {
  let value = initial;
  const queue: (() => void)[] = [];
  return {
    get: () => value,
    set: (next: Record<string, number>) => {
      queue.push(() => {
        value = next;
      });
    },
    flush: () => queue.splice(0).forEach((write) => write()),
  };
}

describe('row heights for drag to reorder', () => {
  it('keeps every row measured before the first write lands', () => {
    const shared = phoneShared({});
    const heights = createRowHeights(shared);

    heights.measure('a', 64);
    heights.measure('b', 65);
    heights.measure('c', 65);
    shared.flush();

    expect(shared.get()).toEqual({ a: 64, b: 65, c: 65 });
  });

  it('forgets a row that left without bringing back the others it replaced', () => {
    const shared = phoneShared({});
    const heights = createRowHeights(shared);

    heights.measure('a', 64);
    heights.measure('b', 65);
    heights.forget('a');
    heights.measure('b', 70);
    shared.flush();

    expect(shared.get()).toEqual({ b: 70 });
  });

  it('lets the rows make room for a dragged one', () => {
    const shared = phoneShared({});
    const heights = createRowHeights(shared);
    const keys = ['a', 'b', 'c'];
    for (const k of keys) heights.measure(k, 60);
    shared.flush();

    let y = 0;
    const rows: RowBox[] = keys.map((key) => {
      const h = shared.get()[key] ?? 0;
      const row = { key, kind: 'item' as const, group: null, y, h };
      y += h;
      return row;
    });

    // "a" dragged to the bottom (middle at 150): the two under it move up by its height.
    expect(itemDrop(rows, 'a', 150)?.offsets).toEqual({ b: -60, c: -60 });
  });
});
