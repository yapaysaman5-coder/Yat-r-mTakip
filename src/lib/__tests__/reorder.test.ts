import { describe, expect, it } from '@jest/globals';

import { groupDrop, groupKeys, itemDrop, placeItem, type RowBox, scrollRange } from '../reorder';

// a, b ungrouped · BANKALAR: c, d · KRİPTO: (empty note)
const rows: RowBox[] = [
  { key: 'a', kind: 'item', group: null, y: 0, h: 60 },
  { key: 'b', kind: 'item', group: null, y: 60, h: 60 },
  { key: 'H1', kind: 'header', group: 'g1', y: 120, h: 40 },
  { key: 'c', kind: 'item', group: 'g1', y: 160, h: 60 },
  { key: 'd', kind: 'item', group: 'g1', y: 220, h: 60 },
  { key: 'H2', kind: 'header', group: 'g2', y: 280, h: 40 },
  { key: 'n', kind: 'note', group: 'g2', y: 320, h: 40 },
];

describe('itemDrop', () => {
  it('stays put when not moved', () => {
    const r = itemDrop(rows, 'b', 90)!;
    expect(r).toMatchObject({ group: null, index: 1, slotY: 60 });
    expect(Object.values(r.offsets).every((v) => v === 0)).toBe(true);
  });

  it('moves up past a neighbour, which steps down to make room', () => {
    const r = itemDrop(rows, 'b', 20)!;
    expect(r).toMatchObject({ group: null, index: 0, slotY: 0 });
    expect(r.offsets.a).toBe(60);
    expect(r.offsets.H1).toBe(0);
  });

  it('crosses into a group below the title', () => {
    // b's middle just under BANKALAR's title: first in that group.
    const r = itemDrop(rows, 'b', 125)!;
    expect(r).toMatchObject({ group: 'g1', index: 0, slotY: 100 });
    expect(r.offsets.H1).toBe(-60);
    expect(r.offsets.c).toBe(0);
  });

  it('goes between two instruments of a group', () => {
    const r = itemDrop(rows, 'a', 200)!;
    expect(r).toMatchObject({ group: 'g1', index: 1 });
  });

  it('drops into an empty group, under its title', () => {
    const r = itemDrop(rows, 'a', 330)!;
    expect(r).toMatchObject({ group: 'g2', index: 0 });
  });

  it('leaves a group for the top', () => {
    const r = itemDrop(rows, 'd', 10)!;
    expect(r).toMatchObject({ group: null, index: 0 });
    expect(r.offsets.a).toBe(60);
    expect(r.offsets.c).toBe(60);
    expect(r.offsets.H2).toBe(0);
  });
});

describe('groupDrop', () => {
  it('keys a group as its title and rows', () => {
    expect(groupKeys(rows, 'g1')).toEqual(['H1', 'c', 'd']);
    expect(groupKeys(rows, 'g2')).toEqual(['H2', 'n']);
  });

  it('keeps the order when not moved', () => {
    const r = groupDrop(rows, 'g1', 200)!;
    expect(r.order).toEqual(['g1', 'g2']);
    expect(r.shift).toBe(0);
  });

  it('moves a group below the next one', () => {
    // BANKALAR (160 tall) dragged down so its middle passes KRİPTO's.
    const r = groupDrop(rows, 'g1', 330)!;
    expect(r.order).toEqual(['g2', 'g1']);
    expect(r.offsets.H2).toBe(-160);
    expect(r.offsets.n).toBe(-160);
    expect(r.shift).toBe(80);
  });

  it('never goes above the ungrouped instruments', () => {
    const r = groupDrop(rows, 'g2', -500)!;
    expect(r.order).toEqual(['g2', 'g1']);
    expect(r.offsets.a).toBeUndefined();
    expect(r.shift).toBe(-160);
  });
});

describe('placeItem', () => {
  const id = (x: { id: string }) => x.id;
  const list = [
    { id: 'a', groupId: null },
    { id: 'b', groupId: null },
    { id: 'c', groupId: 'g1' },
    { id: 'd', groupId: 'g1' },
  ];
  it('reorders inside a group', () => {
    expect(placeItem(list, id, 'b', null, 0).map((x) => x.id)).toEqual(['b', 'a', 'c', 'd']);
  });
  it('moves into another group at a place', () => {
    const out = placeItem(list, id, 'a', 'g1', 1);
    expect(out.map((x) => x.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(out[2].groupId).toBe('g1');
  });
  it('goes last in a group, or alone into an empty one', () => {
    expect(placeItem(list, id, 'a', 'g1', 9).map((x) => x.id)).toEqual(['b', 'c', 'd', 'a']);
    expect(placeItem(list, id, 'c', 'g2', 0).find((x) => x.id === 'c')!.groupId).toBe('g2');
  });
});

describe('how far the page may scroll by itself during a drag', () => {
  // The screen shows the list between 140 and 800.
  it('stops when the end of the list comes into view, not at the end of the page', () => {
    // Scrolled 100; the list starts at 200 on screen and is 900 tall: its end is at 1100.
    expect(scrollRange(100, 200, 900, 140, 800)).toEqual({ min: 100, max: 400 });
  });

  it('goes back up only until the start of the list shows', () => {
    // The list starts 260 above the visible top.
    expect(scrollRange(500, -120, 900, 140, 800)).toEqual({ min: 240, max: 500 });
  });

  it('does not move a list that is wholly on screen', () => {
    expect(scrollRange(0, 150, 300, 140, 800)).toEqual({ min: 0, max: 0 });
  });
});
