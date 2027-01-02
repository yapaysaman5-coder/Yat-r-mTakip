import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/lib/storage';
import type { EngineOptions } from '@/data/engine';
import type { CandlePeriod } from '@/chart/core/candles';
import { DEFAULT_CROSSHAIR, type CrosshairPrefs } from '@/chart/core/crosshair';
import type { Drawing } from '@/chart/core/drawings';
import type { ScaleMode } from '@/chart/core/types';
import type { ChartType, IndicatorChoice } from '@/chart/models/full';
import type { ChartMode } from '@/data/view/chart';
import { DEFAULT_FEES, type FeeSettings } from '@/data/fees';
import type { Goal } from '@/data/view/goalView';
import type { InvestmentPlan } from '@/data/view/planView';
import type { NewsSourceId } from '@/data/news/types';
import type { ThemePreference } from '@/theme/types';

/** What the change badge on a holding row shows; tapping the badge cycles through these. */
export type ChangeDisplay = 'dailyPercent' | 'dailyAmount' | 'totalPercent';

const CHANGE_DISPLAY_CYCLE: ChangeDisplay[] = ['dailyPercent', 'dailyAmount', 'totalPercent'];

/** Order of the holdings list on the home screen; the sort chip cycles through these. */
export type HoldingSort = 'value' | 'dailyPercent' | 'totalPercent' | 'name';

const HOLDING_SORT_CYCLE: HoldingSort[] = ['value', 'dailyPercent', 'totalPercent', 'name'];

/** Tam ekran grafik: the last choices (one set for the portfolio, one for assets). */
export interface FullChartPrefs {
  type: ChartType;
  scale: ScaleMode;
  period: CandlePeriod;
  indicators: IndicatorChoice[];
  /** Benchmarks drawn in Getiri mode. */
  compare: string[];
  /** Değer mode: the first goal's target as a line. */
  goal: boolean;
  /** An asset chart: Turkish shares, BIST 100 and BIST 30 drawn in dollars. */
  dollars?: boolean;
  /** An asset chart: the time left in the forming candle, under the last price. */
  countdown?: boolean;
}

export const DEFAULT_PORTFOLIO_CHART: FullChartPrefs = {
  type: 'line',
  scale: 'linear',
  period: 'week',
  indicators: [],
  compare: ['xu100'],
  goal: true,
};

/** Favourite indicators at first: one tap away in the chart's bottom bar. */
export const DEFAULT_CHART_FAVORITES: IndicatorChoice[] = [
  { id: 'mavilimw' },
  { id: 'sma', params: { n: 50 } },
  { id: 'sma', params: { n: 200 } },
  { id: 'rsi' },
  { id: 'macd' },
];

export const DEFAULT_ASSET_CHART: FullChartPrefs = {
  type: 'candles',
  scale: 'linear',
  period: 'day',
  indicators: [{ id: 'sma', params: { n: 50 } }],
  compare: [],
  goal: false,
};

