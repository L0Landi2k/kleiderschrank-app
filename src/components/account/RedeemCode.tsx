import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, TextLink, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { BackendError, redeemCode } from '@/services/backend/api';
import { useAccount } from '@/store/account';
import { colors, radius, spacing, type as typo } from '@/theme';

/**
 * „Code einlösen“ im Profil: für Prüferinnen der Stores (Premium ohne Kauf, siehe server/src/review.ts).
 * Unauffällig als Textlink; das Feld erscheint erst nach dem Antippen.
 */
export function RedeemCode() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const submit = async () => {
    if (busy || code.trim().length < 8) return;
    setBusy(true);
    setMessage(null);
    try {
      await redeemCode(code);
      await useAccount.getState().refresh();
      setMessage({ ok: true, text: t('Code eingelöst. Premium ist jetzt freigeschaltet.') });
      setCode('');
    } catch (e) {
      const invalid = e instanceof BackendError && (e.type === 'invalid_code' || e.status === 404);
      setMessage({ ok: false, text: invalid ? t('Dieser Code ist nicht gültig.') : e instanceof Error ? e.message : t('Das hat nicht geklappt. Bitte später noch einmal.') });
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return <TextLink testID="redeem-open" label={t('Code einlösen')} onPress={() => setOpen(true)} color={colors.textMuted} />;
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <TextInput
        testID="redeem-input"
        accessibilityLabel={t('Code')}
        value={code}
        onChangeText={setCode}
        placeholder={t('Code')}
        placeholderTextColor={colors.textFaint}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        maxLength={40}
        returnKeyType="go"
        onSubmitEditing={() => void submit()}
        style={styles.input}
      />
      <Button testID="redeem-submit" small variant="secondary" label={t('Einlösen')} loading={busy} disabled={code.trim().length < 8} onPress={() => void submit()} />
      {message ? (
        <Txt variant="small" testID={message.ok ? 'redeem-ok' : 'redeem-error'} style={{ color: message.ok ? colors.like : colors.dislike }}>
          {message.text}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: {
    ...typo.body,
    letterSpacing: 1,
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.md,
  },
});
