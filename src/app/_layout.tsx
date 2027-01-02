// One by one: the package's index would bundle all eighteen files.
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { Inter_800ExtraBold } from '@expo-google-fonts/inter/800ExtraBold';
import { useFonts } from '@expo-google-fonts/inter/useFonts';
import { router, Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { DatabaseZap } from 'lucide-react-native';
import { useEffect } from 'react';
import { AppState, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppLock } from '@/components/AppLock';
import { FirstRun } from '@/components/FirstRun';
import { lastOpenReport } from '@/data/db/openReport';
import { onNoteTap, prepareNotifications } from '@/notify/notifier';
import { useAlerts } from '@/state/alerts';
import { autoBackupNow } from '@/state/backup';
import { useMarketStore } from '@/state/market';
import { useNewsStore } from '@/state/news';
import { usePortfolioStore } from '@/state/portfolio';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { space } from '@/theme/tokens';
import { Button, EmptyState, toast, ToastHost } from '@/ui';
import { startWidgetSync } from '@/widget/sync';

SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    Inter_800ExtraBold,
  });
  const fontsReady = fontsLoaded || !!fontError;
  const dataStatus = usePortfolioStore((s) => s.status);
  const init = usePortfolioStore((s) => s.init);
  // The home screen widgets follow what the app shows, from the start.
  useEffect(() => startWidgetSync(), []);

  const ready = fontsReady && (dataStatus === 'ready' || dataStatus === 'error');

  useEffect(() => {
    init();
  }, [init]);

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => {});
  }, [ready]);

  // Market data starts once the stored figures are on screen.
  const startMarket = useMarketStore((s) => s.start);
  const startNews = useNewsStore((s) => s.start);
  const startAlerts = useAlerts((s) => s.start);
  useEffect(() => {
    if (dataStatus !== 'ready') return;
    startMarket();
    startNews();
    prepareNotifications();
    startAlerts();
    // The weekly backup file on the phone, when due: now and whenever the app comes back.
    const backup = () => void autoBackupNow().catch(() => undefined);
    backup();
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') backup();
    });
    if (lastOpenReport()?.state === 'unreadable') {
      toast.show({
        message: 'Önceki kayıtlar okunamadı. Telefondaki yedekten geri yükleyebilirsin.',
        tone: 'danger',
        actionLabel: 'YEDEKLER',
        onAction: () => router.push('/ayarlar/veri'),
      });
    }
    // A tapped notification opens its asset, the news or the portfolio.
    const offTap = onNoteTap((url) => router.push(url as never));
    return () => {
      appState.remove();
      offTap();
    };
  }, [dataStatus, startMarket, startNews, startAlerts]);

  if (!ready) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* The keyboard's height on the UI thread, in screens and in sheets (their own windows). */}
      <KeyboardProvider>
        <SafeAreaProvider>
          <ThemeProvider>
            {dataStatus === 'error' ? <DataError /> : <RootStack />}
            <ToastHost />
            {dataStatus === 'ready' ? <FirstRun /> : null}
            <AppLock />
          </ThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

function RootStack() {
  const { colors } = useTheme();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.bg },
        animation: 'slide_from_right',
      }}
    />
  );
}

function DataError() {
  const { colors } = useTheme();
  const error = usePortfolioStore((s) => s.error);
  const reload = usePortfolioStore((s) => s.reload);
  return (
    <View
      style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center', padding: space.xl }}>
      <EmptyState
        icon={DatabaseZap}
        title="Veriler açılamadı"
        message={`Kayıtların güvende; sadece okunamadı. Tekrar dene, sorun sürerse uygulamayı yeniden başlat.\n\n${error ?? ''}`}
      />
      <Button label="Tekrar dene" onPress={() => reload()} />
    </View>
  );
}