interface SettingsState {
  themePreference: ThemePreference;
  colorBlindSafe: boolean;
  /** Hide every amount behind dots (privacy mode). */
  privacyMode: boolean;
  hapticsEnabled: boolean;
  changeDisplay: ChangeDisplay;
  holdingSort: HoldingSort;
  /** How the home card's chart reads the portfolio (Değer / K/Z / Getiri); the last choice. */
  homeChartMode: ChartMode;
  /** The home screen in lira or in dollars, each day at its own rate (§20). */
  displayCurrency: 'TRY' | 'USD';
  portfolioChart: FullChartPrefs;
  assetChart: FullChartPrefs;
  /** Yearly net deposit rate for the "Mevduat" comparison (0.4 = %40). */
  depositRate: number;
  /** "Ya Olsaydı?" in TL or in US dollars. */
  whatIfCurrency: 'TRY' | 'USD';
  /** "Ya Olsaydı?" replays money in/out (flows) or the buys and sells (trades). */
  whatIfBasis: 'flows' | 'trades';
  /** Cost basis method (Ayarlar › Hesaplama). */
  costMethod: EngineOptions['method'];
  fees: FeeSettings;
  /** Biometric / device lock (Ayarlar › Güvenlik). */
  lockEnabled: boolean;
  /** Lock after this many seconds in the background (0 = right away). */
  lockAfter: 0 | 60 | 300;
  /** Start with amounts hidden. */
  startHidden: boolean;
  /** Block screenshots and hide the app in the app switcher. */
  secureScreen: boolean;
  /** The first-run welcome was shown. */
  onboarded: boolean;
  /** Portfolio shown on the screens (null: the first one). */
  activePortfolioId: string | null;
  /** Investment plan per portfolio (Plan screen). */
  plans: Record<string, InvestmentPlan>;
  /** Goals per portfolio (Hedef planlama). */
  goals: Record<string, Goal[]>;
  /** Tam ekran grafik: the user's drawings on each asset's chart (by asset id). */
  chartDrawings: Record<string, Drawing[]>;
  /** Drawings snap to the candles' open, high, low and close. */
  drawingMagnet: boolean;
  /** Indicators starred by the user (with their parameters), shared by every chart. */
  chartFavorites: IndicatorChoice[];
  /** The full-screen chart's bottom bar is open (false: folded to one slim row). */
  chartDockOpen: boolean;
  /** The full-screen chart's crosshair look (Grafik ayarları). */
  chartCrosshair: CrosshairPrefs;
  /** The full-screen chart's top reading is open (false: name, price and change only). */
  chartInfoOpen: boolean;
  /** Full-screen chart: one finger moves every pane up and down too (false: sideways only). */
  chartFreeMove: boolean;
  /** Full-screen chart: pane heights set by dragging the gaps, by pane id ("main", "rsi:14"). */
  chartPaneWeights: Record<string, number>;
  /** Analiz › Performans: the lines compared with the portfolio, and the panel open. */
  perfCompare: string[];
  perfPanelOpen: boolean;
  /** News about the holdings is looked for (Ayarlar › Haberler). */
  newsEnabled: boolean;
  /** News sources the person turned off. */
  newsDisabled: NewsSourceId[];
  /** News in English is read too (off: Turkish sources only). */
  newsForeign: boolean;
  /** Routine KAP filings (weekly reports, repo contracts) are listed too. */
  newsRoutine: boolean;
  /** Ayarlar › Bildirimler: new KAP filings, and the day's summary at a time (minutes). */
  notifyKap: boolean;
  notifySummary: boolean;
  notifySummaryAt: number;
  setNotifyKap: (on: boolean) => void;
  setNotifySummary: (on: boolean) => void;
  setNotifySummaryAt: (minutes: number) => void;
  /** Ayarlar › Veri: the weekly backup file on the phone (docs/01 §6.21). */
  autoBackup: boolean;
  /** When the last weekly file was written; when a backup was last shared out of the phone. */
  autoBackupAt: string | null;
  externalBackupAt: string | null;
  /** Suggested dividends the person said no to ("assetId|yyyy-mm-dd"). */
  dividendDismissed: string[];
  /** Suggested splits the person said no to ("assetId|yyyy-mm-dd"). */
  splitDismissed: string[];
  /** The reminder to keep a copy outside the phone was put off until then. */
  backupRemindAfter: string | null;
  setAutoBackup: (on: boolean) => void;
  setAutoBackupAt: (at: string | null) => void;
  setExternalBackupAt: (at: string | null) => void;
  dismissDividends: (keys: readonly string[]) => void;
  dismissSplits: (keys: readonly string[]) => void;
  setBackupRemindAfter: (at: string | null) => void;

