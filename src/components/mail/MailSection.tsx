import { useRouter } from 'expo-router';

import { ExpandRow } from '@/components/ExpandRow';
import { Button, StatusLine, Txt } from '@/components/ui';
import { t, tp } from '@/i18n';
import { useMail, useMailEnabled } from '@/services/mail/import';

/**
 * Profil → „Aus Shops“ → „Bestellungen per Mail“ (aufklappbare Zeile). Nur sichtbar, wenn der Server die
 * Funktion einschaltet (MAIL_DOMAIN gesetzt); sonst gibt es keine Spur davon.
 */
export function MailSection({ divider }: { divider?: boolean }) {
  const router = useRouter();
  const enabled = useMailEnabled();
  const address = useMail((s) => s.status?.address ?? null);
  const waiting = useMail((s) => s.items.length);
  if (!enabled) return null;
  const waitingText = waiting ? tp(waiting, '1 Teil wartet', '{count} Teile warten') : '';
  return (
    <ExpandRow
      testID="profile-mail"
      icon="mail-outline"
      label={t('Bestellungen per Mail')}
      value={waitingText || (address ? t('eingerichtet') : undefined)}
      divider={divider}
      defaultOpen={waiting > 0}>
      <Txt variant="small" muted>
        {t('Bestellbestätigung an deine eigene Adresse weiterleiten – die Teile kommen mit Shop-Bild, Größe und Kaufpreis in den Schrank.')}
      </Txt>
      {address ? <StatusLine ok testID="profile-mail-status" text={waiting ? tp(waiting, '1 Teil wartet auf dich', '{count} Teile warten auf dich') : t('Adresse eingerichtet')} /> : null}
      <Button
        testID="profile-mail-open"
        small
        variant="secondary"
        icon="mail-outline"
        label={address ? (waiting ? t('Teile ansehen') : t('Adresse und Anleitung')) : t('Einrichten')}
        onPress={() => router.push('/mail-import' as never)}
      />
    </ExpandRow>
  );
}
