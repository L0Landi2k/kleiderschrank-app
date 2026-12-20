import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { ExpandRow } from '@/components/ExpandRow';
import { Button, TextLink, ToggleRow, Txt } from '@/components/ui';
import { isValidEmail, MARKETING_CONSENT_VERSION } from '@/domain/marketingMail';
import { language, t } from '@/i18n';
import { fetchMarketing, isBackendMode, isSignedOut, subscribeMarketing, unsubscribeMarketing, type MarketingStatus } from '@/services/backend/api';
import { colors, radius, spacing, type as typo } from '@/theme';

/**
 * Profil → Erinnerungen → „Neuigkeiten per E-Mail“: freiwillig, mit ausdrücklicher Zustimmung und Double-Opt-in.
 * Nur im Backend-Modus und wenn der Server den Versand eingerichtet hat; sonst unsichtbar.
 */
export function MarketingMailSection() {
  const [status, setStatus] = useState<MarketingStatus | null>(null);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const available = isBackendMode() && !isSignedOut();

  useEffect(() => {
    if (!available) return;
    let alive = true;
    fetchMarketing()
      .then((s) => alive && setStatus(s))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [available]);

  if (!available || !status?.enabled) return null;

  const submit = async () => {
    if (busy) return;
    if (!isValidEmail(email)) {
      setError(t('Bitte gib eine gültige E-Mail-Adresse ein.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setStatus(await subscribeMarketing(email.trim(), language(), MARKETING_CONSENT_VERSION));
      setEmail('');
      setConsent(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Das hat nicht geklappt. Bitte später noch einmal.'));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setStatus(await unsubscribeMarketing());
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Das hat nicht geklappt. Bitte später noch einmal.'));
    } finally {
      setBusy(false);
    }
  };

  const value = status.status === 'confirmed' ? t('An') : status.status === 'pending' ? t('Bestätigung offen') : t('Aus');

  return (
    <ExpandRow testID="profile-marketing-mail" icon="mail-outline" label={t('Neuigkeiten per E-Mail')} value={value} divider>
      {status.status === 'none' ? (
        <View style={styles.box}>
          <Txt variant="small" muted>
            {t('Ab und zu Neuigkeiten, neue Funktionen und Angebote, zum Beispiel wenn du nach einer Pause zurückkommst. Höchstens alle zwei Monate, jederzeit abbestellbar.')}
          </Txt>
          <TextInput
            testID="marketing-email"
            accessibilityLabel={t('E-Mail-Adresse')}
            value={email}
            onChangeText={setEmail}
            placeholder={t('E-Mail-Adresse')}
            placeholderTextColor={colors.textFaint}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            maxLength={254}
            style={styles.input}
          />
          <ToggleRow
            testID="marketing-consent"
            label={t('Ja, Tuckly darf mir Neuigkeiten und Angebote per E-Mail schicken.')}
            hint={t('Einwilligung jederzeit widerrufbar, per Link in jeder Mail oder hier. Versand über Brevo, mehr in der Datenschutzerklärung.')}
            value={consent}
            onChange={setConsent}
          />
          <Button testID="marketing-submit" small variant="secondary" label={t('Bestätigungslink schicken')} loading={busy} disabled={!consent || !email.trim()} onPress={() => void submit()} />
        </View>
      ) : (
        <View style={styles.box}>
          <Txt variant="small" muted testID="marketing-state">
            {status.status === 'pending'
              ? t('Fast geschafft: Wir haben dir einen Link an {email} geschickt. Erst wenn du ihn bestätigst, schreiben wir dir.', { email: status.email ?? '' })
              : t('Du bekommst Neuigkeiten an {email}.', { email: status.email ?? '' })}
          </Txt>
          <TextLink testID="marketing-withdraw" label={status.status === 'pending' ? t('Doch nicht') : t('Abbestellen und Adresse löschen')} onPress={() => void withdraw()} color={colors.textMuted} />
        </View>
      )}
      {error ? (
        <Txt variant="small" testID="marketing-error" style={{ color: colors.dislike }}>
          {error}
        </Txt>
      ) : null}
    </ExpandRow>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm },
  input: {
    ...typo.body,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.md,
    color: colors.text,
  },
});
