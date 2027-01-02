/**
 * Drag to reorder on the İzleme list (docs/01-PROJE-DOKUMANI.md §6.19). The list is one column of
 * rows: the ungrouped instruments, then each group's title and its instruments (or a note when it
 * is empty). These functions say, for a finger's position, where the dragged row or group would
 * land and how far every other row has to move to make room. They run on the UI thread during a
 * drag (worklets), so they are plain functions of numbers.
 */

export type RowKind = 'item' | 'header' | 'note';

export interface RowBox {
  key: string;
  kind: RowKind;
  /** The group the row belongs to (a header: its own group; null: ungrouped). */
  group: string | null;
  /** Top and height in the list, as laid out before the drag. */
  y: number;
  h: number;
}

export interface ItemDrop {
  /** How far each other row moves (key → dy). */
  offsets: Record<string, number>;
  /** Where the dragged row lands: its group, its place among that group's instruments. */
  group: string | null;
  index: number;
  /** The landing row's top, for the settle animation. */
  slotY: number;
}

export interface GroupDrop {
  offsets: Record<string, number>;
  /** The groups' new order. */
  order: string[];
  /** How far the dragged group's rows end up from where they were. */
  shift: number;
}

/**
 * The landing place: the gap (0…n, between the others closed up) nearest to the dragged row's
 * top. `start` is where the first gap is.
 */
function nearestGap(
  closed: readonly number[],
  heights: readonly number[],
  start: number,
  top: number,
): number {
  'worklet';
  let best = 0;
  let bestDist = Math.abs(start - top);
  for (let i = 0; i < closed.length; i++) {
    const dist = Math.abs(closed[i] + heights[i] - top);
    if (dist < bestDist) {
      best = i + 1;
      bestDist = dist;
    }
  }
  return best;
}

function sorted(rows: readonly RowBox[]): RowBox[] {
  'worklet';
  return [...rows].sort((a, b) => a.y - b.y);
}

/** An instrument dragged with its middle at `center`: where it lands and who makes room. */
export function itemDrop(rows: readonly RowBox[], key: string, center: number): ItemDrop | null {
  'worklet';
  const all = sorted(rows);
  const d = all.find((r) => r.key === key);
  if (!d) return null;
  const others = all.filter((r) => r.key !== key);
  // The others closed up, as if the dragged row were gone.
  const closed = others.map((r) => r.y - (r.y > d.y ? d.h : 0));
  const top = all[0].y;
  const p = nearestGap(
    closed,
    others.map((r) => r.h),
    top,
    center - d.h / 2,
  );
  // The group: the last title above the landing place. The place: instruments since that title.
  let group: string | null = null;
  let index = 0;
  for (let i = 0; i < p; i++) {
    const r = others[i];
    if (r.kind === 'header') {
      group = r.group;
      index = 0;
    } else if (r.kind === 'item') index++;
  }
  const offsets: Record<string, number> = {};
  for (let i = 0; i < others.length; i++) {
    offsets[others[i].key] = closed[i] + (i >= p ? d.h : 0) - others[i].y;
  }
  const slotY = p > 0 ? closed[p - 1] + others[p - 1].h : top;
  return { offsets, group, index, slotY };
}

interface Block {
  group: string;
  y: number;
  h: number;
  keys: string[];
}

/** The groups as blocks: a title and every row under it up to the next title. */
function blocksOf(all: readonly RowBox[]): { fixedEnd: number; blocks: Block[] } {
  'worklet';
  const blocks: Block[] = [];
  let fixedEnd = all.length ? all[0].y : 0;
  for (const r of all) {
    if (r.kind === 'header' && r.group !== null) {
      blocks.push({ group: r.group, y: r.y, h: r.h, keys: [r.key] });
    } else if (blocks.length) {
      const b = blocks[blocks.length - 1];
      b.h = r.y + r.h - b.y;
      b.keys.push(r.key);
    } else {
      fixedEnd = r.y + r.h;
    }
  }
  return { fixedEnd, blocks };
}

/** A group dragged (its title and instruments) with its middle at `center`. */
export function groupDrop(
  rows: readonly RowBox[],
  group: string,
  center: number,
): GroupDrop | null {
  'worklet';
  const { blocks } = blocksOf(sorted(rows));
  const d = blocks.find((b) => b.group === group);
  if (!d) return null;
  const others = blocks.filter((b) => b.group !== group);
  const closed = others.map((b) => b.y - (b.y > d.y ? d.h : 0));
  const first = blocks[0].y;
  const p = nearestGap(
    closed,
    others.map((b) => b.h),
    first,
    center - d.h / 2,
  );
  const offsets: Record<string, number> = {};
  for (let i = 0; i < others.length; i++) {
    const dy = closed[i] + (i >= p ? d.h : 0) - others[i].y;
    for (const k of others[i].keys) offsets[k] = dy;
  }
  const slotY = p > 0 ? closed[p - 1] + others[p - 1].h : first;
  const order = others.map((b) => b.group);
  order.splice(p, 0, group);
  return { offsets, order, shift: slotY - d.y };
}

/** The dragged group's height and top (for its rows to move as one). */
export function groupBox(rows: readonly RowBox[], group: string): { y: number; h: number } | null {
  'worklet';
  const b = blocksOf(sorted(rows)).blocks.find((x) => x.group === group);
  return b ? { y: b.y, h: b.h } : null;
}

/** The keys of a group's rows (its title and what is under it). */
export function groupKeys(rows: readonly RowBox[], group: string): string[] {
  'worklet';
  return blocksOf(sorted(rows)).blocks.find((x) => x.group === group)?.keys ?? [];
}

/**
 * How far the page may scroll by itself while a row is dragged near an edge: only until the
 * list's end (or start) comes into view. What follows the list (the news) is longer than a
 * screen; scrolling on into it would take the list, and the place opening for the row, out of
 * sight. `listTop` is where the list is on screen with the page scrolled to `scroll`.
 */
export function scrollRange(
  scroll: number,
  listTop: number,
  listHeight: number,
  viewTop: number,
  viewBottom: number,
): { min: number; max: number } {
  'worklet';
  return {
    min: Math.max(0, scroll - Math.max(0, viewTop - listTop)),
    max: scroll + Math.max(0, listTop + listHeight - viewBottom),
  };
}

/**
 * The list after an instrument is dropped: it joins `group` before the `index`-th of that
 * group's other instruments (or after the last). Other instruments keep their order.
 */
export function placeItem<T extends { groupId: string | null }>(
  list: readonly T[],
  idOf: (x: T) => string,
  id: string,
  group: string | null,
  index: number,
): T[] {
  const moving = list.find((x) => idOf(x) === id);
  if (!moving) return [...list];
  const rest = list.filter((x) => idOf(x) !== id);
  const placed = { ...moving, groupId: group };
  const peers = rest.filter((x) => x.groupId === group);
  if (index < peers.length) {
    const at = rest.indexOf(peers[index]);
    return [...rest.slice(0, at), placed, ...rest.slice(at)];
  }
  if (peers.length) {
    const at = rest.indexOf(peers[peers.length - 1]) + 1;
    return [...rest.slice(0, at), placed, ...rest.slice(at)];
  }
  return [...rest, placed];
}
