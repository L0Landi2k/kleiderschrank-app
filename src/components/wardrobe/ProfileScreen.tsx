import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Notice, RadioRow, Screen, StatusLine, TextLink, ToggleRow, Txt } from '@/components/ui';
import { replayTour } from '@/components/tour/AppTour';
import { formatPrice, WARDROBE_TYPE_INFO } from '@/domain/catalog';
import { styleOverview } from '@/domain/styleProfile';
import { describeAiError, getAiClient } from '@/services/ai/client';
import { needsStudio } from '@/services/studio';
import { cancelStudioQueue, enqueueStudio, useStudioQueue } from '@/services/studio/queue';
import { AccountSection } from '@/components/account/AccountSection';
import { MarketingMailSection } from '@/components/account/MarketingMailSection';
import { BackupSection } from '@/components/backup/BackupSection';
import { useMarketEnabled } from '@/services/market';
import { InviteSection } from '@/components/poll/InviteSection';
import { usePollsEnabled } from '@/services/polls';
import { ExtensionSection } from '@/components/shop/ExtensionSection';
import { openFeedback } from '@/components/feedback/openFeedback';
import { ExpandRow } from '@/components/ExpandRow';
import { openLegal } from '@/components/consent/LegalLinks';
import { PrivacySection } from '@/components/consent/PrivacySection';
import { SUPPORT_EMAIL } from '@/domain/legal';
import { MailSection } from '@/components/mail/MailSection';
import { useMailEnabled } from '@/services/mail/import';
import { PlanSection } from '@/components/account/PlanSection';
import { SummaryCard } from '@/components/account/SummaryCard';
import { openTripPlanner } from '@/components/trip/TripEntry';
import { waitingCount } from '@/domain/friends';
import { useFriends } from '@/services/friends';
import { useHousehold, useHouseholdAvailable } from '@/services/household';
import { isBackendMode } from '@/services/backend/api';
import { AI_MODELS, isAiConfigured, isStudioConfigured, STUDIO_QUALITIES, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { useWeather } from '@/store/weather';
import { colors, radius, spacing } from '@/theme';
import { useFeature } from '@/store/account';
import { locale, t, tp } from '@/i18n';

import { confirmAction } from './confirm';
import { CostSection } from './CostSection';
import { DiagnosticsSection } from './DiagnosticsSection';
import { TextField } from './fields';
import { KeyboardScroll } from './KeyboardScroll';
import { LanguageSection } from './LanguageSection';
import { currentUpdate } from '@/services/updates';

import { LinkRow, OccasionsSection, RemindersSection, RotationSection, ValueSection } from './RotationSection';
import { useDemoLoader } from './useDemoLoader';
import { WardrobeTypeChooser } from './WardrobeTypeChooser';
import { useTaster } from '@/components/account/useTaster';

type TestState = { status: 'idle' } | { status: 'running' } | { status: 'ok'; text: string } | { status: 'error'; text: string };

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
          <Txt variant="caption" style={{ marginTop: spacing.xxs }}>
            {t('Dein Schrank, dein Abo und dein Stil')}
          </Txt>
        </View>
        {needsKey ? (
          <View style={styles.notice}>
            <Notice icon="key-outline" text={t('Für die Foto-Erkennung fehlt noch ein API-Schlüssel. Du trägst ihn ganz unten unter „Entwicklung“ ein.')} />
          </View>
        ) : null}
        <View style={styles.section}>
          <SummaryCard showValue={false} />
        </View>
        {backend ? (
          <View style={styles.section}>
            <Card>
              <LinkRow testID="profile-feedback" icon="chatbox-ellipses-outline" label={t('Fehler melden oder Idee schicken')} onPress={() => openFeedback()} />
            </Card>
          </View>
        ) : null}
        <Section title={t('Schrankwert')}>
          <ValueSection />
        </Section>
        <Section title={t('Abo')}>
          <PlanSection />
        </Section>
        {backend ? (
          <Section title={t('Sicherung')}>
            <BackupSection />
          </Section>
        ) : null}
        <Section title={t('Schrank pflegen')}>
          <RotationSection />
          <WardrobeTypeRow />
          {backend ? <ShopPhotosRow /> : null}
        </Section>
        <Section title={t('Stil und Anlässe')}>
          <StyleSummary />
          <View style={styles.divider} />
          <OccasionsSection />
        </Section>
        <Section title={t('Erinnerungen')}>
          <RemindersSection />
          <MarketingMailSection />
        </Section>
        <WeatherSection />
        <HouseholdRow />
        {backend ? (
          <>
            <ShopSourcesSection />
            <MarketSection />
            <InviteBlock />
          </>
        ) : null}
        <Section title={t('App und Daten')}>
          <LanguageSection />
          {backend ? (
            <ExpandRow testID="profile-account" icon="person-circle-outline" label={t('Konto')} divider>
              <AccountSection />
            </ExpandRow>
          ) : null}
          <ExpandRow testID="profile-device-data" icon="phone-portrait-outline" label={t('Daten auf diesem Gerät')} divider>
            <DeviceDataSection />
          </ExpandRow>
          <ExpandRow testID="profile-privacy" icon="shield-checkmark-outline" label={t('Datenschutz')} divider>
            <PrivacySection />
          </ExpandRow>
        </Section>
        <Section title={t('Rechtliches')}>
          <LegalRows />
        </Section>
        <AboutSection />
        {showDev ? (
          <DevGroup autoOpen={needsKey}>
            {backend ? null : (
              <>
                <AiSection />
                <Section title={t('Shop-Fotos')}>
                  <StudioBody />
                </Section>
              </>
            )}
            <Section title={t('Kosten')}>
              <CostSection />
            </Section>
            <Section title={t('Diagnose')}>
              <DiagnosticsSection />
            </Section>
            <DemoSection />
          </DevGroup>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

/**
 * „Partner & Familie“: eine neutrale Zeile, nur wenn der Server die Funktion anbietet. Wer allein ist, sieht nichts
 * weiter; verbunden steht hier der Name, neue Vorschläge als Zahl.
 */
function HouseholdRow() {
  const router = useRouter();
  const available = useHouseholdAvailable();
  const household = useHousehold();
  const friends = useFriends();
  // Freunde freigeschaltet: eine Seite für alle Menschen, Partner und Kinder stehen dort unter „Familie“.
  if (friends.enabled) {
    const waiting = waitingCount(friends) + (household?.newSuggestions ?? 0);
    return (
      <Section title={t('Gemeinsam')}>
        <LinkRow testID="profile-friends" icon="people-outline" label={t('Freunde & Familie')} value={waiting ? t('{count} neu', { count: waiting }) : friends.friends.length ? String(friends.friends.length) : undefined} onPress={() => router.push('/friends' as never)} />
      </Section>
    );
  }
  if (!available) return null;
  const value = household?.partner
    ? household.newSuggestions
      ? tp(household.newSuggestions, '{count} neuer Vorschlag', '{count} neue Vorschläge')
      : household.partner.name
    : household
      ? t('Einladung offen')
      : t('verbinden');
  return (
    <Section title={t('Gemeinsam')}>
      <LinkRow testID="profile-household" icon="people-outline" label={t('Partner & Familie')} value={value} onPress={() => router.push('/household' as never)} />
    </Section>
  );
}

/** Marktplatz: nur sichtbar, wenn der Server ihn für dieses Konto eingeschaltet hat. */
function MarketSection() {
  const router = useRouter();
  if (!useMarketEnabled()) return null;
  return (
    <Section title={t('Marktplatz')}>
      <Txt variant="small" muted>
        {t('Aussortiertes verkaufen und Teile anderer finden, die zu deinem Stil passen. Mit Käuferschutz und Anprobe auf deinem Modell.')}
      </Txt>
      <Button testID="profile-market" small variant="secondary" icon="storefront-outline" label={t('Marktplatz öffnen')} onPress={() => router.push('/market' as never)} />
    </Section>
  );
}

/** Einladungsbonus: nur sichtbar, wenn der Server Abstimmungen und Einladungen für dieses Konto anschaltet. */
function InviteBlock() {
  if (!usePollsEnabled()) return null;
  return (
    <Section title={t('Freundin einladen')}>
      <InviteSection />
    </Section>
  );
}

/** Wetter-Ort (Einrichtung auf eigener Seite) und Reisen als zwei kurze Zeilen. */
function WeatherSection() {
  const router = useRouter();
  const city = useWeather((s) => s.city);
  // Kostenlose Stufe: ehrlich dazusagen, dass beides zum Abo gehört (die Seiten zeigen dann das Angebot).
  const weatherIncluded = useFeature('liveWeather');
  const tripIncluded = useFeature('trip');
  const tripTaster = useTaster('trip').state;
  return (
    <Section title={t('Wetter und Reisen')}>
      <LinkRow
        testID="profile-weather"
        icon="partly-sunny-outline"
        label={t('Ort fürs Wetter')}
        value={!weatherIncluded ? t('mit Plus') : city ? city.name : t('festlegen')}
        onPress={() => router.push('/weather' as never)}
      />
      <LinkRow testID="profile-trips" icon="briefcase-outline" label={t('Koffer packen')} value={tripIncluded || tripTaster === 'active' ? t('Outfits und Packliste') : tripTaster === 'available' ? t('einmal gratis') : t('mit Plus')} onPress={openTripPlanner} divider />
    </Section>
  );
}

/** „Aus Shops“: Bestellungen per Mail und Browser-Erweiterung als zwei aufklappbare Zeilen. */
function ShopSourcesSection() {
  const mail = useMailEnabled();
  // Shop-Anprobe und Bestellmails gehören zum Abo: ohne sie bleibt das Profil ruhiger.
  const included = useFeature('shopTryOn');
  if (!included) return null;
  return (
    <Section title={t('Aus Shops')}>
      <MailSection />
      <ExpandRow testID="profile-extension" icon="extension-puzzle-outline" label={t('Browser-Erweiterung')} value="Chrome" divider={mail}>
        <ExtensionSection />
      </ExpandRow>
    </Section>
  );
}

/**
 * Entwickler-Bereich (Schlüssel, Kosten, Diagnose, Demo) in einer zugeklappten Gruppe. Kundinnen sehen ihn nicht.
 * Fehlt im Prototyp der KI-Schlüssel, ist sie offen – der Hinweis oben führt hierher.
 * Einmal automatisch geöffnet, bleibt sie offen (sonst klappt sie nach dem Speichern weg).
 */
function DevGroup({ autoOpen, children }: { autoOpen: boolean; children: ReactNode }) {
  const [chosen, setChosen] = useState<boolean | null>(null);
  const [wasAutoOpen, setWasAutoOpen] = useState(autoOpen);
  const unlocked = useSettings((s) => s.devTools);
  if (autoOpen && !wasAutoOpen) setWasAutoOpen(true);
  const open = chosen ?? (autoOpen || wasAutoOpen);
  return (
    <>
      <View style={styles.section}>
        <Pressable
          testID="tech-toggle"
          accessibilityRole="button"
          accessibilityLabel={open ? t('Entwicklung zuklappen') : t('Entwicklung aufklappen')}
          accessibilityState={{ expanded: open }}
          onPress={() => setChosen(!open)}
          style={({ pressed }) => [styles.techToggle, pressed && { backgroundColor: colors.surfacePressed }]}>
          <Ionicons name="construct-outline" size={20} color={colors.textMuted} />
          <View style={{ flex: 1 }}>
            <Txt variant="title">{t('Entwicklung')}</Txt>
            <Txt variant="caption">{t('Nur für Tests: Schlüssel, Kosten, Diagnose und Demo')}</Txt>
          </View>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      {open ? children : null}
      {open && unlocked ? (
        <View style={styles.section}>
          <Button
            testID="dev-hide"
            small
            variant="ghost"
            icon="eye-off-outline"
            label={t('Entwicklung ausblenden')}
            onPress={() => void useSettings.getState().setDevTools(false)}
          />
        </View>
      ) : null}
    </>
  );
}

/** Profil → Rechtliches: Texte auf tuckly.de und Kontakt. */
function LegalRows() {
  return (
    <>
      <LinkRow testID="legal-row-privacy" icon="shield-checkmark-outline" label={t('Datenschutzerklärung')} onPress={() => openLegal('privacy')} />
      <LinkRow testID="legal-row-terms" icon="document-text-outline" label={t('Nutzungsbedingungen')} onPress={() => openLegal('terms')} divider />
      <LinkRow testID="legal-row-imprint" icon="business-outline" label={t('Impressum')} onPress={() => openLegal('imprint')} divider />
      <LinkRow
        testID="legal-row-contact"
        icon="mail-outline"
        label={t('Kontakt')}
        value={SUPPORT_EMAIL}
        onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => undefined)}
        divider
      />
    </>
  );
}

/** Abschnitt: Überschrift über einer weißen Karte. */
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Txt variant="label" style={styles.sectionTitle}>
        {title}
      </Txt>
      <Card>{children}</Card>
    </View>
  );
}

