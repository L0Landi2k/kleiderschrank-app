import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BackgroundRemoverHost } from '@/services/background/BackgroundRemoverHost';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function RootLayout() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const settingsLoaded = useSettings((s) => s.loaded);

  useEffect(() => {
    void useSettings.getState().load();
  }, []);

  useEffect(() => {
    if (hydrated && settingsLoaded) SplashScreen.hideAsync().catch(() => undefined);
  }, [hydrated, settingsLoaded]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="garment/[id]" />
        </Stack>
        <BackgroundRemoverHost />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
