import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ConsentScreen } from '@/components/consent/ConsentScreen';
import { FeedbackHandle } from '@/components/feedback/FeedbackHandle';
import { StoreUpdateBanner } from '@/components/StoreUpdateBanner';
import { UpdateBanner, useUpdateGate } from '@/components/UpdateGate';
import { BackgroundRemoverHost } from '@/services/background/BackgroundRemoverHost';
import { WARDROBE_TYPES } from '@/domain/types';
import { loadDemoWardrobe } from '@/services/demo';
import { isStudioAvailable } from '@/services/studio';
import { resumePriceLookups } from '@/services/pricing/newPrice';
import { resumeFits } from '@/services/studio/fit';
import { startMetricsWatch } from '@/services/metrics';
import { initReminders, syncReminders } from '@/services/reminders';
import { resumeStudioQueue } from '@/services/studio/queue';
import { initCrashReporting, wrapRoot } from '@/services/crash';
import { initAccount, useAccount } from '@/store/account';
import { useNeedsConsent } from '@/store/consent';
import { startBackupSync } from '@/services/backup/sync';
import { startFamilySync } from '@/services/family';
import { startFriendsSync } from '@/services/friends';
import { startHouseholdSync } from '@/services/household';
import { watchShopInbox } from '@/services/shop/inbox';
import { useSettings } from '@/store/settings';
import { useTrips } from '@/store/trips';
import { useWardrobe } from '@/store/wardrobe';
import { forSaleCount } from '@/domain/rotation';
import { colors, FONT_ASSETS } from '@/theme';

SplashScreen.preventAutoHideAsync().catch(() => undefined);
// Absturzberichte so früh wie möglich (ohne DSN bzw. natives Modul passiert nichts).
initCrashReporting();

// Web-Vorschau mit „?demo=1“ (Screenshots, Sichtprüfung): ohne Einwilligungsdialog.
const WEB_PREVIEW = Platform.OS === 'web' && typeof location !== 'undefined' && location.search.includes('demo=1');

export default wrapRoot(RootLayout);

