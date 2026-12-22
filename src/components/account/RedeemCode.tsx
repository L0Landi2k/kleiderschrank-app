import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, TextLink, Txt } from '@/components/ui';
import { PLANS } from '@/domain/plans';
import { locale, t } from '@/i18n';
import { BackendError, redeemCode } from '@/services/backend/api';
import { useAccount } from '@/store/account';
import { colors, radius, spacing, type as typo } from '@/theme';

/**
 * „Code einlösen“ im Profil: Gutscheine (verschenktes Abo, server/src/extras.ts) und Prüfer-Codes der Stores
 * (Premium ohne Kauf, server/src/review.ts).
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
      const res = await redeemCode(code);
      await useAccount.getState().refresh();
      const until = new Date(res.expiresAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
      setMessage({
        ok: true,
        text: res.gift ? t('Gutschein eingelöst. {plan} läuft jetzt bis {date}. Viel Freude!', { plan: PLANS[res.plan]?.label ?? res.plan, date: until }) : t('Code eingelöst. Premium ist jetzt freigeschaltet.'),
      });
      setCode('');
    } catch (e) {
      setMessage({ ok: false, text: redeemErrorText(e) });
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

function redeemErrorText(e: unknown): string {
  if (e instanceof BackendError) {
    if (e.type === 'already_subscribed') return t('Du hast gerade ein Abo. Löse den Gutschein ein, wenn es abgelaufen ist, oder verschenke ihn weiter.');
    if (e.status === 429) return t('Zu viele falsche Codes. Bitte morgen noch einmal versuchen.');
    if (e.reason === 'full') return t('Alle Testplätze sind schon vergeben.');
    if (e.status === 409) return t('Dieser Gutschein wurde schon eingelöst.');
    if (e.status === 410) return t('Dieser Gutschein ist abgelaufen.');
    if (e.type === 'invalid_code' || e.status === 404) return t('Dieser Code ist nicht gültig.');
  }
  return e instanceof Error ? e.message : t('Das hat nicht geklappt. Bitte später noch einmal.');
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
