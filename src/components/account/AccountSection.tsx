import { useFamilyStore } from '@/store/family';
import { useFriendsStore } from '@/store/friends';
import { useHouseholdStore } from '@/store/household';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { t } from '@/i18n';
import { deleteAccount } from '@/services/backend/api';
import { useBackup } from '@/store/backup';
import { initAccount, useAccount } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

type Msg = { ok: boolean; text: string } | null;

/** Konto: Konto-ID und Konto löschen (Handywechsel läuft über die Sicherung, siehe BackupSection). */
export function AccountSection() {
  const [busy, setBusy] = useState<'delete' | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  const run = async (kind: 'delete', fn: () => Promise<void>) => {
    setBusy(kind);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : t('Das hat nicht geklappt.') });
    } finally {
      setBusy(null);
    }
  };

  const ids = () => useWardrobe.getState().garments.map((g) => g.id);
  const userId = useAccount((s) => s.status?.user.id);

  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="small" muted>
        {t(
          'Dein Konto wird automatisch angelegt, ganz ohne Anmeldung. Für ein neues Handy nutzt du oben „Sicherung“: Schrank und Abo ziehen mit um.',
        )}
      </Txt>
      <Button
        testID="account-delete"
        small
        variant="danger"
        icon="trash-outline"
        label={t('Konto löschen')}
        loading={busy === 'delete'}
        onPress={async () => {
          if (
            await confirmAction(
              t('Konto löschen?'),
              t(
                'Dein Konto, dein Abo-Stand und die Cloud-Sicherung werden auf dem Server gelöscht. Ein gespeicherter Wiederherstellungscode funktioniert danach nicht mehr. Ein laufendes Abo kündigst du im App Store bzw. Play Store. Die Teile auf diesem Gerät bleiben.',
              ),
              t('Konto löschen'),
            )
          ) {
            await run('delete', async () => {
              await deleteAccount();
              useHouseholdStore.getState().reset();
              useFriendsStore.getState().reset();
              useFamilyStore.getState().reset();
              useAccount.getState().clear();
              // Sicherung lag im Konto und ist mit gelöscht.
              useBackup.getState().reset();
              await initAccount(ids());
              setMsg({ ok: true, text: t('Konto gelöscht. Ein neues, leeres Konto wurde angelegt.') });
            });
          }
        }}
      />
      {userId ? (
        <Txt variant="caption" selectable testID="account-id">
          {t('Konto-ID: {userId}', { userId })}
        </Txt>
      ) : null}
      {msg ? (
        <Txt variant="small" style={{ color: msg.ok ? colors.like : colors.dislike }}>
          {msg.text}
        </Txt>
      ) : null}
    </View>
  );
}
