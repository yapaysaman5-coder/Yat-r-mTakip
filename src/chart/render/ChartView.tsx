/**
 * ChartView: the engine's component (docs/03-TEKNIK-MIMARI.md §6.8).
 *
 * Draws a `ChartModel` with Skia on the UI thread and reads fingers with Gesture Handler:
 *
 * - `inspect` (cards): one finger reads a point (crosshair), two fingers measure between two
 *   points; a tap reads the tapped point, a second tap clears. The reading stays after the
 *   finger lifts, so it can be read without the hand in the way.
 * - `navigate` (full screen): one finger moves the window (with momentum), two fingers zoom
 *   about the fingers, a long press brings up the crosshair (dragging then moves it), the
 *   ruler measures, a tap clears and a double tap shows everything. Dragging a value axis up
 *   or down stretches or squeezes that pane's scale, dragging the time axis sideways zooms
 *   about the right edge; a double tap on a value axis gives it back its automatic scale.
 *   With `freeMove` one finger also moves the pane under it up and down. The gaps between
 *   panes can be dragged to share the height differently.
 *
 * The data reaches the UI thread once per change; while fingers move nothing waits for
 * JavaScript. The parent hears about readings only when the point under the finger changes.
 */
import { Canvas, Picture, createPicture, useFont } from '@shopify/react-native-skia';
import { useEffect, useRef, useState } from 'react';
import { PixelRatio, View, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  useExclusiveGestures,
  useLongPressGesture,
  usePanGesture,
  usePinchGesture,
  useSimultaneousGestures,
  useTapGesture,
} from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  useAnimatedReaction,
  useDerivedValue,
  useSharedValue,
  withDecay,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';

import { haptics } from '@/lib/haptics';

import {
  anchorAt,
  hitTest,
  moved,
  newDrawing,
  timeAfter,
  withHandle,
  yOfPrice,
  priceAtY,
  indexOfTime,
  type Anchor,
  type DrawContext,
  type Drawing,
  type DrawingKind,
} from '../core/drawings';
import { paneScale, seriesValues, yOf } from '../core/geometry';
import { markersAt } from '../core/markers';
import { timeMarks, type TimeMarks } from '../core/timeAxis';
import type { ChartModel, Viewport } from '../core/types';
import {
  axisDragFactor,
  clampViewport,
  fitAll,
  keepViewport,
  lastPoints,
  nearestIndex,
  panBy,
  type ViewportLimits,
  visibleIndices,
  xOf,
  zoomAt,
} from '../core/viewport';
import { drawChart } from './draw';
import { pricesOf } from './drawLayer';
import {
  axisWidthFor,
  dragGap,
  gapAt,
  layoutChart,
  MARKER_GAP,
  type LayoutOptions,
} from './layout';
import type { ChartTheme } from './theme';

export interface ChartSelection {
  /** Point under the crosshair. */
  cross: number | null;
  /** Two points being measured (in the order touched). */
  range: [number, number] | null;
}

export const NO_SELECTION: ChartSelection = { cross: null, range: null };

export interface ChartViewProps {
  model: ChartModel;
  height: number;
  theme: ChartTheme;
  mode: 'inspect' | 'navigate';
  /** Navigate mode: one finger measures instead of moving the window. */
  ruler?: boolean;
  /** Changes when the data is a different series: the window resets and the line morphs. */
  dataKey: string;
  /** Navigate mode: how many points the window shows when the data changes (all if omitted). */
  initialSpan?: number;
  selection: ChartSelection;
  onSelection: (s: ChartSelection) => void;
  /** A record badge was tapped: the ids of the markers under it. */
  onMarkers?: (ids: string[]) => void;
  /** A labelled line (the cost) or its tag on the value axis was tapped (navigate mode). */
  onLine?: (id: string) => void;
  /** A line under the last value's tag (the candle's countdown), asked every second. */
  lastNote?: (now: number) => string | null;
  /** The last value's tag on the axis was tapped (navigate mode). */
  onLastTag?: () => void;
  /**
   * Navigate mode, free movement: one finger also moves the pane under it up and down (its
   * value range leaves the automatic one). Off: only sideways, every pane fitted to its data.
   */
  freeMove?: boolean;
  /** Pane heights changed by dragging the gaps between them (by pane id), and the change. */
  paneWeights?: Record<string, number>;
  onPaneWeights?: (w: Record<string, number>) => void;
  /** The window moved (navigate mode; at most every ~100 ms). */
  onViewport?: (vp: Viewport) => void;
  layout?: Partial<LayoutOptions>;
  /** Words next to the highest and lowest points. */
  highWord?: string;
  lowWord?: string;
  verticalGrid?: boolean;
  /**
   * Navigate mode on a price chart: the user's drawings. With `tool`, a tap places that drawing
   * at a size that reads well and a drag shapes it; without one, a tap selects a drawing and
   * dragging the selected one's handles or body changes it.
   */
  drawings?: readonly Drawing[];
  /** Privacy mode: position drawings show no money. */
  hideAmounts?: boolean;
  tool?: DrawingKind | null;
  /** Snap to the candles' open, high, low and close. */
  magnet?: boolean;
  selectedDrawing?: string | null;
  /** Colour of a new drawing (index into the theme's drawing colours). */
  drawingColor?: number;
  onDrawingSelect?: (id: string | null) => void;
  /** A drawing was made (`created`) or changed by a finger. */
  onDrawingCommit?: (d: Drawing, created: boolean) => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
}

