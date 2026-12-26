import type { ReactNode } from 'react';
import { Linking, StyleSheet } from 'react-native';

import { AccountSection } from '@/components/account/AccountSection';
import { MarketingMailSection } from '@/components/account/MarketingMailSection';
import { PlanSection } from '@/components/account/PlanSection';
import { BackupSection } from '@/components/backup/BackupSection';
import { openLegal } from '@/components/consent/LegalLinks';
import { PrivacySection } from '@/components/consent/PrivacySection';
import { ExpandRow } from '@/components/ExpandRow';
import { openFeedback } from '@/components/feedback/openFeedback';
import { MailSection } from '@/components/mail/MailSection';
import { openTab } from '@/components/nav';
import { InviteSection } from '@/components/poll/InviteSection';
import { ExtensionSection } from '@/components/shop/ExtensionSection';
import { replayTour } from '@/components/tour/AppTour';
import { TripTopBar } from '@/components/trip/TripTopBar';
import { Button, Screen, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { LanguageSection } from '@/components/wardrobe/LanguageSection';
import { RemindersSection } from '@/components/wardrobe/RotationSection';
import { WardrobeTypeChooser } from '@/components/wardrobe/WardrobeTypeChooser';
import { SUPPORT_EMAIL } from '@/domain/legal';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { useMailEnabled } from '@/services/mail/import';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { Section, SettingList, SettingRow } from './parts';
import { StudioBody } from './StudioBody';

const PAGES = {
  type: { title: t('Schranktyp'), Body: TypePage },
  plan: { title: t('Abo'), Body: () => <Single><PlanSection /></Single> },
  backup: { title: t('Sicherung'), Body: () => <Single><BackupSection /></Single> },
  invite: { title: t('Freundin einladen'), Body: () => <Single><InviteSection /></Single> },
  photos: { title: t('Shop-Fotos'), Body: () => <Single><StudioBody /></Single> },
  shops: { title: t('Teile aus Shops übernehmen'), Body: ShopsPage },
  reminders: { title: t('Erinnerungen'), Body: RemindersPage },
  app: { title: t('Sprache, Konto, Daten'), Body: AppPage },
  privacy: { title: t('Datenschutz'), Body: PrivacyPage },
  help: { title: t('Hilfe und Ideen'), Body: HelpPage },
} as const;

export type SettingsSection = keyof typeof PAGES;

/** Eine Einstellungsseite aus dem Profil (`/settings/<bereich>`). */
export function SettingsScreen({ section }: { section: string }) {
  const { title, Body } = PAGES[section in PAGES ? (section as SettingsSection) : 'app'];
  return (
    <Screen background={colors.canvas}>
      <TripTopBar title={title} fallback="/(tabs)/profile" />
      <KeyboardScroll contentContainerStyle={styles.content} testID="settings-scroll">
        <Body />
      </KeyboardScroll>
    </Screen>
  );
}

function Single({ children }: { children: ReactNode }) {
  return <Section>{children}</Section>;
}

function TypePage() {
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const setProfile = useWardrobe((s) => s.setProfile);
  return (
    <Single>
      <Txt variant="small" muted>
        {t('Bestimmt, welche Teile in Outfit-Vorschlägen vorkommen. Im Schrank selbst darf alles liegen.')}
      </Txt>
      <WardrobeTypeChooser testIDPrefix="profile-wardrobe-type" value={wardrobeType} onChange={(type) => setProfile({ wardrobeType: type })} />
    </Single>
  );
}

function ShopsPage() {
  const mail = useMailEnabled();
  return (
    <Single>
      <MailSection />
      <ExpandRow testID="profile-extension" icon="extension-puzzle-outline" label={t('Browser-Erweiterung')} value="Chrome" divider={mail} defaultOpen={!mail}>
        <ExtensionSection />
      </ExpandRow>
    </Single>
  );
}

function RemindersPage() {
  return (
    <Single>
      <RemindersSection />
      <MarketingMailSection />
    </Single>
  );
}

function AppPage() {
  return (
    <Single>
      <LanguageSection />
      {isBackendMode() ? (
        <ExpandRow testID="profile-account" icon="person-circle-outline" label={t('Konto')} divider>
          <AccountSection />
        </ExpandRow>
      ) : null}
      <ExpandRow testID="profile-device-data" icon="phone-portrait-outline" label={t('Daten auf diesem Gerät')} divider>
        <DeviceData />
      </ExpandRow>
    </Single>
  );
}

/** Alles auf diesem Gerät löschen. */
function DeviceData() {
  const reset = async () => {
    const ok = await confirmAction(
      t('Alles löschen?'),
      t('Alle Teile, Outfits, das Tagebuch und dein Stilprofil werden unwiderruflich von diesem Gerät gelöscht.'),
      t('Alles löschen'),
    );
    if (ok) useWardrobe.getState().resetAll();
  };
  return (
    <>
      <Txt variant="small" muted>
        {t('Alle Teile, Outfits, das Tagebuch und dein Stilprofil werden unwiderruflich von diesem Gerät gelöscht.')}
      </Txt>
      <Button testID="reset-all" variant="danger" small icon="trash-outline" label={t('Alles löschen')} onPress={() => void reset()} />
    </>
  );
}

/** Schalter und Widerruf, darunter die Rechtstexte auf tuckly.de. */
function PrivacyPage() {
  return (
    <>
      <Section>
        <PrivacySection />
        <Txt variant="small" muted>
          {t('Deine Fotos bleiben auf deinem Gerät. Für die Erkennung wird nur eine verkleinerte Kopie des Fotos an die KI gesendet; das Freistellen passiert direkt auf dem Gerät.')}
        </Txt>
      </Section>
      <SettingList title={t('Rechtliches')}>
        <SettingRow first testID="legal-row-privacy" icon="shield-checkmark-outline" label={t('Datenschutzerklärung')} onPress={() => openLegal('privacy')} />
        <SettingRow testID="legal-row-terms" icon="document-text-outline" label={t('Nutzungsbedingungen')} onPress={() => openLegal('terms')} />
        <SettingRow testID="legal-row-imprint" icon="business-outline" label={t('Impressum')} onPress={() => openLegal('imprint')} />
      </SettingList>
    </>
  );
}

function HelpPage() {
  const tour = () => {
    openTab('/(tabs)');
    replayTour();
  };
  return (
    <SettingList>
      {isBackendMode() ? <SettingRow first testID="profile-feedback" icon="bulb-outline" label={t('Fehler melden oder Idee schicken')} onPress={() => openFeedback()} /> : null}
      <SettingRow first={!isBackendMode()} testID="tour-replay" icon="map-outline" label={t('Kurze Tour ansehen')} onPress={tour} />
      <SettingRow testID="legal-row-contact" icon="mail-outline" label={t('Kontakt')} value={SUPPORT_EMAIL} onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => undefined)} />
    </SettingList>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
});
