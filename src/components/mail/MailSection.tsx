import { useRouter } from 'expo-router';

import { ExpandRow } from '@/components/ExpandRow';
import { Button, StatusLine, Txt } from '@/components/ui';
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
  const waitingText = waiting ? `${waiting === 1 ? '1 Teil wartet' : `${waiting} Teile warten`}` : '';
  return (
    <ExpandRow
      testID="profile-mail"
      icon="mail-outline"
      label="Bestellungen per Mail"
      value={waitingText || (address ? 'eingerichtet' : undefined)}
      divider={divider}
      defaultOpen={waiting > 0}>
      <Txt variant="small" muted>
        Bestellbestätigung an deine eigene Adresse weiterleiten – die Teile kommen mit Shop-Bild, Größe und Kaufpreis in den Schrank.
      </Txt>
      {address ? <StatusLine ok testID="profile-mail-status" text={waiting ? `${waitingText} auf dich` : 'Adresse eingerichtet'} /> : null}
      <Button
        testID="profile-mail-open"
        small
        variant="secondary"
        icon="mail-outline"
        label={address ? (waiting ? 'Teile ansehen' : 'Adresse und Anleitung') : 'Einrichten'}
        onPress={() => router.push('/mail-import' as never)}
      />
    </ExpandRow>
  );
}