  setThemePreference: (preference: ThemePreference) => void;
  setColorBlindSafe: (value: boolean) => void;
  togglePrivacyMode: () => void;
  setHapticsEnabled: (value: boolean) => void;
  cycleChangeDisplay: () => void;
  cycleHoldingSort: () => void;
  setHomeChartMode: (m: ChartMode) => void;
  setDisplayCurrency: (c: 'TRY' | 'USD') => void;
  setChartPrefs: (which: 'portfolioChart' | 'assetChart', p: Partial<FullChartPrefs>) => void;
  setChartFavorites: (list: IndicatorChoice[]) => void;
  setChartDockOpen: (open: boolean) => void;
  setChartCrosshair: (p: Partial<CrosshairPrefs>) => void;
  setChartInfoOpen: (open: boolean) => void;
  setChartFreeMove: (on: boolean) => void;
  setChartPaneWeights: (w: Record<string, number>) => void;
  clearChartPaneWeights: () => void;
  setPerfCompare: (keys: string[]) => void;
  setPerfPanelOpen: (open: boolean) => void;
  setDepositRate: (rate: number) => void;
  setCostMethod: (m: EngineOptions['method']) => void;
  setFees: (f: FeeSettings) => void;
  setLockEnabled: (v: boolean) => void;
  setLockAfter: (v: 0 | 60 | 300) => void;
  setStartHidden: (v: boolean) => void;
  setSecureScreen: (v: boolean) => void;
  setOnboarded: (v: boolean) => void;
  setWhatIfCurrency: (c: 'TRY' | 'USD') => void;
  setWhatIfBasis: (b: 'flows' | 'trades') => void;
  setActivePortfolioId: (id: string | null) => void;
  setPlan: (portfolioId: string, plan: InvestmentPlan | null) => void;
  setGoals: (portfolioId: string, goals: Goal[]) => void;
  setDrawings: (assetId: string, drawings: Drawing[]) => void;
  setDrawingMagnet: (v: boolean) => void;
  setNewsEnabled: (v: boolean) => void;
  toggleNewsSource: (id: NewsSourceId) => void;
  setNewsForeign: (v: boolean) => void;
  setNewsRoutine: (v: boolean) => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      themePreference: 'okyanus',
      colorBlindSafe: false,
      privacyMode: false,
      hapticsEnabled: true,
      changeDisplay: 'dailyPercent',
      holdingSort: 'value',
      homeChartMode: 'value',
      displayCurrency: 'TRY',
      portfolioChart: DEFAULT_PORTFOLIO_CHART,
      assetChart: DEFAULT_ASSET_CHART,
      depositRate: 0.4,
      whatIfCurrency: 'TRY',
      whatIfBasis: 'flows',
      costMethod: 'average',
      fees: DEFAULT_FEES,
      lockEnabled: false,
      lockAfter: 60,
      startHidden: false,
      secureScreen: false,
      onboarded: false,
      activePortfolioId: null,
      plans: {},
      goals: {},
      chartDrawings: {},
      drawingMagnet: true,
      chartFavorites: DEFAULT_CHART_FAVORITES,
      chartDockOpen: true,
      chartCrosshair: DEFAULT_CROSSHAIR,
      chartInfoOpen: true,
      chartFreeMove: false,
      chartPaneWeights: {},
      perfCompare: ['xu100', 'gold', 'usd'],
      perfPanelOpen: false,
      newsEnabled: true,
      newsDisabled: [],
      newsForeign: false,
      newsRoutine: false,
      notifyKap: false,
      notifySummary: false,
      // After BIST's close (18:00) and its closing auction.
      notifySummaryAt: 18 * 60 + 15,
      autoBackup: true,
      autoBackupAt: null,
      externalBackupAt: null,
      dividendDismissed: [],
      splitDismissed: [],
      backupRemindAfter: null,

