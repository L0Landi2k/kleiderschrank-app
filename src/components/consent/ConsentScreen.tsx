import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Screen, ToggleRow, Txt, type IconName } from '@/components/ui';
import { AI_PROCESSORS, MIN_AGE } from '@/domain/legal';
import { t } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { crashReportingAvailable } from '@/services/crash';
import { useConsent } from '@/store/consent';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { LegalLinks, openLegal } from './LegalLinks';

/**
 * Einwilligung beim ersten Start (und wenn CONSENT_VERSION steigt): was mit Fotos passiert,
 * Mindestalter, Rechtstexte, Absturzberichte. Das eigene Körperfoto fragt das Studio erst, wenn
 * es gebraucht wird (BodyPhotoConsent).
 */
export function ConsentScreen() {
  const [confirmed, setConfirmed] = useState(false);
  const [crash, setCrash] = useState(true);
  const [stats, setStats] = useState(true);
  return (
    <View style={StyleSheet.absoluteFill} testID="consent-screen">
      <Screen edges={['top', 'left', 'right', 'bottom']}>
        <ScrollView contentContainerStyle={styles.content}>
          <Txt variant="display">{t('Bevor es losgeht')}</Txt>
          <Txt muted>{t('Tuckly nutzt KI, damit aus deinen Fotos ein ordentlicher Schrank wird. Kurz, was dabei mit deinen Daten passiert:')}</Txt>

          <View style={styles.points}>
            <Point
              icon="sparkles-outline"
              title={t('Fotos für die KI')}
              text={t('Zum Erkennen, Freistellen und Anziehen geht eine verkleinerte Kopie deiner Kleidungsfotos an {processors}, auch in die USA. Die Dienste nutzen sie nicht zum Training.', {
                processors: AI_PROCESSORS.join(', '),
              })}
            />
            <Point icon="phone-portrait-outline" title={t('Dein Schrank bleibt bei dir')} text={t('Teile, Outfits und Tagebuch liegen auf deinem Handy. In die Cloud kommt nur etwas, wenn du die Sicherung einschaltest.')} />
            <Point icon="body-outline" title={t('Körperfoto nur auf Wunsch')} text={t('Für ein persönliches Modell im Studio fragen wir dich extra, bevor ein Foto von dir verarbeitet wird.')} />
            <Point icon="person-outline" title={t('Kein Name, keine E-Mail')} text={t('Dein Konto ist anonym. Du kannst es jederzeit im Profil samt allen Daten löschen.')} />
          </View>

          {crashReportingAvailable() || isBackendMode() ? (
            <View style={styles.card}>
              {crashReportingAvailable() ? (
                <ToggleRow
                  testID="consent-crash"
                  label={t('Absturzberichte senden')}
                  hint={t('Hilft uns, Fehler schnell zu beheben. Ohne Fotos und ohne persönliche Daten.')}
                  value={crash}
                  onChange={setCrash}
                />
              ) : null}
              {isBackendMode() ? (
                <ToggleRow
                  testID="consent-usage"
                  label={t('Nutzung anonym auswerten')}
                  hint={t('Zählt nur, welche Funktionen genutzt werden, damit wir Tuckly verbessern können. Ohne Fotos, ohne Inhalte, ohne Werbe-Tracker.')}
                  value={stats}
                  onChange={setStats}
                />
              ) : null}
            </View>
          ) : null}

          <Pressable
            testID="consent-confirm"
            accessibilityRole="checkbox"
            accessibilityLabel={t('Ich bin mindestens {age} Jahre alt und stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.', { age: MIN_AGE })}
            accessibilityState={{ checked: confirmed }}
            onPress={() => setConfirmed(!confirmed)}
            style={({ pressed }) => [styles.check, pressed && { opacity: 0.7 }]}>
            <View style={[styles.box, confirmed && styles.boxOn]}>{confirmed ? <Ionicons name="checkmark" size={16} color={colors.onAccent} /> : null}</View>
            <Txt variant="small" style={{ flex: 1 }}>
              {t('Ich bin mindestens {age} Jahre alt und stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.', { age: MIN_AGE })}
            </Txt>
          </Pressable>

          <Button testID="consent-accept" label={t('Zustimmen und loslegen')} disabled={!confirmed} onPress={() => useConsent.getState().accept(crash, stats)} />
          <Txt variant="caption" center>
            {t('Ohne diese Zustimmung kann Tuckly keine Fotos erkennen. Du kannst sie jederzeit im Profil unter „Datenschutz“ widerrufen.')}
          </Txt>
          <LegalLinks center />
          <Pressable accessibilityRole="link" testID="consent-privacy-more" onPress={() => openLegal('privacy')} hitSlop={8}>
            <Txt variant="caption" center style={{ textDecorationLine: 'underline' }}>
              {t('Alles im Detail in der Datenschutzerklärung')}
            </Txt>
          </Pressable>
        </ScrollView>
      </Screen>
    </View>
  );
}

function Point({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View style={styles.point}>
      <View style={styles.icon}>
        <Ionicons name={icon} size={20} color={colors.text} />
      </View>
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Txt variant="title">{title}</Txt>
        <Txt variant="small" muted>
          {text}
        </Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingTop: spacing.xl, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  points: { gap: spacing.lg },
  point: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  icon: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: colors.canvas, borderRadius: radius.lg, paddingHorizontal: spacing.md },
  check: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: radius.xs, borderWidth: 1.5, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.accent, borderColor: colors.accent },
});
