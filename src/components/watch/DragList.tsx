import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, {
  measure,
  scrollTo,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useFrameCallback,
  useScrollOffset,
  useSharedValue,
  withSpring,
  withTiming,
  type AnimatedRef,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';
import {
  groupBox,
  groupDrop,
  groupKeys,
  itemDrop,
  scrollRange,
  type RowBox,
  type RowKind,
} from '@/lib/reorder';
import { createRowHeights, type RowHeights } from '@/lib/rowHeights';
import { useTheme } from '@/theme/ThemeProvider';
import {
  motion,
  radius,
  softShadow,
  space,
  TAB_BAR_BOTTOM_GAP,
  TAB_BAR_HEIGHT,
} from '@/theme/tokens';

/** Held this long without moving, a row lifts and follows the finger. */
const HOLD_MS = 300;
/** Moved less than this, a lifted row was only held: its menu opens instead. */
const STILL_PX = 6;
/** Near the screen's top or bottom edge the list scrolls by itself. */
const EDGE_PX = 72;
const EDGE_SPEED = 10;
/** How long a row takes to move aside when the dragged row passes it. */
const GAP_MS = 140;
/** The dragged row is see-through, so the place opening for it shows behind it. */
const LIFTED_OPACITY = 0.85;

const IDLE = 0;
const DRAGGING = 1;
const SETTLING = 2;

/** What a drop asks for: an instrument's new group and place, or the groups' new order. */
export type DropResult =
  | { kind: 'item'; key: string; group: string | null; index: number }
  | { kind: 'group'; group: string; order: string[] };

export interface DragList {
  scrollRef: AnimatedRef<Animated.ScrollView>;
  /** For the view that holds the rows and nothing else. */
  listRef: AnimatedRef<View>;
  /** A row is lifted: the screen stops scrolling under the finger. */
  dragging: boolean;
  /** True right after a row was lifted or held: the tap that follows the finger's release is
   * not a tap (the web and some devices still deliver it). */
  ignorePress: () => boolean;
  /** For the rows. */
  ctx: DragCtx;
}

/** A row of the list, in screen order. */
export interface DragItem {
  key: string;
  kind: RowKind;
  group: string | null;
}

interface DragCtx {
  /** Where the rows report their measured height. */
  rows: RowHeights;
  phase: SharedValue<number>;
  /** The keys moving with the finger (one instrument, or a group's title and rows). */
  moving: SharedValue<string[]>;
  dragT: SharedValue<number>;
  offsets: SharedValue<Record<string, number>>;
  lifted: string[];
  start: (key: string, kind: RowKind, group: string | null) => void;
  update: (fingerT: number, absoluteY: number) => void;
  end: () => void;
  /** Held this long and let go without the drag starting: the row's menu. */
  hold: (key: string, kind: RowKind) => void;
}

/**
 * Drag to reorder for one list (docs/01-PROJE-DOKUMANI.md §6.19): hold a row, move it, let go.
 * Instruments move between and into groups; a group's title takes its whole group along. A row
 * held still and let go calls `onHold` (its menu). `signature` changes whenever the list's order
 * does, so the lifted look ends exactly when the new order is on screen. Rows sit one under the
 * other without gaps: their tops are summed from the measured heights in `layout` order.
 */
export function useDragList({
  layout,
  onDrop,
  onHold,
}: {
  layout: readonly DragItem[];
  /** Applies a drop; false: nothing changed. */
  onDrop: (r: DropResult) => boolean;
  onHold: (key: string, kind: RowKind) => void;
}): DragList {
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const listRef = useAnimatedRef<View>();
  const scrollY = useScrollOffset(scrollRef);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const topEdge = insets.top + 140;
  const bottomEdge = height - insets.bottom - TAB_BAR_HEIGHT - TAB_BAR_BOTTOM_GAP - 24;

  const heights = useSharedValue<Record<string, number>>({});
  const [rows] = useState(() => createRowHeights(heights));
  const order = useSharedValue<DragItem[]>([]);
  const signature = layout.map((r) => `${r.key}:${r.group ?? ''}`).join('|');
  const phase = useSharedValue(IDLE);
  const moving = useSharedValue<string[]>([]);
  const dragT = useSharedValue(0);
  const offsets = useSharedValue<Record<string, number>>({});
  // The drag's fixed facts, set when it starts.
  const dragKey = useSharedValue('');
  const dragKind = useSharedValue<RowKind>('item');
  const dragGroup = useSharedValue<string | null>(null);
  const baseY = useSharedValue(0);
  const baseH = useSharedValue(0);
  const startScroll = useSharedValue(0);
  /**
   * Where the list is held during a drag: only the edge scrolling below moves it. The view's
   * own scrolling (a fling the finger set off as the row lifted, as Android does) is undone, so
   * the dragged row cannot be carried to the top or the bottom of the list.
   */
  const wanted = useSharedValue(0);
  /** How far that scrolling may go: until the list's start or end shows. */
  const range = useSharedValue({ min: 0, max: Number.POSITIVE_INFINITY });
  const fingerT = useSharedValue(0);
  const speed = useSharedValue(0);
  const target = useSharedValue<DropResult | null>(null);
  const slotT = useSharedValue(0);
  const slotKey = useSharedValue('');

  const [lifted, setLifted] = useState<string[]>([]);
  const resetPending = useRef(false);
  // The gesture keeps the callbacks it was made with: the latest ones are read through refs.
  const dropRef = useRef(onDrop);
  const holdRef = useRef(onHold);
  useLayoutEffect(() => {
    dropRef.current = onDrop;
    holdRef.current = onHold;
  });

  const quietUntil = useRef(0);
  const lift = (keys: string[]) => {
    quietUntil.current = Number.POSITIVE_INFINITY;
    haptics.medium();
    setLifted(keys);
  };
  const tick = () => haptics.selection();
  const reset = () => {
    quietUntil.current = Date.now() + 400;
    phase.set(IDLE);
    offsets.set({});
    dragT.set(0);
    moving.set([]);
    setLifted([]);
  };
  const dropped = (r: DropResult | null) => {
    if (!r) {
      reset();
      return;
    }
    resetPending.current = true;
    if (!dropRef.current(r)) {
      resetPending.current = false;
      reset();
    }
  };
  const held = (key: string, kind: RowKind) => {
    reset();
    // On the web the lifted finger also makes a click, which would land on the menu's backdrop
    // and close it at once: open it after that click.
    if (Platform.OS === 'web') setTimeout(() => holdRef.current(key, kind), 250);
    else holdRef.current(key, kind);
  };

  // The new order is on screen: drop the offsets in the same frame.
  useLayoutEffect(() => {
    order.set(layout.map((r) => ({ key: r.key, kind: r.kind, group: r.group })));
    if (!resetPending.current) return;
    resetPending.current = false;
    reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  // A drop that changed nothing (or failed to write) must not leave a row lifted.
  useEffect(() => {
    if (!resetPending.current) return;
    const t = setTimeout(() => {
      if (resetPending.current) {
        resetPending.current = false;
        reset();
      }
    }, 1500);
    return () => clearTimeout(t);
  });

  /** The rows' boxes, stacked from the measured heights. */
  const boxes = (): RowBox[] => {
    'worklet';
    const hs = heights.get();
    const out: RowBox[] = [];
    let y = 0;
    for (const r of order.get()) {
      const h = hs[r.key] ?? 0;
      out.push({ key: r.key, kind: r.kind, group: r.group, y, h });
      y += h;
    }
    return out;
  };

  const compute = () => {
    'worklet';
    const t = fingerT.get() + (wanted.get() - startScroll.get());
    dragT.set(t);
    const center = baseY.get() + t + baseH.get() / 2;
    const list = boxes();
    let key = '';
    // The rows move aside only when the landing place changes (not on every move of the finger).
    if (dragKind.get() === 'item') {
      const d = itemDrop(list, dragKey.get(), center);
      if (!d) return;
      key = `${d.group}:${d.index}`;
      if (key === slotKey.get()) return;
      offsets.set(d.offsets);
      slotT.set(d.slotY - baseY.get());
      target.set({ kind: 'item', key: dragKey.get(), group: d.group, index: d.index });
    } else {
      const g = dragGroup.get();
      if (g === null) return;
      const d = groupDrop(list, g, center);
      if (!d) return;
      key = d.order.join(',');
      if (key === slotKey.get()) return;
      offsets.set(d.offsets);
      slotT.set(d.shift);
      target.set({ kind: 'group', group: g, order: d.order });
    }
    if (slotKey.get() !== '') scheduleOnRN(tick);
    slotKey.set(key);
  };

  const autoScroll = useFrameCallback(() => {
    'worklet';
    if (phase.get() !== DRAGGING) return;
    const v = speed.get();
    // Nothing to do while the list is where it should be and not scrolling by itself.
    if (v === 0 && Math.abs(scrollY.get() - wanted.get()) <= 0.5) return;
    if (v !== 0) {
      // At the list's end the view stops short of where it was asked to go: follow it.
      if (Math.abs(scrollY.get() - wanted.get()) > 2 * EDGE_SPEED) wanted.set(scrollY.get());
      const r = range.get();
      wanted.set(Math.min(r.max, Math.max(r.min, wanted.get() + v)));
    }
    if (Math.abs(scrollY.get() - wanted.get()) > 0.5) scrollTo(scrollRef, 0, wanted.get(), false);
    compute();
  }, false);
  const setAuto = (on: boolean) => autoScroll.setActive(on);

  const start = (key: string, kind: RowKind, group: string | null) => {
    'worklet';
    if (phase.get() !== IDLE) return;
    const list = boxes();
    const box = list.find((r) => r.key === key);
    if (!box) return;
    let keys = [key];
    let y = box.y;
    let h = box.h;
    if (kind === 'header' && group !== null) {
      const b = groupBox(list, group);
      if (!b) return;
      keys = groupKeys(list, group);
      y = b.y;
      h = b.h;
    }
    dragKey.set(key);
    dragKind.set(kind === 'header' ? 'header' : 'item');
    dragGroup.set(group);
    baseY.set(y);
    baseH.set(h);
    startScroll.set(scrollY.get());
    wanted.set(scrollY.get());
    // A group can only land among the groups: the page need not go above the first one.
    const from = kind === 'header' ? (list.find((r) => r.kind === 'header')?.y ?? 0) : 0;
    const on = measure(listRef);
    range.set(
      on
        ? scrollRange(scrollY.get(), on.pageY + from, on.height - from, topEdge, bottomEdge)
        : { min: 0, max: Number.POSITIVE_INFINITY },
    );
    fingerT.set(0);
    speed.set(0);
    slotKey.set('');
    moving.set(keys);
    phase.set(DRAGGING);
    compute();
    scheduleOnRN(lift, keys);
    scheduleOnRN(setAuto, true);
  };

  const update = (t: number, absoluteY: number) => {
    'worklet';
    if (phase.get() !== DRAGGING) return;
    fingerT.set(t);
    // Only once the row has really been moved: a row held near the edge is not a scroll request.
    let v = 0;
    if (Math.abs(t) < 3 * STILL_PX) {
      speed.set(0);
      compute();
      return;
    }
    // Only toward the edge the row is being moved to (a row lifted near the bottom and moved up
    // must not scroll the list down).
    if (t > 0 && absoluteY > bottomEdge - EDGE_PX)
      v = Math.min(1, (absoluteY - (bottomEdge - EDGE_PX)) / EDGE_PX) * EDGE_SPEED;
    else if (t < 0 && absoluteY < topEdge + EDGE_PX)
      v = -Math.min(1, (topEdge + EDGE_PX - absoluteY) / EDGE_PX) * EDGE_SPEED;
    speed.set(v);
    compute();
  };

  const end = () => {
    'worklet';
    if (phase.get() !== DRAGGING) return;
    speed.set(0);
    scheduleOnRN(setAuto, false);
    const still =
      Math.abs(fingerT.get()) < STILL_PX && Math.abs(wanted.get() - startScroll.get()) < 1;
    if (still) {
      scheduleOnRN(held, dragKey.get(), dragKind.get());
      return;
    }
    phase.set(SETTLING);
    const r = target.get();
    dragT.set(
      withTiming(slotT.get(), { duration: motion.fast }, (done) => {
        if (done) scheduleOnRN(dropped, r);
      }),
    );
  };

  const hold = (key: string, kind: RowKind) => {
    'worklet';
    if (phase.get() !== IDLE) return;
    scheduleOnRN(held, key, kind);
  };

  return {
    scrollRef,
    listRef,
    dragging: lifted.length > 0,
    ignorePress: () => Date.now() < quietUntil.current,
    ctx: { rows, phase, moving, dragT, offsets, lifted, start, update, end, hold },
  };
}

/** One row of a draggable list: measured, moved aside, or lifted under the finger. */
export function DragRow({
  ctx,
  rowKey,
  kind,
  group,
  children,
}: {
  ctx: DragCtx;
  rowKey: string;
  kind: RowKind;
  group: string | null;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const { rows, phase, moving, dragT, offsets } = ctx;
  const began = useSharedValue(0);
  const downY = useSharedValue(0);
  const downX = useSharedValue(0);
  const strayed = useSharedValue(false);
  const lifted = ctx.lifted.includes(rowKey);
  const single = ctx.lifted.length === 1;

  useEffect(() => () => rows.forget(rowKey), [rows, rowKey]);
  const onLayout = (e: LayoutChangeEvent) => rows.measure(rowKey, e.nativeEvent.layout.height);

  const pan = usePanGesture({
    enabled: kind !== 'note',
    activateAfterLongPress: HOLD_MS,
    onBegin: () => {
      'worklet';
      began.set(Date.now());
      strayed.set(false);
    },
    onTouchesDown: (e) => {
      'worklet';
      const t = e.allTouches[0];
      if (!t) return;
      downX.set(t.absoluteX);
      downY.set(t.absoluteY);
    },
    onTouchesMove: (e) => {
      'worklet';
      const t = e.allTouches[0];
      if (!t) return;
      if (
        Math.abs(t.absoluteX - downX.get()) > STILL_PX ||
        Math.abs(t.absoluteY - downY.get()) > STILL_PX
      )
        strayed.set(true);
    },
    onActivate: () => {
      'worklet';
      ctx.start(rowKey, kind, group);
    },
    onUpdate: (e) => {
      'worklet';
      ctx.update(e.translationY, e.absoluteY);
    },
    onFinalize: () => {
      'worklet';
      // Where the pan only starts on a move (web), a still hold ends here without starting.
      if (phase.get() === IDLE && !strayed.get() && Date.now() - began.get() >= HOLD_MS) {
        ctx.hold(rowKey, kind);
        return;
      }
      ctx.end();
    },
  });

  /**
   * How far this row is moved aside, and how much it is lifted. Each animates only when its
   * target changes: started again on every frame of a drag (as the finger moves), a timing
   * would barely move and the gap would open only once the finger stopped.
   */
  const shift = useSharedValue(0);
  const scale = useSharedValue(1);
  useAnimatedReaction(
    () => {
      const p = phase.get();
      if (p === IDLE) return 0;
      if (moving.get().includes(rowKey)) return null;
      return offsets.get()[rowKey] ?? 0;
    },
    (target, previous) => {
      if (target === null || target === previous) return;
      // Back to rest: at once, in the frame the new order is drawn.
      if (phase.get() === IDLE) shift.set(0);
      else shift.set(withTiming(target, { duration: GAP_MS }));
    },
  );
  useAnimatedReaction(
    () => phase.get() === DRAGGING && moving.get().length === 1 && moving.get().includes(rowKey),
    (up, was) => {
      if (up === was) return;
      scale.set(withSpring(up ? 1.03 : 1, motion.springSnappy));
    },
  );

  const style = useAnimatedStyle(() => {
    const p = phase.get();
    if (p === IDLE) return { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] };
    if (moving.get().includes(rowKey)) {
      return {
        opacity: LIFTED_OPACITY,
        transform: [{ translateY: dragT.get() }, { scale: scale.get() }],
      };
    }
    return { opacity: 1, transform: [{ translateY: shift.get() }, { scale: 1 }] };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        onLayout={onLayout}
        style={[
          {
            marginHorizontal: -space.sm,
            paddingHorizontal: space.sm,
            zIndex: lifted ? 10 : 0,
          },
          lifted
            ? {
                backgroundColor: colors.surfaceAlt,
                borderRadius: single ? radius.md : 0,
                boxShadow: single ? softShadow(colors.shadow, 2) : undefined,
              }
            : null,
          style,
        ]}>
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