      setThemePreference: (themePreference) => set({ themePreference }),
      setColorBlindSafe: (colorBlindSafe) => set({ colorBlindSafe }),
      togglePrivacyMode: () => set((s) => ({ privacyMode: !s.privacyMode })),
      setHapticsEnabled: (hapticsEnabled) => set({ hapticsEnabled }),
      cycleChangeDisplay: () =>
        set((s) => {
          const i = CHANGE_DISPLAY_CYCLE.indexOf(s.changeDisplay);
          return { changeDisplay: CHANGE_DISPLAY_CYCLE[(i + 1) % CHANGE_DISPLAY_CYCLE.length] };
        }),
      cycleHoldingSort: () =>
        set((s) => {
          const i = HOLDING_SORT_CYCLE.indexOf(s.holdingSort);
          return { holdingSort: HOLDING_SORT_CYCLE[(i + 1) % HOLDING_SORT_CYCLE.length] };
        }),
      setHomeChartMode: (homeChartMode) => set({ homeChartMode }),
      setDisplayCurrency: (displayCurrency) => set({ displayCurrency }),
      setChartPrefs: (which, p) => set((s) => ({ [which]: { ...s[which], ...p } })),
      setDepositRate: (depositRate) => set({ depositRate }),
      setCostMethod: (costMethod) => set({ costMethod }),
      setFees: (fees) => set({ fees }),
      setLockEnabled: (lockEnabled) => set({ lockEnabled }),
      setLockAfter: (lockAfter) => set({ lockAfter }),
      setStartHidden: (startHidden) => set({ startHidden }),
      setSecureScreen: (secureScreen) => set({ secureScreen }),
      setOnboarded: (onboarded) => set({ onboarded }),
      setWhatIfCurrency: (whatIfCurrency) => set({ whatIfCurrency }),
      setWhatIfBasis: (whatIfBasis) => set({ whatIfBasis }),
      setActivePortfolioId: (activePortfolioId) => set({ activePortfolioId }),
      setPlan: (id, plan) =>
        set((s) => {
          const plans = { ...s.plans };
          if (plan) plans[id] = plan;
          else delete plans[id];
          return { plans };
        }),
      setGoals: (id, goals) => set((s) => ({ goals: { ...s.goals, [id]: goals } })),
      setDrawings: (id, drawings) =>
        set((s) => {
          const chartDrawings = { ...s.chartDrawings };
          if (drawings.length) chartDrawings[id] = drawings;
          else delete chartDrawings[id];
          return { chartDrawings };
        }),
      setDrawingMagnet: (drawingMagnet) => set({ drawingMagnet }),
      setChartFavorites: (chartFavorites) => set({ chartFavorites }),
      setChartDockOpen: (chartDockOpen) => set({ chartDockOpen }),
      setChartCrosshair: (p) =>
        set((s) => ({ chartCrosshair: { ...DEFAULT_CROSSHAIR, ...s.chartCrosshair, ...p } })),
      setChartInfoOpen: (chartInfoOpen) => set({ chartInfoOpen }),
      setChartFreeMove: (chartFreeMove) => set({ chartFreeMove }),
      setChartPaneWeights: (w) =>
        set((s) => ({ chartPaneWeights: { ...s.chartPaneWeights, ...w } })),
      clearChartPaneWeights: () => set({ chartPaneWeights: {} }),
      setPerfCompare: (perfCompare) => set({ perfCompare }),
      setPerfPanelOpen: (perfPanelOpen) => set({ perfPanelOpen }),
      setNewsEnabled: (newsEnabled) => set({ newsEnabled }),
      toggleNewsSource: (id) =>
        set((s) => ({
          newsDisabled: s.newsDisabled.includes(id)
            ? s.newsDisabled.filter((x) => x !== id)
            : [...s.newsDisabled, id],
        })),
      setNewsRoutine: (newsRoutine) => set({ newsRoutine }),
      setNewsForeign: (newsForeign) => set({ newsForeign }),
      setNotifyKap: (notifyKap) => set({ notifyKap }),
      setNotifySummary: (notifySummary) => set({ notifySummary }),
      setNotifySummaryAt: (notifySummaryAt) => set({ notifySummaryAt }),
      setAutoBackup: (autoBackup) => set({ autoBackup }),
      setAutoBackupAt: (autoBackupAt) => set({ autoBackupAt }),
      setExternalBackupAt: (externalBackupAt) => set({ externalBackupAt }),
      dismissDividends: (keys) =>
        set((s) => ({
          dividendDismissed: [...new Set([...s.dividendDismissed, ...keys])].slice(-500),
        })),
      dismissSplits: (keys) =>
        set((s) => ({
          splitDismissed: [...new Set([...s.splitDismissed, ...keys])].slice(-500),
        })),
      setBackupRemindAfter: (backupRemindAfter) => set({ backupRemindAfter }),
    }),
    {
      name: 'settings',
      version: 1,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => ({
        themePreference: s.themePreference,
        colorBlindSafe: s.colorBlindSafe,
        privacyMode: s.privacyMode,
        hapticsEnabled: s.hapticsEnabled,
        changeDisplay: s.changeDisplay,
        holdingSort: s.holdingSort,
        homeChartMode: s.homeChartMode,
        displayCurrency: s.displayCurrency,
        portfolioChart: s.portfolioChart,
        assetChart: s.assetChart,
        depositRate: s.depositRate,
        whatIfCurrency: s.whatIfCurrency,
        whatIfBasis: s.whatIfBasis,
        costMethod: s.costMethod,
        fees: s.fees,
        lockEnabled: s.lockEnabled,
        lockAfter: s.lockAfter,
        startHidden: s.startHidden,
        secureScreen: s.secureScreen,
        onboarded: s.onboarded,
        activePortfolioId: s.activePortfolioId,
        plans: s.plans,
        goals: s.goals,
        chartDrawings: s.chartDrawings,
        drawingMagnet: s.drawingMagnet,
        chartFavorites: s.chartFavorites,
        chartDockOpen: s.chartDockOpen,
        chartCrosshair: s.chartCrosshair,
        chartInfoOpen: s.chartInfoOpen,
        chartFreeMove: s.chartFreeMove,
        chartPaneWeights: s.chartPaneWeights,
        perfCompare: s.perfCompare,
        perfPanelOpen: s.perfPanelOpen,
        newsEnabled: s.newsEnabled,
        newsDisabled: s.newsDisabled,
        newsForeign: s.newsForeign,
        newsRoutine: s.newsRoutine,
        notifyKap: s.notifyKap,
        notifySummary: s.notifySummary,
        notifySummaryAt: s.notifySummaryAt,
        autoBackup: s.autoBackup,
        autoBackupAt: s.autoBackupAt,
        externalBackupAt: s.externalBackupAt,
        dividendDismissed: s.dividendDismissed,
        splitDismissed: s.splitDismissed,
        backupRemindAfter: s.backupRemindAfter,
      }),
    },
  ),
);

