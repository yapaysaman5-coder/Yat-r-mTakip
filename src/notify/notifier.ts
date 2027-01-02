import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { getDatabase } from '@/data/database';
import { getMarketRouter, usesMockPrices } from '@/data/market';
import { createHttp } from '@/data/market/http';
import type { NewsSourceId } from '@/data/news/types';
import { getNotifyState, loadAlerts, setNotifyState } from '@/data/repo/alerts';
import {
  checkNotifications,
  wantsChecks,
  type Note,
  type NotifyPrefs,
} from '@/data/service/alerts';
import { refreshQuotes } from '@/data/service/market';
import { scanFailed, scanNews } from '@/data/service/news';
import { currentEngine } from '@/state/portfolio';
import { amountsArePrivate, useSettings } from '@/state/settings';
import { updateWidgets } from '@/widget/sync';

/**
 * The phone side of the alarms (docs/01 §6.20, docs/03 §7.4):
 * - notifications go out on three Android channels (alarms, the day's summary, KAP),
 * - while the app is closed, Android runs `CHECK_TASK` about every 15 minutes (WorkManager; it
 *   may wait longer to save battery, so alarms are approximate),
 * - while the app is open, the checks run after the price updates (see `state/alerts.ts`).
 * The web preview has none of this.
 */
export const CHECK_TASK = 'yatirim-takip-alarm-check';
const native = Platform.OS !== 'web';

/** KAP is read in the background at most this often, and only in the day (07:00–23:00). */
const KAP_SCAN_MS = 30 * 60_000;
const KAP_SCAN_KEY = 'kap_scan';
/** The last KAP scan that reached the source: the next one reads from that day on. */
const KAP_READ_KEY = 'kap_read';
const LAST_CHECK_KEY = 'last_check';
const NOT_KAP: NewsSourceId[] = [
  'bloomberght',
  'aa',
  'cointelegraphtr',
  'yahoo',
  'coindesk',
  'cointelegraph',
  'decrypt',
];

export function notifyPrefs(): NotifyPrefs {
  const s = useSettings.getState();
  return {
    kap: s.notifyKap,
    kapRoutine: s.newsRoutine,
    summary: s.notifySummary,
    summaryAt: s.notifySummaryAt,
    portfolioId: s.activePortfolioId,
    // With the lock on (or amounts hidden on start) a notification shows no amounts either:
    // it is read on the lock screen. Same rule as the widget.
    privacy: amountsArePrivate(s),
  };
}

let prepared = false;

/** Channels and how a note shows while the app is open. Called once at start. */
export function prepareNotifications(): void {
  if (!native || prepared) return;
  prepared = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  if (Platform.OS === 'android') {
    void Notifications.setNotificationChannelAsync('alarm', {
      name: 'Fiyat alarmları',
      description: 'Fiyat seviyesi, günlük hareket ve portföy alarmları',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 180, 120, 180],
    });
    void Notifications.setNotificationChannelAsync('summary', {
      name: 'Günün özeti',
      importance: AndroidImportance.DEFAULT,
    });
    void Notifications.setNotificationChannelAsync('kap', {
      name: 'KAP bildirimleri',
      description: 'Sahip olduğun ve izlediğin hisselerin yeni KAP bildirimleri',
      importance: AndroidImportance.DEFAULT,
    });
  }
}

export type PermissionState = 'granted' | 'ask' | 'denied' | 'unsupported';

export async function notificationPermission(): Promise<PermissionState> {
  if (!native) return 'unsupported';
  const p = await Notifications.getPermissionsAsync();
  if (p.granted) return 'granted';
  return p.canAskAgain ? 'ask' : 'denied';
}

/** Asks for permission if it may (Android 13+ shows the system dialog once). */
export async function askNotificationPermission(): Promise<PermissionState> {
  if (!native) return 'unsupported';
  const now = await notificationPermission();
  if (now !== 'ask') return now;
  const p = await Notifications.requestPermissionsAsync();
  return p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'denied';
}