/** Shop-Fotos (Backend): Automatik und „alle umwandeln“ als aufklappbare Zeile. */
function ShopPhotosRow() {
  const auto = useSettings((s) => s.studioAuto);
  return (
    <ExpandRow testID="profile-shop-photos" icon="sparkles-outline" label={t('Shop-Fotos')} value={auto ? t('automatisch') : t('aus')} divider>
      <StudioBody />
    </ExpandRow>
  );
}

/** Schranktyp als aufklappbare Zeile in „Schrank pflegen“. */
function WardrobeTypeRow() {
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const setProfile = useWardrobe((s) => s.setProfile);
  return (
    <ExpandRow
      testID="profile-wardrobe-type-row"
      icon="body-outline"
      label={t('Schranktyp')}
      value={wardrobeType ? WARDROBE_TYPE_INFO[wardrobeType].label : t('festlegen')}
      divider>
      <Txt variant="small" muted>
        {t('Bestimmt, welche Teile in Outfit-Vorschlägen vorkommen. Im Schrank selbst darf alles liegen.')}
      </Txt>
      <WardrobeTypeChooser testIDPrefix="profile-wardrobe-type" value={wardrobeType} onChange={(type) => setProfile({ wardrobeType: type })} />
    </ExpandRow>
  );
}

function AiSection() {
  const apiKey = useSettings((s) => s.apiKey);
  const model = useSettings((s) => s.model);
  const [input, setInput] = useState('');
  const [visible, setVisible] = useState(false);
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState<TestState>({ status: 'idle' });
  const configured = isAiConfigured({ apiKey });
  const dirty = input.trim().length > 0 && input.trim() !== apiKey;

  const saveKey = async () => {
    setSaving(true);
    try {
      await useSettings.getState().setApiKey(input);
      setInput('');
      setVisible(false);
      setTest({ status: 'idle' });
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTest({ status: 'running' });
    try {
      if (dirty) await useSettings.getState().setApiKey(input).then(() => setInput(''));
      const client = await getAiClient('garment-analysis');
      await client.messages.create({
        model: useSettings.getState().model,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Antworte nur mit: OK' }],
      });
      setTest({ status: 'ok', text: t('Verbindung erfolgreich. Die automatische Erkennung ist bereit.') });
    } catch (e) {
      setTest({ status: 'error', text: describeAiError(e) });
    }
  };

  return (
    <Section title={t('KI-Zugang')}>
      <Txt variant="small" muted>
        {t('Die Foto-Erkennung (Art, Farben, Passform, Marke) nutzt Claude von Anthropic. Dein API-Schlüssel wird nur auf diesem Gerät gespeichert.')}
      </Txt>

      <>
          <StatusLine
            ok={configured}
            text={configured ? t('Konfiguriert · Schlüssel endet auf …{suffix}', { suffix: apiKey.slice(-4) }) : t('Nicht konfiguriert')}
            testID="api-status"
          />
          <TextField
            testID="api-key-input"
            accessibilityLabel={t('Anthropic API-Schlüssel')}
            value={input}
            onChangeText={setInput}
            placeholder={configured ? t('Neuen Schlüssel eingeben') : 'sk-ant-…'}
            secureTextEntry={!visible}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            textContentType="password"
            returnKeyType="done"
            onSubmitEditing={() => dirty && void saveKey()}
            right={
              <Pressable
                testID="api-key-visibility"
                accessibilityRole="button"
                accessibilityLabel={visible ? t('Schlüssel verbergen') : t('Schlüssel anzeigen')}
                hitSlop={10}
                onPress={() => setVisible((v) => !v)}>
                <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
              </Pressable>
            }
          />
          <View style={styles.row}>
            <Button testID="api-key-save" label={t('Speichern')} small onPress={saveKey} loading={saving} disabled={!dirty} style={{ flex: 1 }} />
            {configured ? (
              <Button
                testID="api-key-remove"
                label={t('Entfernen')}
                small
                variant="secondary"
                style={{ flex: 1 }}
                onPress={async () => {
                  if (await confirmAction(t('Schlüssel entfernen?'), t('Die automatische Erkennung ist danach nicht mehr verfügbar.'), t('Entfernen'))) {
                    await useSettings.getState().setApiKey('');
                    setTest({ status: 'idle' });
                  }
                }}
              />
            ) : null}
          </View>
      </>

      <Button
        testID="api-test"
        variant="secondary"
        small
        icon="pulse-outline"
        label={t('Verbindung testen')}
        loading={test.status === 'running'}
        disabled={!configured && !dirty}
        onPress={runTest}
      />
      {test.status === 'ok' || test.status === 'error' ? (
        <Txt testID="api-test-result" variant="small" style={{ color: test.status === 'ok' ? colors.like : colors.dislike }}>
          {test.text}
        </Txt>
      ) : null}

      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        <Txt variant="label" muted>
          {t('Modell')}
        </Txt>
        {AI_MODELS.map((m) => (
          <RadioRow
            key={m.id}
            testID={`model-${m.id}`}
            label={m.label}
            hint={m.hint}
            selected={m.id === model}
            onPress={() => void useSettings.getState().setModel(m.id)}
          />
        ))}
      </View>
    </Section>
  );
}

/** Shop-Fotos: im Prototyp mit eigenem Google-Schlüssel und Qualitätswahl, im Backend nur Automatik und Umwandeln. */
function StudioBody() {
  const geminiKey = useSettings((s) => s.geminiKey);
  const quality = useSettings((s) => s.studioQuality);
  const auto = useSettings((s) => s.studioAuto);
  const garments = useWardrobe((s) => s.garments);
  const queue = useStudioQueue();
  const missing = garments.filter((g) => !g.studio);
  const outdated = garments.filter((g) => g.studio && needsStudio(g));
  const open = [...missing, ...outdated];
  const queueActive = !!queue.running || queue.pending.length > 0;
  const perImage = quality === 'best' ? 0.13 : quality === 'auto' ? 0.04 : 0.03;
  const [input, setInput] = useState('');
  const [visible, setVisible] = useState(false);
  const backend = isBackendMode();
  const configured = isStudioConfigured({ geminiKey });
  const dirty = input.trim().length > 0 && input.trim() !== geminiKey;

  const saveKey = async () => {
    await useSettings.getState().setGeminiKey(input);
    setInput('');
    setVisible(false);
  };

  return (
    <>
      {backend ? (
        <Txt variant="small" muted>
          {t('Macht aus deinen Fotos einheitliche Katalogbilder: gebügelt, wie auf einer unsichtbaren Puppe, im gleichen Stil.')}
        </Txt>
      ) : (
        <>
      <Txt variant="small" muted>
        {t('Macht aus deinen Fotos einheitliche Katalogbilder: gebügelt, wie auf einer unsichtbaren Puppe, im gleichen Stil. Dafür wird das Bild an Google Gemini geschickt. Schlüssel gibt es unter aistudio.google.com/apikey (Abrechnung muss aktiviert sein). Er wird nur auf diesem Gerät gespeichert.')}
      </Txt>
      <StatusLine
        ok={configured}
        text={configured ? t('Konfiguriert · Schlüssel endet auf …{suffix}', { suffix: geminiKey.slice(-4) }) : t('Nicht konfiguriert')}
        testID="gemini-status"
      />
      <TextField
        testID="gemini-key-input"
        accessibilityLabel={t('Google Gemini API-Schlüssel')}
        value={input}
        onChangeText={setInput}
        placeholder={configured ? t('Neuen Schlüssel eingeben') : t('Google-Schlüssel einfügen')}
        secureTextEntry={!visible}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        textContentType="password"
        returnKeyType="done"
        onSubmitEditing={() => dirty && void saveKey()}
        right={
          <Pressable
            testID="gemini-key-visibility"
            accessibilityRole="button"
            accessibilityLabel={visible ? t('Schlüssel verbergen') : t('Schlüssel anzeigen')}
            hitSlop={10}
            onPress={() => setVisible((v) => !v)}>
            <Ionicons name={visible ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.textMuted} />
          </Pressable>
        }
      />
      <View style={styles.row}>
        <Button testID="gemini-key-save" label={t('Speichern')} small onPress={saveKey} disabled={!dirty} style={{ flex: 1 }} />
        {configured ? (
          <Button
            testID="gemini-key-remove"
            label={t('Entfernen')}
            small
            variant="secondary"
            style={{ flex: 1 }}
            onPress={async () => {
              if (await confirmAction(t('Schlüssel entfernen?'), t('Neue Shop-Fotos können danach nicht mehr erzeugt werden. Vorhandene bleiben.'), t('Entfernen'))) {
                await useSettings.getState().setGeminiKey('');
              }
            }}
          />
        ) : null}
      </View>
        </>
      )}
      {configured ? (
        <>
          <ToggleRow
            testID="studio-auto"
            label={t('Neue Teile automatisch umwandeln')}
            hint={t('Das Original bleibt erhalten und ist am Teil jederzeit wählbar.')}
            value={auto}
            onChange={(v) => void useSettings.getState().setStudioAuto(v)}
          />
          {queueActive ? (
            <View style={{ gap: spacing.xs }}>
              <Txt testID="studio-queue-status" variant="small">
                {t('Shop-Fotos werden erzeugt: noch {pending} · fertig {done}', {
                  pending: queue.pending.length + (queue.running ? 1 : 0),
                  done: queue.done,
                })}
                {queue.failed ? ` · ${t('fehlgeschlagen {failed}', { failed: queue.failed })}` : ''}
              </Txt>
              <Button testID="studio-queue-cancel" small variant="secondary" label={t('Anhalten')} onPress={cancelStudioQueue} />
            </View>
          ) : open.length ? (
            <Button
              testID="studio-convert-all"
              small
              icon="sparkles-outline"
              label={
                backend
                  ? outdated.length
                    ? t('{count} Teile in verbesserter Qualität erzeugen', { count: open.length })
                    : t('Alle {count} Teile umwandeln', { count: open.length })
                  : outdated.length
                    ? t('{count} Teile in verbesserter Qualität erzeugen (ca. {price})', {
                        count: open.length,
                        price: formatPrice(Math.max(0.01, open.length * perImage)),
                      })
                    : t('Alle {count} Teile umwandeln (ca. {price})', {
                        count: open.length,
                        price: formatPrice(Math.max(0.01, open.length * perImage)),
                      })
              }
              onPress={async () => {
                if (
                  await confirmAction(
                    t('Ganzen Schrank umwandeln?'),
                    backend
                      ? t('{count} Teile werden nacheinander umgewandelt. Das zählt zu den Shop-Fotos deines Abos.', { count: open.length })
                      : t('{count} Teile werden nacheinander an Google geschickt. Kosten ca. {price} von deinem Google-Guthaben.', {
                          count: open.length,
                          price: formatPrice(open.length * perImage),
                        }),
                    t('Umwandeln'),
                  )
                ) {
                  enqueueStudio(open.map((g) => g.id));
                }
              }}
            />
          ) : (
            <Txt variant="caption">{t('Alle Teile haben ein Shop-Foto.')}</Txt>
          )}
          {!queueActive && queue.lastError ? (
            <Txt variant="small" style={{ color: colors.dislike }}>
              {queue.lastError}
            </Txt>
          ) : null}
        </>
      ) : null}
      {backend ? null : (
      <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        <Txt variant="label" muted>
          {t('Qualität')}
        </Txt>
        {STUDIO_QUALITIES.map((q) => (
          <RadioRow
            key={q.id}
            testID={`studio-quality-${q.id}`}
            label={q.label}
            hint={q.hint}
            selected={q.id === quality}
            onPress={() => void useSettings.getState().setStudioQuality(q.id)}
          />
        ))}
      </View>
      )}
    </>
  );
}

/** Stilprofil: Einstieg in „Mein Stil“ mit den gelernten Stil-Wörtern als Stand. */
function StyleSummary() {
  const router = useRouter();
  const prefs = useWardrobe((s) => s.prefs);
  const garments = useWardrobe((s) => s.garments);
  const quizDone = !!useWardrobe((s) => s.profile.styleQuiz);
  const o = styleOverview(prefs, garments, Date.now());
  const value = o.words.length ? o.words.slice(0, 2).join(', ') : quizDone ? t('lernt noch') : t('Quiz machen');
  return (
    <LinkRow
      testID="profile-open-style"
      icon="sparkles-outline"
      label={t('Mein Stil')}
      value={value}
      onPress={() => router.push((o.words.length || quizDone ? '/style' : '/style-quiz') as never)}
    />
  );
}

/** Demo-Schrank laden und wieder entfernen (nur Entwicklung). */
function DemoSection() {
  const demoCount = useWardrobe((s) => s.garments.filter((g) => g.demo).length);
  const total = useWardrobe((s) => s.garments.length);
  const demo = useDemoLoader();

  return (
    <Section title={t('Demo')}>
      <Txt variant="small" muted>
        {demoCount
          ? tp(total, '{count} Teil im Kleiderschrank, davon {demoCount} aus der Demo.', '{count} Teile im Kleiderschrank, davon {demoCount} aus der Demo.', { demoCount })
          : tp(total, '{count} Teil im Kleiderschrank.', '{count} Teile im Kleiderschrank.')}
      </Txt>
      <Button testID="profile-load-demo" variant="secondary" small label={demo.label} disabled={demo.loading} onPress={demo.load} />
      {demo.error ? (
        <Txt variant="small" style={{ color: colors.dislike }}>
          {demo.error}
        </Txt>
      ) : null}
      <Button
        testID="remove-demo"
        variant="secondary"
        small
        label={t('Demo-Teile entfernen')}
        disabled={!demoCount}
        onPress={async () => {
          if (await confirmAction(t('Demo-Teile entfernen?'), t('{demoCount} Demo-Teile werden gelöscht. Deine eigenen Teile bleiben erhalten.', { demoCount }), t('Entfernen'))) {
            useWardrobe.getState().removeDemoData();
          }
        }}
      />
    </Section>
  );
}

/** Alles auf diesem Gerät löschen (für alle sichtbar, aufgeklappt unter „App und Daten“). */
function DeviceDataSection() {
  return (
    <>
      <Txt variant="small" muted>
        {t('Alle Teile, Outfits, das Tagebuch und dein Stilprofil werden unwiderruflich von diesem Gerät gelöscht.')}
      </Txt>
      <Button
        testID="reset-all"
        variant="danger"
        small
        icon="trash-outline"
        label={t('Alles löschen')}
        onPress={async () => {
          if (
            await confirmAction(
              t('Alles löschen?'),
              t('Alle Teile, Outfits, das Tagebuch und dein Stilprofil werden unwiderruflich von diesem Gerät gelöscht.'),
              t('Alles löschen'),
            )
          ) {
            useWardrobe.getState().resetAll();
          }
        }}
      />
    </>
  );
}

/** Taps auf die Version, bis der Entwickler-Bereich erscheint. */
const DEV_TAPS = 7;

function AboutSection() {
  const version = Constants.expoConfig?.version ?? '–';
  const { createdAt } = currentUpdate();
  const [taps, setTaps] = useState(0);
  const stand = createdAt
    ? createdAt.toLocaleString(locale(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;
  // Verborgener Einstieg für Tests: 7× auf die Version tippen schaltet „Entwicklung“ frei.
  const tap = () => {
    const next = taps + 1;
    setTaps(next);
    if (next >= DEV_TAPS && !useSettings.getState().devTools) void useSettings.getState().setDevTools(true);
  };
  return (
    <Section title={t('Über')}>
      <Pressable testID="about-version" accessibilityLabel={t('Tuckly · Version {version}', { version })} onPress={tap}>
        <Txt variant="small">{t('Tuckly · Version {version}', { version })}</Txt>
        {stand ? (
          <Txt variant="small" muted testID="update-stand">
            {t('Stand: {stand}', { stand })}
          </Txt>
        ) : null}
      </Pressable>
      <View style={{ alignSelf: 'flex-start' }}>
        <TextLink testID="tour-replay" label={t('Kurze Tour ansehen')} color={colors.textMuted} onPress={replayTour} />
      </View>
      <Txt variant="small" muted>
        {t('Deine Fotos bleiben auf deinem Gerät. Für die Erkennung wird nur eine verkleinerte Kopie des Fotos an die KI gesendet; das Freistellen passiert direkt auf dem Gerät.')}
      </Txt>
    </Section>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl * 2, width: '100%', maxWidth: 560, alignSelf: 'center' },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm, minHeight: 72 },
  section: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm },
  sectionTitle: { paddingHorizontal: spacing.xs, color: colors.textMuted },
  notice: { paddingTop: spacing.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xs },
  techToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderStyle: 'dashed',
  },
  row: { flexDirection: 'row', gap: spacing.sm },
});
