import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { shareText } from '@/components/share/shareText';
import { Button, Notice, TextLink, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { REFERRAL, referralShareText } from '@/domain/polls';
import { errorText, fetchReferral, redeemReferral, usePollsEnabled, type ReferralInfo } from '@/services/polls';
import { useAccount } from '@/store/account';
import { colors, radius, spacing, tracking, type as typo } from '@/theme';

/**
 * „Freundin einladen“ im Profil: eigener Code zum Weitergeben, Stand der Einladungen und – versteckt hinter
 * einem Textlink – das Einlösen eines fremden Codes. Das Profil zeigt den Abschnitt nur, wenn die Funktion an ist.
 */
export function InviteSection() {
  const enabled = usePollsEnabled();
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [shared, setShared] = useState<'shared' | 'copied' | null>(null);
  const [entering, setEntering] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    fetchReferral()
      .then(setInfo)
      .catch((e) => setError(errorText(e)));
  }, [enabled]);


  const redeem = async () => {
    setBusy(true);
    setError(undefined);
    try {
      setInfo(await redeemReferral(input));
      setEntering(false);
      setInput('');
      // Bonus kann sofort gutgeschrieben sein: Kontingente neu laden.
      void useAccount.getState().refresh();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.box} testID="invite-section">
      <Txt variant="small" muted>
        Sobald deine Freundin {REFERRAL.minGarments} Teile mit der App aufgenommen hat, bekommt ihr beide {REFERRAL.bonusTryOns} Anproben extra.
      </Txt>
      <Txt variant="caption" testID="invite-rules">
        Gutschrift frühestens einen Tag nach ihrem Start · für dich bei bis zu {REFERRAL.maxCreditsPerInviter} Freundinnen
      </Txt>
      {info ? (
        <>
          <View style={styles.codeRow}>
            <View style={styles.codeBox}>
              <Txt variant="caption">Dein Code</Txt>
              <Txt style={styles.code} selectable testID="invite-code">
                {info.code}
              </Txt>
            </View>
            <Button
              testID="invite-share"
              small
              label={shared === 'copied' ? 'Kopiert' : shared === 'shared' ? 'Geteilt' : 'Weitergeben'}
              icon={shared ? 'checkmark' : 'share-outline'}
              onPress={() => void shareText(referralShareText(info.code, info.appUrl)).then(setShared)}
            />
          </View>
          {info.capReached ? (
            <Txt variant="caption" testID="invite-cap">
              Du hast alle {info.maxCredits ?? REFERRAL.maxCreditsPerInviter} Bonus-Gutschriften bekommen. Deine Freundinnen erhalten ihren Bonus weiterhin.
            </Txt>
          ) : null}
          {info.invited || info.pendingInvites ? (
            <Txt variant="caption" testID="invite-stats">
              {info.invited === 1 ? '1 Freundin eingeladen' : `${info.invited} Freundinnen eingeladen`}
              {info.pendingInvites ? ` · ${info.pendingInvites} ${info.pendingInvites === 1 ? 'wartet' : 'warten'} noch auf ${REFERRAL.minGarments} Teile` : ''}
            </Txt>
          ) : null}
          {info.redeemed ? (
            <Notice
              tone={info.redeemed.status === 'credited' ? 'success' : 'info'}
              icon={info.redeemed.status === 'credited' ? 'gift-outline' : 'hourglass-outline'}
              text={
                info.redeemed.status === 'credited'
                  ? `Einladung eingelöst: ${REFERRAL.bonusTryOns} Anproben extra sind gutgeschrieben.`
                  : pendingText(info.redeemed)
              }
              style={styles.flush}
            />
          ) : null}
          {info.canRedeem && !entering ? (
            <TextLink testID="invite-enter" label="Einladungscode eingeben" onPress={() => setEntering(true)} />
          ) : null}
          {info.canRedeem && entering ? (
            <View style={styles.enter}>
              <TextField
                testID="invite-input"
                accessibilityLabel="Einladungscode"
                placeholder="z. B. K7QF2M"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={12}
                value={input}
                onChangeText={setInput}
                style={styles.input}
              />
              <Button testID="invite-redeem" small label="Einlösen" loading={busy} disabled={input.trim().length < REFERRAL.codeLength} onPress={() => void redeem()} />
            </View>
          ) : null}
        </>
      ) : null}
      {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
    </View>
  );
}

/** Hinweis, solange der eigene Bonus noch offen ist: erst die Teile, dann das Kontoalter. */
function pendingText(redeemed: { garments: number; readyAt?: number }): string {
  if (redeemed.garments < REFERRAL.minGarments) {
    return `Einladung eingelöst. Der Bonus kommt, sobald du ${REFERRAL.minGarments} Teile mit der App aufgenommen hast (noch ${REFERRAL.minGarments - redeemed.garments}).`;
  }
  return redeemed.readyAt && redeemed.readyAt > Date.now()
    ? 'Fast geschafft: Deine Anproben extra kommen spätestens morgen.'
    : 'Fast geschafft: Deine Anproben extra werden gleich gutgeschrieben.';
}

const styles = StyleSheet.create({
  box: { gap: spacing.md },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  codeBox: { flex: 1, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  code: { ...typo.headline, letterSpacing: tracking.code },
  enter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  input: { flex: 1 },
  flush: { marginHorizontal: 0 },
});
