import { useState } from 'react';
import { View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { TextField } from '@/components/wardrobe/fields';
import { createRecoveryCode, deleteAccount, recoverAccount } from '@/services/backend/api';
import { initAccount, useAccount } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

type Msg = { ok: boolean; text: string } | null;

/** Konto: Wiederherstellungscode für einen Gerätewechsel und Konto löschen. */
export function AccountSection() {
  const [code, setCode] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState<'code' | 'recover' | 'delete' | null>(null);
  const [msg, setMsg] = useState<Msg>(null);

  const run = async (kind: 'code' | 'recover' | 'delete', fn: () => Promise<void>) => {
    setBusy(kind);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Das hat nicht geklappt.' });
    } finally {
      setBusy(null);
    }
  };

  const ids = () => useWardrobe.getState().garments.map((g) => g.id);
  const userId = useAccount((s) => s.status?.user.id);

  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="small" muted>
        Dein Konto wird automatisch angelegt, ganz ohne Anmeldung. Für ein neues Handy erstellst du hier einen Wiederherstellungscode und gibst ihn
        dort ein. Dein Abo zieht mit um.
      </Txt>
      {code ? (
        <View style={{ gap: spacing.xxs }}>
          <Txt variant="title" selectable testID="recovery-code">
            {code}
          </Txt>
          <Txt variant="caption">Notiere dir den Code gut. Wer ihn kennt, kann dein Konto übernehmen. Ein neuer Code macht den alten ungültig.</Txt>
        </View>
      ) : null}
      <Button
        testID="recovery-create"
        small
        variant="secondary"
        icon="key-outline"
        label="Wiederherstellungscode erstellen"
        loading={busy === 'code'}
        onPress={() => void run('code', async () => setCode((await createRecoveryCode()).code))}
      />
      <TextField
        testID="recovery-input"
        accessibilityLabel="Wiederherstellungscode eingeben"
        value={input}
        onChangeText={setInput}
        placeholder="Code von deinem alten Handy"
        autoCapitalize="characters"
        autoCorrect={false}
      />
      <Button
        testID="recovery-apply"
        small
        variant="secondary"
        label="Konto auf dieses Gerät holen"
        disabled={input.replace(/[^a-z0-9]/gi, '').length !== 16}
        loading={busy === 'recover'}
        onPress={() =>
          void run('recover', async () => {
            await recoverAccount(input);
            setInput('');
            await initAccount(ids());
            setMsg({ ok: true, text: 'Konto übernommen.' });
          })
        }
      />
      <Button
        testID="account-delete"
        small
        variant="danger"
        icon="trash-outline"
        label="Konto löschen"
        loading={busy === 'delete'}
        onPress={async () => {
          if (
            await confirmAction(
              'Konto löschen?',
              'Dein Konto, dein Abo-Stand und die Cloud-Sicherung werden auf dem Server gelöscht. Ein laufendes Abo kündigst du im App Store bzw. Play Store. Die Teile auf diesem Gerät bleiben.',
              'Konto löschen',
            )
          ) {
            await run('delete', async () => {
              await deleteAccount();
              useAccount.getState().clear();
              await initAccount(ids());
              setMsg({ ok: true, text: 'Konto gelöscht. Ein neues, leeres Konto wurde angelegt.' });
            });
          }
        }}
      />
      {userId ? (
        <Txt variant="caption" selectable testID="account-id">
          Konto-ID: {userId}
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