/**
 * The settings a backup file carries (Ayarlar › Veri ve Yedekleme): every preference, so a
 * new install looks as the old one did. The lock, screen protection and notes about this
 * phone's own files stay behind (a test holds the list).
 */
export function settingsForBackup() {
  const s = useSettings.getState();
  return {
    themePreference: s.themePreference,
    colorBlindSafe: s.colorBlindSafe,
    privacyMode: s.privacyMode,
    hapticsEnabled: s.hapticsEnabled,
    changeDisplay: s.changeDisplay,
    costMethod: s.costMethod,
    fees: s.fees,
    depositRate: s.depositRate,
    plans: s.plans,
    goals: s.goals,
    chartDrawings: s.chartDrawings,
    dividendDismissed: s.dividendDismissed,
    splitDismissed: s.splitDismissed,
    activePortfolioId: s.activePortfolioId,
    holdingSort: s.holdingSort,
    homeChartMode: s.homeChartMode,
    displayCurrency: s.displayCurrency,
    portfolioChart: s.portfolioChart,
    assetChart: s.assetChart,
    whatIfCurrency: s.whatIfCurrency,
    whatIfBasis: s.whatIfBasis,
    drawingMagnet: s.drawingMagnet,
    chartFavorites: s.chartFavorites,
    chartDockOpen: s.chartDockOpen,
    chartCrosshair: s.chartCrosshair,
    chartInfoOpen: s.chartInfoOpen,
    chartFreeMove: s.chartFreeMove,
    chartPaneWeights: s.chartPaneWeights,
    perfCompare: s.perfCompare,
    perfPanelOpen: s.perfPanelOpen,
    newsEnabled: s.newsEnabled,
    newsDisabled: s.newsDisabled,
    newsForeign: s.newsForeign,
    newsRoutine: s.newsRoutine,
    notifyKap: s.notifyKap,
    notifySummary: s.notifySummary,
    notifySummaryAt: s.notifySummaryAt,
    autoBackup: s.autoBackup,
  };
}

/** Every setting back to its first-install value (theme, lock, plans, welcome shown…). */
export function resetSettings() {
  useSettings.setState(useSettings.getInitialState(), true);
}

/**
 * Whether amounts must stay out of places read without opening the app (widget,
 * notifications): hidden now, hidden on start, or the app is locked behind a fingerprint.
 */
export function amountsArePrivate(s: {
  privacyMode: boolean;
  startHidden: boolean;
  lockEnabled: boolean;
}): boolean {
  return s.privacyMode || s.startHidden || s.lockEnabled;
}