export async function sendNote(n: Note): Promise<void> {
  if (!native) return;
  await Notifications.scheduleNotificationAsync({
    identifier: n.id,
    content: { title: n.title, body: n.body, data: { url: n.url } },
    trigger: Platform.OS === 'android' ? { channelId: n.channel } : null,
  });
}

let running: Promise<void> | null = null;

/** One full check: fresh prices for the alarms, KAP (now and then), then the notes. */
export function runChecks(opts: { fetch: boolean }): Promise<void> {
  // One at a time: the foreground and a background run must not send the same alarm twice.
  running ??= check(opts).finally(() => {
    running = null;
  });
  return running;
}

async function check({ fetch: fetchPrices }: { fetch: boolean }): Promise<void> {
  if (!native || usesMockPrices()) return;
  const db = await getDatabase();
  const prefs = notifyPrefs();
  const alerts = await loadAlerts(db);
  if (!wantsChecks(alerts, prefs)) return;
  if (fetchPrices && prefs.kap && useSettings.getState().newsEnabled) {
    const now = Date.now();
    const hour = new Date(now + 3 * 3_600_000).getUTCHours();
    const last = Number((await getNotifyState(db, KAP_SCAN_KEY)) ?? 0);
    if (hour >= 7 && hour < 23 && now - last >= KAP_SCAN_MS) {
      await setNotifyState(db, KAP_SCAN_KEY, String(now));
      const disabled = new Set<NewsSourceId>([...NOT_KAP, ...useSettings.getState().newsDisabled]);
      const read = Number((await getNotifyState(db, KAP_READ_KEY)) ?? 0);
      const report = await scanNews(db, createHttp(fetch, 20_000), {
        disabled,
        lastScan: read || null,
      }).catch(() => null);
      if (report && !scanFailed(report)) await setNotifyState(db, KAP_READ_KEY, String(now));
    }
  }
  const router = getMarketRouter();
  await checkNotifications(db, prefs, {
    engine: currentEngine(),
    depositRate: useSettings.getState().depositRate,
    refresh: fetchPrices
      ? async (instruments) => {
          await refreshQuotes(db, router, instruments);
        }
      : undefined,
    send: sendNote,
    canNotify: (await notificationPermission()) === 'granted',
  });
}

if (native) {
  // Defined at load (also in a headless start), before Android asks for it.
  TaskManager.defineTask(CHECK_TASK, async () => {
    try {
      await runChecks({ fetch: true });
      await setNotifyState(await getDatabase(), LAST_CHECK_KEY, String(Date.now()));
      // The check fetched fresh prices: the home screen widgets may as well show them.
      await updateWidgets();
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch (e) {
      console.warn('alarm check failed', e);
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

/** When Android last ran the check with the app closed (null: not yet). */
export async function lastBackgroundCheck(): Promise<number | null> {
  if (!native) return null;
  const v = Number(await getNotifyState(await getDatabase(), LAST_CHECK_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

/** Registers the background check while something is switched on; removes it otherwise. */
export async function syncBackgroundCheck(on: boolean): Promise<void> {
  if (!native) return;
  try {
    const registered = await TaskManager.isTaskRegisteredAsync(CHECK_TASK);
    if (on && !registered) {
      await BackgroundTask.registerTaskAsync(CHECK_TASK, { minimumInterval: 15 });
    } else if (!on && registered) {
      await BackgroundTask.unregisterTaskAsync(CHECK_TASK);
    }
  } catch (e) {
    console.warn('background check registration failed', e);
  }
}

/** Opens the screen a tapped note points at (also the note that started the app). */
export function onNoteTap(open: (url: string) => void): () => void {
  if (!native) return () => undefined;
  const take = (r: Notifications.NotificationResponse | null) => {
    const url = r?.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) open(url);
  };
  take(Notifications.getLastNotificationResponse());
  const sub = Notifications.addNotificationResponseReceivedListener(take);
  return () => sub.remove();
}