function RootLayout() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const settingsLoaded = useSettings((s) => s.loaded);
  const update = useUpdateGate();
  const needsConsent = useNeedsConsent() && !WEB_PREVIEW;
  // Überschriften-Schrift; bei Fehler geht es mit der Systemschrift weiter.
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const fontsReady = fontsLoaded || !!fontError;

  useEffect(() => {
    void useSettings.getState().load();
  }, []);

  // Test-/Vorschauhilfe im Web: „?demo=1“ lädt den Demo-Kleiderschrank.
  useEffect(() => {
    if (!hydrated || Platform.OS !== 'web' || typeof location === 'undefined') return;
    if (location.search.includes('demo=1') && useWardrobe.getState().garments.length === 0) {
      // „&type=men|women|individual“ wählt den Schranktyp für die Vorschau.
      const type = new URLSearchParams(location.search).get('type');
      const wardrobeType = WARDROBE_TYPES.find((t) => t === type) ?? 'individual';
      if (!useWardrobe.getState().profile.wardrobeType) useWardrobe.getState().setProfile({ wardrobeType });
      void loadDemoWardrobe();
    }
  }, [hydrated]);

  // Konto (Backend): anlegen bzw. prüfen, Schrank abgleichen, Abo-Stand laden.
  useEffect(() => {
    if (!hydrated) return;
    const garments = useWardrobe.getState().garments;
    void initAccount(
      garments.map((g) => g.id),
      forSaleCount(garments),
    );
  }, [hydrated]);

  // Cloud-Sicherung: sobald Schrank und Reisen geladen sind (ohne Backend passiert nichts).
  const tripsHydrated = useTrips((s) => s.hydrated);
  useEffect(() => {
    if (hydrated && tripsHydrated) startBackupSync();
  }, [hydrated, tripsHydrated]);

  // Kennzahlen (anonym): Meilensteine aus Schrank und Reisen ableiten und gesammelte Schritte senden.
  useEffect(() => {
    if (hydrated && tripsHydrated) startMetricsWatch();
  }, [hydrated, tripsHydrated]);

  // Haushalt (Partner): Stand holen und den geteilten Schrank aktuell halten.
  useEffect(() => {
    if (hydrated) {
      startHouseholdSync();
      startFamilySync();
      startFriendsSync();
    }
  }, [hydrated]);

  // Browser-Erweiterung: im Shop gesendete Teile abholen und anprobieren (beim Start und im Vordergrund).
  useEffect(() => {
    if (hydrated && settingsLoaded) watchShopInbox();
  }, [hydrated, settingsLoaded]);

  // Unterbrochene Shop-Foto-Aufträge fortsetzen, sobald Daten und Schlüssel geladen sind.
  useEffect(() => {
    if (hydrated && settingsLoaded && isStudioAvailable()) {
      resumeStudioQueue();
      // Teile ohne Ebene fürs Studio-Modell im Hintergrund anpassen.
      resumeFits();
    }
  }, [hydrated, settingsLoaded]);

  // Neupreise für Teile mit Marke im Hintergrund suchen (Wertschätzung); nach Änderungen am Schrank erneut prüfen.
  useEffect(() => {
    if (!hydrated || !settingsLoaded) return;
    resumePriceLookups();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = useWardrobe.subscribe((state, prev) => {
      // Pläne ändern die Abend-Erinnerung (geplante Abende fallen weg).
      if (state.garments === prev.garments && state.planned === prev.planned) return;
      clearTimeout(timer);
      timer = setTimeout(resumePriceLookups, 4000);
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [hydrated, settingsLoaded]);

  // Benachrichtigungen: Antippen auswerten und die geplanten Meldungen an den Schrank anpassen.
  useEffect(() => {
    if (!hydrated) return;
    initReminders();
    void syncReminders();
    // Nach Änderungen am Schrank neu planen (gebündelt, da z. B. „Getragen“ mehrere Teile ändert).
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void syncReminders(), 3000);
    };
    const unsubscribe = useWardrobe.subscribe((state, prev) => {
      // Getragen (Serie), Kostproben und Pläne ändern die Hinweise ebenso.
      if (state.garments === prev.garments && state.wearLog === prev.wearLog && state.profile === prev.profile) return;
      later();
    });
    // Reisen und Abo-Stand (Probezeit, Jahresabo-Angebot) ändern die Hinweise.
    const unsubTrips = useTrips.subscribe((state, prev) => state.trips !== prev.trips && later());
    const unsubAccount = useAccount.subscribe((state, prev) => state.status !== prev.status && later());
    return () => {
      clearTimeout(timer);
      unsubscribe();
      unsubTrips();
      unsubAccount();
    };
  }, [hydrated]);

  useEffect(() => {
    // Der Startbildschirm bleibt stehen, bis feststeht, ob direkt eine neuere Version geladen wird.
    if (hydrated && settingsLoaded && fontsReady && update.startupDone) SplashScreen.hideAsync().catch(() => undefined);
  }, [hydrated, settingsLoaded, fontsReady, update.startupDone]);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="add" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="garment/[id]" />
          <Stack.Screen name="shelf" />
          <Stack.Screen name="gap/[id]" />
          <Stack.Screen name="plans" />
          <Stack.Screen name="shop/index" />
          <Stack.Screen name="shop/[id]" />
          <Stack.Screen name="market/index" />
          <Stack.Screen name="market/[id]" />
          <Stack.Screen name="market/sell" />
          <Stack.Screen name="market/mine" />
          <Stack.Screen name="market/order/[id]" />
          <Stack.Screen name="poll/index" />
          <Stack.Screen name="poll/new" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="poll/[id]" />
          <Stack.Screen name="friends/index" />
          <Stack.Screen name="friends/new" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="friends/ask/[id]" />
          <Stack.Screen name="friends/invite" />
          <Stack.Screen name="friends/join" />
          <Stack.Screen name="friends/group/[id]" />
          <Stack.Screen name="friends/group/edit" />
          <Stack.Screen name="household/index" />
          <Stack.Screen name="household/outfit" />
          <Stack.Screen name="household/wardrobe" />
          <Stack.Screen name="household/child/[id]" />
          <Stack.Screen name="household/child/edit" />
          <Stack.Screen name="household/child/item" />
          <Stack.Screen name="trip/index" />
          <Stack.Screen name="trip/new" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="trip/[id]" />
          <Stack.Screen name="occasion/[id]" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="recap/[month]" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="restore" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="chat" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="feedback" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="mail-import" />
          <Stack.Screen name="week" />
          <Stack.Screen name="style" />
          <Stack.Screen name="style-quiz" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
          <Stack.Screen name="share" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        </Stack>
        <FeedbackHandle />
        <BackgroundRemoverHost />
        {needsConsent ? <ConsentScreen /> : null}
        {needsConsent || update.ready ? null : <StoreUpdateBanner />}
        <UpdateBanner visible={update.ready} onApply={update.apply} />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