const DEFAULT_LAYOUT: LayoutOptions = {
  axisWidth: 62,
  timeAxis: 20,
  markerLane: 22,
  paneGap: 10,
  top: 4,
};

const PAD_TOP = 26;
const PAD_BOTTOM = 22;

function limitsFor(model: ChartModel, mode: 'inspect' | 'navigate'): ViewportLimits {
  const candles = model.panes.some((p) =>
    p.series.some((s) => s.kind === 'candles' || s.kind === 'histogram'),
  );
  return {
    count: model.times.length,
    // Weeks and months may be zoomed to a handful: a month is only five weekly candles.
    minSpan: Math.min(
      model.times.length,
      model.interval !== 'day' ? 24 : model.starts?.some((t, i) => t !== model.times[i]) ? 4 : 12,
    ),
    // Room after the last point; more when a series reaches ahead (Ichimoku's cloud).
    rightRoom: mode === 'navigate' ? Math.max(4, (model.ahead ?? 0) + 2) : 0,
    edge: candles ? 0.6 : 0,
  };
}

function initialViewport(limits: ViewportLimits, span?: number): Viewport {
  return span && span < limits.count ? lastPoints(span, limits) : fitAll(limits);
}

/** The main line's position on screen (to morph from when the data changes). */
function shapeOf(
  model: ChartModel,
  vp: Viewport,
  width: number,
  height: number,
  options: LayoutOptions,
): { xn: number[]; y: number[] } {
  const layout = layoutChart(model, width, height, options);
  const pane = model.panes[0];
  const series = pane?.series[0];
  if (
    !pane ||
    !series ||
    series.kind === 'candles' ||
    series.kind === 'histogram' ||
    series.kind === 'cloud'
  ) {
    return { xn: [], y: [] };
  }
  const plot = layout.panes[0];
  const s = paneScale(pane, vp, model.times.length, plot.y, plot.height, PAD_TOP, PAD_BOTTOM);
  const [a, b] = visibleIndices(vp, series.values.length);
  const stride = Math.max(1, Math.floor((b - a + 1) / 240));
  const xn: number[] = [];
  const y: number[] = [];
  for (let i = a; i <= b; i += stride) {
    const v = series.values[i];
    if (!Number.isFinite(v)) continue;
    xn.push((xOf(i, vp, plot) - plot.x) / plot.width);
    y.push(yOf(v, s));
  }
  return { xn, y };
}

