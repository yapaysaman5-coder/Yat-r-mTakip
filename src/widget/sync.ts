import { AppState, Platform } from 'react-native';
import { getWidgetInfo, requestWidgetUpdate } from 'react-native-android-widget';

import { usePortfolioStore } from '@/state/portfolio';
import { useSettings } from '@/state/settings';

import { WIDGET_NAMES } from './names';
import { drawWidget, readWidget } from './source';

let queue: Promise<void> = Promise.resolve();

/**
 * Keeps the placed widgets in step while the app runs: after the figures change, and at once
 * when a choice that shows on them does (hiding amounts above all).
 */
export function updateWidgets(): Promise<void> {
  // One after the other, so that an older drawing never lands on top of a newer one.
  queue = queue.then(redraw);
  return queue;
}

async function redraw(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const placed = [];
    for (const name of WIDGET_NAMES) {
      if ((await getWidgetInfo(name)).length) placed.push(name);
    }
    if (!placed.length) return;
    const snap = await readWidget(false);
    for (const widgetName of placed) {
      await requestWidgetUpdate({ widgetName, renderWidget: (info) => drawWidget(snap, info) });
    }
  } catch (e) {
    console.warn('widget update failed', e);
  }
}

const shown = (s: ReturnType<typeof useSettings.getState>) =>
  [
    s.privacyMode,
    s.startHidden,
    s.lockEnabled,
    s.displayCurrency,
    s.activePortfolioId,
    s.themePreference,
    s.colorBlindSafe,
  ].join('|');

/** A short wait gathers the changes of one refresh into one drawing. */
const WAIT_MS = 1_500;

export function startWidgetSync(): () => void {
  if (Platform.OS !== 'android') return () => undefined;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    void updateWidgets();
  };
  const stopView = usePortfolioStore.subscribe((s, prev) => {
    if (s.view === prev.view) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, WAIT_MS);
  });
  const stopSettings = useSettings.subscribe((s, prev) => {
    if (shown(s) !== shown(prev)) flush();
  });
  // Timers may not run once the app is in the background: draw what is pending on the way out.
  const app = AppState.addEventListener('change', (state) => {
    if (state !== 'active' && timer) flush();
  });
  return () => {
    stopView();
    stopSettings();
    app.remove();
    if (timer) clearTimeout(timer);
  };
}
