import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, Card, StatusLine, Txt } from '@/components/ui';
import { useMail, useMailEnabled } from '@/services/mail/import';
import { colors, spacing } from '@/theme';

/**
 * Profil → „Bestellungen per Mail“. Nur sichtbar, wenn der Server die Funktion einschaltet
 * (MAIL_DOMAIN gesetzt); sonst gibt es keine Spur davon.
 */
export function MailSection() {
  const router = useRouter();
  const enabled = useMailEnabled();
  const address = useMail((s) => s.status?.address ?? null);
  const waiting = useMail((s) => s.items.length);
  if (!enabled) return null;
  return (
    <View style={styles.section} testID="profile-mail">
      <Txt variant="label" style={styles.title}>
        Bestellungen per Mail
      </Txt>
      <Card>
        <View style={styles.body}>
          <Txt variant="small" muted>
            Leite Bestellbestätigungen von Zalando, Zara & Co. an deine persönliche Adresse weiter. Die bestellten Teile kommen mit Shop-Bild, Größe und
            Kaufpreis in deinen Schrank.
          </Txt>
          {address ? (
            <StatusLine
              ok
              testID="profile-mail-status"
              text={waiting ? `${waiting === 1 ? '1 Teil wartet' : `${waiting} Teile warten`} auf dich` : 'Adresse eingerichtet'}
            />
          ) : null}
          <Button
            testID="profile-mail-open"
            small
            variant="secondary"
            icon="mail-outline"
            label={address ? (waiting ? 'Teile ansehen' : 'Adresse und Anleitung') : 'Einrichten'}
            onPress={() => router.push('/mail-import' as never)}
          />
        </View>
      </Card>
    </View>
  );
}

// Gleiche Abstände wie die übrigen Abschnitte im Profil.
const styles = StyleSheet.create({
  section: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm },
  title: { paddingHorizontal: spacing.xs, color: colors.textMuted },
  body: { gap: spacing.sm },
});