export function ChartView({
  model,
  height,
  theme,
  mode,
  ruler = false,
  dataKey,
  initialSpan,
  selection,
  onSelection,
  onMarkers,
  onLine,
  freeMove = false,
  paneWeights,
  onPaneWeights,
  onViewport,
  layout: layoutProp,
  highWord = 'En yüksek',
  lowWord = 'En düşük',
  verticalGrid = false,
  drawings,
  hideAmounts = false,
  tool = null,
  magnet = true,
  selectedDrawing = null,
  drawingColor = 0,
  onDrawingSelect,
  onDrawingCommit,
  lastNote,
  onLastTag,
  accessibilityLabel,
  accessibilityHint,
}: ChartViewProps) {
  const noteSV = useSharedValue('');
  // The note under the last value is asked every second; only the picture is redrawn.
  useEffect(() => {
    if (!lastNote) {
      noteSV.set('');
      return;
    }
    const tick = () => noteSV.set(lastNote(Date.now()) ?? '');
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [lastNote, noteSV]);
  const font = useFont(require('@expo-google-fonts/inter/500Medium/Inter_500Medium.ttf'), 10.5);
  const bold = useFont(require('@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf'), 10.5);
  const options: LayoutOptions = {
    ...DEFAULT_LAYOUT,
    ...layoutProp,
    axisWidth:
      layoutProp?.axisWidth ??
      (bold ? axisWidthFor(model, (t) => bold.measureText(t).width) : DEFAULT_LAYOUT.axisWidth),
  };
  const [width, setWidth] = useState(0);
  const limits = limitsFor(model, mode);
  const marks = timeMarks(model.times, model.interval);

  const modelSV = useSharedValue(model);
  const marksSV = useSharedValue(marks);
  const limitsSV = useSharedValue(limits);
  const widthSV = useSharedValue(0);
  const vp = useSharedValue<Viewport>(initialViewport(limits, initialSpan));
  const cross = useSharedValue(selection.cross ?? -1);
  const rangeA = useSharedValue(selection.range?.[0] ?? -1);
  const rangeB = useSharedValue(selection.range?.[1] ?? -1);
  const morphT = useSharedValue(1);
  const morphXn = useSharedValue<number[]>([]);
  const morphY = useSharedValue<number[]>([]);
  const crossMode = useSharedValue(false);
  const panStart = useSharedValue<Viewport>({ from: 0, to: 1 });
  const decayFrom = useSharedValue(0);
  const decaying = useSharedValue(false);
  const gestureOn = useSharedValue(false);
  // Axes dragged by a finger: each pane's value-axis zoom (by pane id), and what the finger is
  // dragging (0 nothing, 1 a value axis, 2 the time axis).
  const zoomSV = useSharedValue<Record<string, number>>({});
  // Free movement: each pane's value range moved (a share of the range), the pane the finger
  // moves and where it started. Pane heights: the weights, and the gap being dragged.
  const shiftSV = useSharedValue<Record<string, number>>({});
  const freeSV = useSharedValue(freeMove);
  const movePane = useSharedValue('');
  const moveHeight = useSharedValue(1);
  const shiftStart = useSharedValue(0);
  const weightsSV = useSharedValue<Record<string, number>>(paneWeights ?? {});
  const gapIndex = useSharedValue(-1);
  const gapStart = useSharedValue<Record<string, number>>({});
  const axisMode = useSharedValue(0);
  const axisPane = useSharedValue('');
  const axisStart = useSharedValue(1);
  // Drawings: the list (edited here while a finger moves), the selected one, the tool, and
  // what the finger is doing to them (0 nothing, 1 a handle, 2 the body, 3 a new drawing).
  const drawingsOn = !!drawings && mode === 'navigate';
  const drawingsSV = useSharedValue<readonly Drawing[]>(drawings ?? []);
  const selectedSV = useSharedValue(selectedDrawing ?? '');
  const toolSV = useSharedValue<string>(tool ?? '');
  const magnetSV = useSharedValue(magnet);
  const colorSV = useSharedValue(drawingColor);
  const editMode = useSharedValue(0);
  const editHandle = useSharedValue(-1);
  const editStart = useSharedValue<Drawing | null>(null);
  const editDraft = useSharedValue<Drawing | null>(null);
  const editAnchor = useSharedValue<Anchor>({ t: 0, p: 0 });
  const previous = useRef<{ model: ChartModel; vp: Viewport; width: number } | null>(null);

  const lastKey = useRef<string | null>(null);

  // New data (a different `dataKey`): reset the window and morph from the old line. Same
  // series, new numbers (a live price): no morph; a card keeps showing everything, full screen
  // keeps its window (following the end when it was there).
  //
  // A shared value written here reaches the UI thread later, and reading it back here gives
  // the old value; so the window is worked out on the UI thread, after the writes before it.
  useEffect(() => {
    const fresh = lastKey.current !== dataKey;
    lastKey.current = dataKey;
    const inspect = mode === 'inspect';
    const next = initialViewport(limits, initialSpan);
    const prev = previous.current;
    if (fresh && prev && prev.width > 0 && inspect) {
      const shape = shapeOf(prev.model, prev.vp, prev.width, height, options);
      morphXn.set(shape.xn);
      morphY.set(shape.y);
      morphT.set(0);
      morphT.set(withTiming(1, { duration: 420, easing: Easing.out(Easing.cubic) }));
    }
    scheduleOnUI(
      (m: ChartModel, mk: TimeMarks, lim: ViewportLimits, start: Viewport, reset: boolean) => {
        'worklet';
        const before = limitsSV.get();
        const old = modelSV.get();
        modelSV.set(m);
        marksSV.set(mk);
        limitsSV.set(lim);
        if (reset) {
          cancelAnimation(decayFrom);
          decaying.set(false);
          vp.set(start);
          zoomSV.set({});
          shiftSV.set({});
        } else if (inspect) vp.set(fitAll(lim));
        else vp.set(keepViewport(vp.get(), old.times, m.times, before, lim));
      },
      model,
      marks,
      limits,
      next,
      fresh,
    );
    const shown = fresh ? next : inspect ? fitAll(limits) : (prev?.vp ?? next);
    previous.current = { model, vp: shown, width };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, dataKey]);

  useEffect(() => {
    widthSV.set(width);
    if (previous.current) previous.current.width = width;
  }, [width, widthSV]);

  // Free movement turned off: every pane back on its own data.
  useEffect(() => {
    freeSV.set(freeMove);
    if (!freeMove) shiftSV.set({});
  }, [freeMove, freeSV, shiftSV]);
  // The parent's pane heights (it changes them only between gestures).
  useEffect(() => {
    if (gapIndex.get() < 0) weightsSV.set(paneWeights ?? {});
  }, [paneWeights, weightsSV, gapIndex]);

  // The parent changed (or cleared) the reading.
  useEffect(() => {
    cross.set(selection.cross ?? -1);
    rangeA.set(selection.range?.[0] ?? -1);
    rangeB.set(selection.range?.[1] ?? -1);
    if (selection.cross === null) crossMode.set(false);
  }, [selection.cross, selection.range, cross, rangeA, rangeB, crossMode]);

  // The parent's drawings, tool and selection (it changes them only between gestures).
  useEffect(() => {
    if (editMode.get() === 0) drawingsSV.set(drawings ?? []);
  }, [drawings, drawingsSV, editMode]);
  useEffect(() => {
    selectedSV.set(selectedDrawing ?? '');
    toolSV.set(tool ?? '');
    magnetSV.set(magnet);
    colorSV.set(drawingColor);
  }, [selectedDrawing, tool, magnet, drawingColor, selectedSV, toolSV, magnetSV, colorSV]);

  // Momentum after a fling.
  useAnimatedReaction(
    () => decayFrom.get(),
    (from) => {
      if (!decaying.get()) return;
      const v = vp.get();
      vp.set(clampViewport({ from, to: from + (v.to - v.from) }, limitsSV.get()));
    },
  );

  // Gesture worklets call back into JavaScript; they read the latest props from here.
  const latest = useRef({
    model,
    width,
    onSelection,
    onMarkers,
    onLine,
    onPaneWeights,
    onDrawingSelect,
    onDrawingCommit,
    onViewport,
    onLastTag,
  });
  useEffect(() => {
    latest.current = {
      model,
      width,
      onSelection,
      onMarkers,
      onLine,
      onPaneWeights,
      onDrawingSelect,
      onDrawingCommit,
      onViewport,
      onLastTag,
    };
  });

  // Tell the parent where the window is: at most every 100 ms, and always the last one (a new
  // series right after another must not leave the parent reading the old window).
  const vpNotice = useRef<{ at: number; pending: Viewport | null; timer: number | null }>({
    at: 0,
    pending: null,
    timer: null,
  });
  const noticeViewport = (v: Viewport) => {
    const n = vpNotice.current;
    n.pending = v;
    const wait = 100 - (Date.now() - n.at);
    const send = () => {
      n.timer = null;
      const p = n.pending;
      n.pending = null;
      if (!p) return;
      n.at = Date.now();
      latest.current.onViewport?.(p);
    };
    if (wait <= 0) send();
    else if (n.timer === null) n.timer = setTimeout(send, wait) as unknown as number;
  };
  useEffect(() => {
    const n = vpNotice.current;
    return () => {
      if (n.timer !== null) clearTimeout(n.timer);
    };
  }, []);
  const reportsViewport = !!onViewport;
  useAnimatedReaction(
    () => vp.get(),
    (v) => {
      if (reportsViewport) scheduleOnRN(noticeViewport, v);
    },
  );

  const selectDrawing = (id: string) => {
    latest.current.onDrawingSelect?.(id || null);
    haptics.selection();
  };
  const commitDrawing = (d: Drawing, created: boolean) => {
    latest.current.onDrawingCommit?.(d, created);
    haptics.selection();
  };

  const notify = (c: number, a: number, b: number) => {
    latest.current.onSelection({
      cross: c >= 0 ? c : null,
      range: a >= 0 && b >= 0 ? [a, b] : null,
    });
    if (c >= 0 || (a >= 0 && b >= 0)) haptics.selection();
  };

  const reportWeights = (w: Record<string, number>) => {
    latest.current.onPaneWeights?.(w);
  };

  const tapLine = (id: string) => {
    haptics.selection();
    latest.current.onLine?.(id);
  };
  const linesOn = !!onLine;
  const tapLast = () => {
    haptics.selection();
    latest.current.onLastTag?.();
  };
  const lastOn = !!onLastTag;

  const tapMarkers = (x: number) => {
    const { model: m, width: w, onMarkers: on } = latest.current;
    if (!on || !m.markers?.length || w <= 0) return;
    const l = layoutChart(m, w, height, options, weightsSV.get());
    const ids = markersAt(m.markers, x, vp.get(), l.panes[0], MARKER_GAP).map((mk) => mk.id);
    if (ids.length) {
      haptics.selection();
      on(ids);
    }
  };

  const plotOf = () => {
    'worklet';
    const l = layoutChart(modelSV.get(), widthSV.get(), height, options, weightsSV.get());
    return { l, plot: l.panes[0] };
  };

  /** The main pane's mapping, as the drawings need it. */
  const drawCtx = (): DrawContext => {
    'worklet';
    const { plot } = plotOf();
    const m = modelSV.get();
    const s = paneScale(
      m.panes[0],
      vp.get(),
      m.times.length,
      plot.y,
      plot.height,
      PAD_TOP,
      PAD_BOTTOM,
      m.panes[0] ? (zoomSV.get()[m.panes[0].id] ?? 1) : 1,
      m.panes[0] ? (shiftSV.get()[m.panes[0].id] ?? 0) : 0,
    );
    return { times: m.times, vp: vp.get(), plot, s };
  };

  const putDraft = (d: Drawing) => {
    'worklet';
    const list = drawingsSV.get();
    const at = list.findIndex((x) => x.id === d.id);
    drawingsSV.set(at >= 0 ? list.map((x) => (x.id === d.id ? d : x)) : [...list, d]);
    editDraft.set(d);
  };

  /** A drawing being made by a drag from `a` to `b`. */
  const shapeFromDrag = (
    kind: DrawingKind,
    a: Anchor,
    b: Anchor,
    c: DrawContext,
    id: string,
  ): Drawing => {
    'worklet';
    const base = newDrawing(kind, a, c, id, colorSV.get(), Date.now());
    if (kind === 'hline') return { ...base, points: [{ t: a.t, p: b.p }] };
    if (kind === 'trend') return { ...base, points: [a, b] };
    if (kind === 'channel') {
      // The parallel line starts a little above the base; its handle then sets the width.
      const mid = { t: (a.t + b.t) / 2, p: (a.p + b.p) / 2 };
      const y = yOfPrice(mid.p, c) - c.s.height * 0.12;
      return { ...base, points: [a, b, { t: mid.t, p: priceAtY(y, c) }] };
    }
    const end =
      indexOfTime(c.times, b.t) > indexOfTime(c.times, a.t) ? b.t : timeAfter(c.times, a.t, 1);
    return { ...base, points: [a, { t: end, p: a.p }] };
  };

  const newId = () => {
    'worklet';
    return `d${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
  };

  /** A labelled line of the main pane near a point: on its tag (the value axis) or itself. */
  const lineAt = (x: number, y: number): string => {
    'worklet';
    const pane = modelSV.get().panes[0];
    if (!pane?.lines?.length) return '';
    const c = drawCtx();
    const onAxis = x >= c.plot.x + c.plot.width;
    for (const l of pane.lines) {
      if (!l.label) continue;
      const ly = yOf(l.value, c.s);
      if (Math.abs(ly - y) <= (onAxis ? 13 : 8)) return l.id;
    }
    return '';
  };

  /** Whether a point is on the last value's tag (or the note under it) on the value axis. */
  const onLastValue = (x: number, y: number): boolean => {
    'worklet';
    const pane = modelSV.get().panes[0];
    const series = pane?.series[0];
    if (!pane?.lastValue || !series) return false;
    const c = drawCtx();
    if (x < c.plot.x + c.plot.width) return false;
    const values = seriesValues(series);
    let i = values.length - 1;
    while (i >= 0 && !Number.isFinite(values[i])) i--;
    if (i < 0) return false;
    const top = c.plot.y + 8;
    const tag = Math.max(top, Math.min(c.plot.y + c.plot.height - 8, yOf(values[i], c.s)));
    return Math.abs(tag - y) <= (noteSV.get() ? 28 : 14);
  };

  /** The axis under a point: 1 with the pane's id for a value axis, 2 for the time axis. */
  const axisAt = (x: number, y: number): [number, string] => {
    'worklet';
    const { l } = plotOf();
    const m = modelSV.get();
    const right = l.plotX + l.plotWidth;
    if (y >= l.markerY) return [2, ''];
    if (x < right) return [0, ''];
    for (let k = 0; k < l.panes.length; k++) {
      const p = l.panes[k];
      if (y >= p.y - 5 && y <= p.y + p.height + 5 && m.panes[k]) return [1, m.panes[k].id];
    }
    return [0, ''];
  };

  const setCross = (x: number) => {
    'worklet';
    const { plot } = plotOf();
    const i = nearestIndex(x, vp.get(), plot, limitsSV.get().count);
    if (i !== cross.get() || rangeA.get() >= 0) {
      cross.set(i);
      rangeA.set(-1);
      rangeB.set(-1);
      scheduleOnRN(notify, i, -1, -1);
    }
  };

  const setRange = (xa: number, xb: number) => {
    'worklet';
    const { plot } = plotOf();
    const n = limitsSV.get().count;
    const a = nearestIndex(xa, vp.get(), plot, n);
    const b = nearestIndex(xb, vp.get(), plot, n);
    if (a !== rangeA.get() || b !== rangeB.get() || cross.get() >= 0) {
      rangeA.set(a);
      rangeB.set(b);
      cross.set(-1);
      scheduleOnRN(notify, -1, a, b);
    }
  };

  const clear = () => {
    'worklet';
    crossMode.set(false);
    if (cross.get() < 0 && rangeA.get() < 0) return false;
    cross.set(-1);
    rangeA.set(-1);
    rangeB.set(-1);
    scheduleOnRN(notify, -1, -1, -1);
    return true;
  };

  // ── Inspect: read and measure ──
  const inspectPan = usePanGesture({
    enabled: mode === 'inspect',
    activeOffsetX: [-4, 4],
    failOffsetY: [-14, 14],
    maxPointers: 2,
    onActivate: () => {
      'worklet';
      gestureOn.set(true);
    },
    onTouchesMove: (e) => {
      'worklet';
      if (!gestureOn.get()) return;
      const t = e.allTouches;
      if (t.length >= 2) setRange(t[0].x, t[1].x);
      else if (t.length === 1) setCross(t[0].x);
    },
    onFinalize: () => {
      'worklet';
      gestureOn.set(false);
    },
  });

  const inspectTap = useTapGesture({
    enabled: mode === 'inspect',
    maxDistance: 10,
    onActivate: (e) => {
      'worklet';
      const { l } = plotOf();
      if (l.markerY > 0 && e.y >= l.markerY && e.y < l.timeY && modelSV.get().markers?.length) {
        scheduleOnRN(tapMarkers, e.x);
        return;
      }
      if (clear()) return;
      setCross(e.x);
    },
  });

  // ── Navigate: move, zoom, crosshair, ruler ──
  const navPan = usePanGesture({
    enabled: mode === 'navigate',
    maxPointers: 1,
    minDistance: 4,
    onBegin: (e) => {
      'worklet';
      cancelAnimation(decayFrom);
      decaying.set(false);
      panStart.set(vp.get());
      editMode.set(0);
      editDraft.set(null);
      axisMode.set(0);
      movePane.set('');
      gapIndex.set(-1);
      // The gap between two panes: its border moves with the finger.
      const gap = e.x < plotOf().plot.x + plotOf().plot.width ? gapAt(plotOf().l, e.y) : -1;
      if (gap >= 0) {
        axisMode.set(3);
        gapIndex.set(gap);
        gapStart.set({ ...weightsSV.get() });
        return;
      }
      const [axis, paneId] = axisAt(e.x, e.y);
      if (axis !== 0) {
        axisMode.set(axis);
        axisPane.set(paneId);
        axisStart.set(axis === 1 ? (zoomSV.get()[paneId] ?? 1) : 1);
        return;
      }
      if (drawingsOn) {
        const c = drawCtx();
        if (toolSV.get() !== '') {
          // A new drawing: it appears once the finger moves (a tap is handled by the tap).
          editAnchor.set(anchorAt(e.x, e.y, c, pricesOf(modelSV.get()), magnetSV.get()));
          editMode.set(3);
          return;
        }
        const hit = hitTest(drawingsSV.get(), selectedSV.get(), e.x, e.y, c);
        if (hit && hit.id === selectedSV.get()) {
          const d = drawingsSV.get().find((x) => x.id === hit.id) ?? null;
          editStart.set(d);
          editHandle.set(hit.handle);
          editMode.set(hit.handle >= 0 ? 1 : 2);
          return;
        }
      }
      if (ruler && !crossMode.get()) {
        const { plot } = plotOf();
        const i = nearestIndex(e.x, vp.get(), plot, limitsSV.get().count);
        rangeA.set(i);
        rangeB.set(i);
        cross.set(-1);
        return;
      }
      // Free movement: the pane under the finger also follows it up and down.
      if (freeSV.get()) {
        const { l } = plotOf();
        const m = modelSV.get();
        for (let k = 0; k < l.panes.length; k++) {
          const r = l.panes[k];
          if (e.y >= r.y && e.y <= r.y + r.height && m.panes[k]) {
            movePane.set(m.panes[k].id);
            moveHeight.set(Math.max(1, r.height));
            shiftStart.set(shiftSV.get()[m.panes[k].id] ?? 0);
          }
        }
      }
    },
    onUpdate: (e) => {
      'worklet';
      const axis = axisMode.get();
      if (axis === 3) {
        // The layout as it was when the finger landed, so the border follows the finger.
        const m = modelSV.get();
        const base = layoutChart(m, widthSV.get(), height, options, gapStart.get());
        weightsSV.set(dragGap(m, base, gapStart.get(), gapIndex.get(), e.translationY));
        return;
      }
      if (axis === 1) {
        // Up stretches (a smaller range), down squeezes.
        const z = Math.max(0.08, Math.min(12, axisStart.get() * Math.exp(e.translationY / 160)));
        zoomSV.set({ ...zoomSV.get(), [axisPane.get()]: z });
        return;
      }
      if (axis === 2) {
        // Right fits more bars in, left spreads them apart; the right edge stays put.
        const { plot } = plotOf();
        vp.set(
          zoomAt(
            panStart.get(),
            plot.x + plot.width,
            axisDragFactor(e.translationX),
            plot,
            limitsSV.get(),
          ),
        );
        return;
      }
      const edit = editMode.get();
      if (edit !== 0) {
        const c = drawCtx();
        const at = anchorAt(e.x, e.y, c, pricesOf(modelSV.get()), magnetSV.get());
        if (edit === 3) {
          const kind = toolSV.get() as DrawingKind;
          const id = editDraft.get()?.id ?? newId();
          const d = shapeFromDrag(kind, editAnchor.get(), at, c, id);
          if (!editDraft.get()) {
            selectedSV.set(id);
            editHandle.set(kind === 'hline' ? 0 : 1);
          }
          putDraft(d);
          return;
        }
        const start = editStart.get();
        if (!start) return;
        putDraft(
          edit === 1
            ? withHandle(start, editHandle.get(), at)
            : moved(start, start, e.translationX, e.translationY, c),
        );
        return;
      }
      if (crossMode.get()) {
        setCross(e.x);
        return;
      }
      if (ruler) {
        const { plot } = plotOf();
        const b = nearestIndex(e.x, vp.get(), plot, limitsSV.get().count);
        if (b !== rangeB.get()) {
          rangeB.set(b);
          scheduleOnRN(notify, -1, rangeA.get(), b);
        }
        return;
      }
      const { plot } = plotOf();
      vp.set(panBy(panStart.get(), e.translationX, plot, limitsSV.get()));
      const id = movePane.get();
      if (id !== '') {
        // Down shows higher values: the line follows the finger down.
        shiftSV.set({
          ...shiftSV.get(),
          [id]: shiftStart.get() + e.translationY / moveHeight.get(),
        });
      }
    },
    onDeactivate: (e) => {
      'worklet';
      // A drawing being shaped (or an axis) has no momentum; the finalize below saves it.
      if (editMode.get() !== 0 || axisMode.get() !== 0) return;
      if (crossMode.get() || ruler) return;
      const { plot } = plotOf();
      const v = vp.get();
      const span = v.to - v.from;
      const lim = limitsSV.get();
      const lo = 0 - lim.edge;
      const hi = lim.count - 1 + Math.max(lim.edge, lim.rightRoom) - span;
      if (hi <= lo) return;
      decaying.set(true);
      decayFrom.set(v.from);
      decayFrom.set(
        withDecay(
          {
            velocity: (-e.velocityX * span) / (plot.width || 1),
            deceleration: 0.996,
            clamp: [lo, hi],
          },
          () => {
            decaying.set(false);
          },
        ),
      );
    },
    onFinalize: () => {
      'worklet';
      if (axisMode.get() === 3) {
        gapIndex.set(-1);
        scheduleOnRN(reportWeights, weightsSV.get());
      }
      axisMode.set(0);
      movePane.set('');
      // Save what the finger shaped. A touch that never became a drag leaves nothing (the
      // tap handles it).
      const edit = editMode.get();
      if (edit === 0) return;
      const d = editDraft.get();
      editMode.set(0);
      editHandle.set(-1);
      editDraft.set(null);
      if (d) scheduleOnRN(commitDrawing, d, edit === 3);
    },
  });

  const navPinch = usePinchGesture({
    enabled: mode === 'navigate',
    onBegin: () => {
      'worklet';
      cancelAnimation(decayFrom);
      decaying.set(false);
      panStart.set(vp.get());
    },
    onUpdate: (e) => {
      'worklet';
      const { plot } = plotOf();
      vp.set(zoomAt(panStart.get(), e.focalX, e.scale, plot, limitsSV.get()));
    },
  });

  const navLongPress = useLongPressGesture({
    enabled: mode === 'navigate',
    minDuration: 280,
    maxDistance: 12,
    onActivate: (e) => {
      'worklet';
      // A finger held on a drawing (or with a tool) is about to shape it, not to read; one on
      // an axis is about to drag it.
      if (editMode.get() !== 0 || axisAt(e.x, e.y)[0] !== 0) return;
      if (gapAt(plotOf().l, e.y) >= 0) return;
      crossMode.set(true);
      setCross(e.x);
    },
  });

  const navTap = useTapGesture({
    enabled: mode === 'navigate',
    maxDistance: 10,
    onActivate: (e) => {
      'worklet';
      const { l } = plotOf();
      if (l.markerY > 0 && e.y >= l.markerY && e.y < l.timeY && modelSV.get().markers?.length) {
        scheduleOnRN(tapMarkers, e.x);
        return;
      }
      // The last price's tag: its countdown on and off.
      if (lastOn && toolSV.get() === '' && onLastValue(e.x, e.y)) {
        scheduleOnRN(tapLast);
        return;
      }
      // The cost line's tag on the axis (or the line, with no tool in hand).
      if (linesOn && toolSV.get() === '') {
        const onAxis = e.x >= plotOf().plot.x + plotOf().plot.width;
        const id = lineAt(e.x, e.y);
        const onDrawing =
          drawingsOn && !!hitTest(drawingsSV.get(), selectedSV.get(), e.x, e.y, drawCtx());
        if (id !== '' && (onAxis || !onDrawing)) {
          scheduleOnRN(tapLine, id);
          return;
        }
      }
      if (drawingsOn) {
        const c = drawCtx();
        const kind = toolSV.get();
        if (kind !== '') {
          const at = anchorAt(e.x, e.y, c, pricesOf(modelSV.get()), magnetSV.get());
          const d = newDrawing(kind as DrawingKind, at, c, newId(), colorSV.get(), Date.now());
          drawingsSV.set([...drawingsSV.get(), d]);
          selectedSV.set(d.id);
          scheduleOnRN(commitDrawing, d, true);
          return;
        }
        const hit = hitTest(drawingsSV.get(), selectedSV.get(), e.x, e.y, c);
        if (hit) {
          if (hit.id !== selectedSV.get()) {
            selectedSV.set(hit.id);
            scheduleOnRN(selectDrawing, hit.id);
          }
          return;
        }
        if (selectedSV.get() !== '') {
          selectedSV.set('');
          scheduleOnRN(selectDrawing, '');
          return;
        }
      }
      clear();
    },
  });

  const navDoubleTap = useTapGesture({
    enabled: mode === 'navigate',
    numberOfTaps: 2,
    onActivate: (e) => {
      'worklet';
      // On a value axis: that pane's automatic scale back. Elsewhere: everything in view.
      const [axis, paneId] = axisAt(e.x, e.y);
      if (axis === 1) {
        const next = { ...zoomSV.get() };
        delete next[paneId];
        zoomSV.set(next);
        const moved = { ...shiftSV.get() };
        delete moved[paneId];
        shiftSV.set(moved);
        return;
      }
      cancelAnimation(decayFrom);
      decaying.set(false);
      vp.set(fitAll(limitsSV.get()));
      zoomSV.set({});
      shiftSV.set({});
    },
  });

  const taps = useExclusiveGestures(navDoubleTap, navTap, inspectTap);
  const gesture = useSimultaneousGestures(inspectPan, navPan, navPinch, navLongPress, taps);

  const hairline = 1 / Math.max(1, PixelRatio.get());
  const picture = useDerivedValue(() => {
    const w = widthSV.get();
    return createPicture(
      (canvas) => {
        if (!font || !bold || w <= 0) return;
        const m = modelSV.get();
        const t = morphT.get();
        drawChart(canvas, {
          model: m,
          marks: marksSV.get(),
          layout: layoutChart(m, w, height, options, weightsSV.get()),
          vp: vp.get(),
          cross: cross.get(),
          rangeA: rangeA.get(),
          rangeB: rangeB.get(),
          morph: t < 1 ? { t, xn: morphXn.get(), y: morphY.get() } : null,
          theme,
          font,
          bold,
          padTop: PAD_TOP,
          padBottom: PAD_BOTTOM,
          highWord,
          lowWord,
          verticalGrid,
          hairline,
          zoom: zoomSV.get(),
          shift: shiftSV.get(),
          note: noteSV.get(),
          grips: mode === 'navigate' && modelSV.get().panes.length > 1,
          drawings: drawingsOn
            ? {
                drawings: drawingsSV.get(),
                selected: selectedSV.get(),
                handle: editMode.get() === 1 || editMode.get() === 3 ? editHandle.get() : -1,
                moving: editMode.get() === 2,
                crossLabels: marksSV.get().cross,
                hideAmounts,
              }
            : undefined,
        });
      },
      { width: Math.max(1, w), height },
    );
  });

  return (
    <GestureDetector gesture={gesture}>
      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
        style={{ height }}
        accessible
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        accessibilityHint={accessibilityHint}>
        {width > 0 ? (
          <Canvas style={{ width, height }}>
            <Picture picture={picture} />
          </Canvas>
        ) : null}
      </View>
    </GestureDetector>
  );
}
