import Constants from 'expo-constants';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useNow } from '@/components/backup/parts';
import { Notice, Screen, Txt } from '@/components/ui';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { backupAgeLabel } from '@/domain/backup';
import { WARDROBE_TYPE_INFO } from '@/domain/catalog';
import { waitingCount } from '@/domain/friends';
import { PLANS } from '@/domain/plans';
import { locale, t, tp } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { useFriends } from '@/services/friends';
import { useHousehold, useHouseholdAvailable } from '@/services/household';
import { useMarketEnabled } from '@/services/market';
import { usePollsEnabled } from '@/services/polls';
import { currentUpdate } from '@/services/updates';
import { useAccount, useFeature } from '@/store/account';
import { useBackup } from '@/store/backup';
import { useReminders } from '@/store/reminders';
import { isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { useWeather } from '@/store/weather';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { DevArea } from './DevArea';
import { OccasionTiles } from './OccasionTiles';
import { SettingList, SettingRow } from './parts';
import type { SettingsSection } from './SettingsScreen';
import { StyleCard } from './StyleCard';

const openSettings = (section: SettingsSection) => router.push(`/settings/${section}` as never);

/** Profil: oben der eigene Stil und die Anlässe, darunter kurze Listen. Jede Einstellung hat eine eigene Seite. */
export function ProfileScreen() {
  const backend = isBackendMode();
  const aiConfigured = isAiConfigured({ apiKey: useSettings((s) => s.apiKey) });
  const settingsLoaded = useSettings((s) => s.loaded);
  const devTools = useSettings((s) => s.devTools);
  const needsKey = !backend && settingsLoaded && !aiConfigured;
  // Kundinnen (Backend-Modus) sehen den Entwickler-Bereich nur nach Freischalten (7× auf die Version tippen).
  const showDev = !backend || devTools || __DEV__;
  return (
    <Screen background={colors.canvas}>
      <KeyboardScroll contentContainerStyle={styles.content} testID="profile-scroll">
        <View style={styles.header}>
          <Txt variant="display">{t('Profil')}</Txt>
          <Txt variant="caption">{t('Dein Stil, deine Leute, deine App')}</Txt>
        </View>
        {needsKey ? (
          <Notice icon="key-outline" text={t('Für die Foto-Erkennung fehlt noch ein API-Schlüssel. Du trägst ihn ganz unten unter „Entwicklung“ ein.')} />
        ) : null}
        <View style={styles.pad}>
          <StyleCard />
        </View>
        <OccasionTiles />
        <AboutYouList />
        <AppList />
        <Version />
        {showDev ? <DevArea autoOpen={needsKey} /> : null}
      </KeyboardScroll>
    </Screen>
  );
}

/** Schranktyp, Partner & Familie, Abo, Sicherung. */
function AboutYouList() {
  const backend = isBackendMode();
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const plan = useAccount((s) => s.status?.user.plan ?? 'free');
  const signedOut = useBackup((s) => s.signedOut);
  const market = useMarketEnabled();
  const invites = usePollsEnabled();
  return (
    <SettingList>
      <SettingRow first testID="profile-wardrobe-type-row" icon="shirt-outline" label={t('Schranktyp')} value={wardrobeType ? WARDROBE_TYPE_INFO[wardrobeType].label : t('festlegen')} onPress={() => openSettings('type')} />
      <HouseholdRow />
      <SettingRow testID="profile-plan" icon="ribbon-outline" label={t('Abo')} value={backend && !signedOut ? PLANS[plan].label : undefined} onPress={() => openSettings('plan')} />
      {backend ? <BackupRow /> : null}
      {market ? <SettingRow testID="profile-market" icon="storefront-outline" label={t('Marktplatz')} onPress={() => router.push('/market' as never)} /> : null}
      {invites ? <SettingRow testID="profile-invite" icon="gift-outline" label={t('Freundin einladen')} onPress={() => openSettings('invite')} /> : null}
    </SettingList>
  );
}

/** Nur wenn der Server die Funktion anbietet; verbunden steht hier der Name, neue Vorschläge als Zahl. */
function HouseholdRow() {
  const available = useHouseholdAvailable();
  const household = useHousehold();
  const friends = useFriends();
  // Freunde freigeschaltet: eine Seite für alle Menschen, Partner und Kinder stehen dort unter „Familie“.
  if (friends.enabled) {
    const waiting = waitingCount(friends) + (household?.newSuggestions ?? 0);
    const people = friends.friends.length;
    return <SettingRow testID="profile-friends" icon="people-outline" label={t('Freunde & Familie')} value={waiting ? t('{count} neu', { count: waiting }) : people ? String(people) : undefined} onPress={() => router.push('/friends' as never)} />;
  }
  if (!available) return null;
  const value = household?.partner
    ? household.newSuggestions
      ? tp(household.newSuggestions, '{count} neuer Vorschlag', '{count} neue Vorschläge')
      : household.partner.name
    : household
      ? t('Einladung offen')
      : t('verbinden');
  return <SettingRow testID="profile-household" icon="people-outline" label={t('Partner & Familie')} value={value} onPress={() => router.push('/household' as never)} />;
}

function BackupRow() {
  const { enabled, signedOut, pause, lastBackupAt, restore } = useBackup();
  const now = useNow();
  const value = signedOut ? t('abgemeldet') : restore || pause ? t('braucht dich') : enabled ? backupAgeLabel(lastBackupAt, now) : t('aus');
  return <SettingRow testID="profile-backup" icon="cloud-done-outline" label={t('Sicherung')} value={value} onPress={() => openSettings('backup')} />;
}

/** Fotos, Shops, Erinnerungen, Wetter, App und Daten, Hilfe. */
function AppList() {
  const backend = isBackendMode();
  const autoPhotos = useSettings((s) => s.studioAuto);
  const shops = useFeature('shopTryOn');
  const weather = useFeature('liveWeather');
  const city = useWeather((s) => s.city);
  const reminders = useReminders((s) => s.dailyNotify || s.eveningNotify || s.staleNotify);
  return (
    <SettingList>
      {backend ? <SettingRow first testID="profile-shop-photos" icon="images-outline" label={t('Shop-Fotos')} value={autoPhotos ? t('automatisch') : t('aus')} onPress={() => openSettings('photos')} /> : null}
      {backend && shops ? <SettingRow testID="profile-shops" icon="bag-handle-outline" label={t('Teile aus Shops übernehmen')} onPress={() => openSettings('shops')} /> : null}
      <SettingRow first={!backend} testID="profile-reminders" icon="notifications-outline" label={t('Erinnerungen')} value={reminders ? t('an') : t('aus')} onPress={() => openSettings('reminders')} />
      <SettingRow testID="profile-weather" icon="partly-sunny-outline" label={t('Ort fürs Wetter')} value={!weather ? t('mit Plus') : city ? city.name : t('festlegen')} onPress={() => router.push('/weather' as never)} />
      <SettingRow testID="profile-app" icon="settings-outline" label={t('Sprache, Konto, Daten')} onPress={() => openSettings('app')} />
      <SettingRow testID="profile-privacy" icon="shield-checkmark-outline" label={t('Datenschutz')} onPress={() => openSettings('privacy')} />
      <SettingRow testID="profile-help" icon="chatbubble-ellipses-outline" label={t('Hilfe und Ideen')} onPress={() => openSettings('help')} />
    </SettingList>
  );
}

/** Taps auf die Version, bis der Entwickler-Bereich erscheint. */
const DEV_TAPS = 7;

function Version() {
  const version = Constants.expoConfig?.version ?? '–';
  const { createdAt } = currentUpdate();
  const [taps, setTaps] = useState(0);
  const stand = createdAt ? createdAt.toLocaleString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  // Verborgener Einstieg für Tests: 7× auf die Version tippen schaltet „Entwicklung“ frei.
  const tap = () => {
    const next = taps + 1;
    setTaps(next);
    if (next >= DEV_TAPS && !useSettings.getState().devTools) void useSettings.getState().setDevTools(true);
  };
  return (
    <Pressable testID="about-version" accessibilityLabel={t('Tuckly · Version {version}', { version })} onPress={tap} style={styles.version}>
      <Txt variant="caption" center>
        {t('Tuckly · Version {version}', { version })}
      </Txt>
      {stand ? (
        <Txt variant="caption" center testID="update-stand">
          {t('Stand: {stand}', { stand })}
        </Txt>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: spacing.xxs },
  pad: { paddingHorizontal: spacing.lg },
  version: { minHeight: 44, justifyContent: 'center' },
});
