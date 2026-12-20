import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { shareText } from '@/components/share/shareText';
import { Button, Notice, TextLink, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { MAX_INVITER_MONTHS } from '@/domain/offers';
import { REFERRAL, referralShareText } from '@/domain/polls';
import { t, tp } from '@/i18n';
import { errorText, fetchReferral, redeemReferral, usePollsEnabled, type ReferralInfo } from '@/services/polls';
import { loadSpecialOffer, purchasesAvailable, purchaseSpecial, redeemAppStoreCode, type SpecialOffer } from '@/services/purchases';
import { track } from '@/services/metrics';
import { useAccount, waitForPlan } from '@/store/account';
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
        {t('Sobald deine Freundin {minGarments} Teile mit der App aufgenommen hat, bekommt ihr beide {bonusTryOns} Anproben extra.', {
          minGarments: REFERRAL.minGarments,
          bonusTryOns: REFERRAL.bonusTryOns,
        })}
      </Txt>
      {info?.giftMonth ? (
        <Txt variant="small" muted testID="invite-gift-rules">
          {t('Deine Freundin bekommt einen Monat Plus gratis. Schließt sie danach ein Abo ab, schenken wir dir auch einen Monat, bei bis zu {max} Freundinnen.', { max: MAX_INVITER_MONTHS })}
        </Txt>
      ) : null}
      <Txt variant="caption" testID="invite-rules">
        {t('Gutschrift frühestens einen Tag nach ihrem Start · für dich bei bis zu {maxCredits} Freundinnen', {
          maxCredits: REFERRAL.maxCreditsPerInviter,
        })}
      </Txt>
      {info ? (
        <>
          <View style={styles.codeRow}>
            <View style={styles.codeBox}>
              <Txt variant="caption">{t('Dein Code')}</Txt>
              <Txt style={styles.code} selectable testID="invite-code">
                {info.code}
              </Txt>
            </View>
            <Button
              testID="invite-share"
              small
              label={shared === 'copied' ? t('Kopiert') : shared === 'shared' ? t('Geteilt') : t('Weitergeben')}
              icon={shared ? 'checkmark' : 'share-outline'}
              onPress={() => {
                track('invite_share');
                void shareText(referralShareText(info.code, info.appUrl, !!info.giftMonth)).then(setShared);
              }}
            />
          </View>
          {info.capReached ? (
            <Txt variant="caption" testID="invite-cap">
              {t('Du hast alle {maxCredits} Bonus-Gutschriften bekommen. Deine Freundinnen erhalten ihren Bonus weiterhin.', {
                maxCredits: info.maxCredits ?? REFERRAL.maxCreditsPerInviter,
              })}
            </Txt>
          ) : null}
          {info.invited || info.pendingInvites ? (
            <Txt variant="caption" testID="invite-stats">
              {tp(info.invited, '{count} Freundin eingeladen', '{count} Freundinnen eingeladen')}
              {info.pendingInvites ? ` · ${tp(info.pendingInvites, '{count} wartet noch auf {minGarments} Teile', '{count} warten noch auf {minGarments} Teile', { minGarments: REFERRAL.minGarments })}` : ''}
            </Txt>
          ) : null}
          {info.redeemed ? (
            <Notice
              tone={info.redeemed.status === 'credited' ? 'success' : 'info'}
              icon={info.redeemed.status === 'credited' ? 'gift-outline' : 'hourglass-outline'}
              text={
                info.redeemed.status === 'credited'
                  ? t('Einladung eingelöst: {bonusTryOns} Anproben extra sind gutgeschrieben.', { bonusTryOns: REFERRAL.bonusTryOns })
                  : pendingText(info.redeemed)
              }
              style={styles.flush}
            />
          ) : null}
          {info.redeemed && info.giftMonth ? <InviteGift offer={info.inviteOffer ?? null} /> : null}
          {info.canRedeem && !entering ? (
            <TextLink testID="invite-enter" label={t('Einladungscode eingeben')} onPress={() => setEntering(true)} />
          ) : null}
          {info.canRedeem && entering ? (
            <View style={styles.enter}>
              <TextField
                testID="invite-input"
                accessibilityLabel={t('Einladungscode')}
                placeholder={`${t('z. B.')} K7QF2M`}
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={12}
                value={input}
                onChangeText={setInput}
                style={styles.input}
              />
              <Button testID="invite-redeem" small label={t('Einlösen')} loading={busy} disabled={input.trim().length < REFERRAL.codeLength} onPress={() => void redeem()} />
            </View>
          ) : null}
        </>
      ) : null}
      {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
    </View>
  );
}

/**
 * Geschenk der Eingeladenen: 1 Monat Plus gratis über das Einladungs-Angebot im Store (mit Zahlungsdaten, jederzeit
 * kündbar). Google: Angebot „einladung“ am Plus-Monatsabo; Apple: Angebotscode. Ohne Angebot im Store bleibt es weg.
 */
function InviteGift({ offer }: { offer: { iosCode: string | null; appleAppId: string | null } | null }) {
  const status = useAccount((s) => s.status);
  const free = status?.user.plan === 'free';
  const [special, setSpecial] = useState<SpecialOffer | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const ios = Platform.OS === 'ios';
  useEffect(() => {
    if (!free || ios || !purchasesAvailable()) return;
    let alive = true;
    void loadSpecialOffer('invite', 'plus', 'month').then((o) => alive && setSpecial(o));
    return () => {
      alive = false;
    };
  }, [free, ios]);
  if (!free || (ios ? !offer?.iosCode || !purchasesAvailable() : !special)) return null;
  const take = async () => {
    setBusy(true);
    setMessage(null);
    try {
      if (ios) {
        await redeemAppStoreCode(offer?.iosCode, offer?.appleAppId);
        return;
      }
      const result = await purchaseSpecial(special!, null);
      if (result.status === 'error') setMessage(result.message);
      if (result.status === 'ok') {
        setMessage(t('Danke! Plus wird freigeschaltet …'));
        await waitForPlan('plus');
      }
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.gift} testID="invite-gift">
      <Txt variant="headline">{t('Dein Geschenk: ein Monat Plus gratis')}</Txt>
      <Txt variant="small" muted>
        {special
          ? t('Danach {price} im Monat, jederzeit im Store kündbar.', { price: special.fullPriceString })
          : t('Danach zum regulären Preis, jederzeit im Store kündbar.')}
      </Txt>
      <Button testID="invite-gift-take" icon="gift-outline" label={t('Gratismonat starten')} loading={busy} onPress={() => void take()} />
      {message ? <Txt variant="caption">{message}</Txt> : null}
    </View>
  );
}

/** Hinweis, solange der eigene Bonus noch offen ist: erst die Teile, dann das Kontoalter. */
function pendingText(redeemed: { garments: number; readyAt?: number }): string {
  if (redeemed.garments < REFERRAL.minGarments) {
    return t('Einladung eingelöst. Der Bonus kommt, sobald du {minGarments} Teile mit der App aufgenommen hast (noch {remaining}).', {
      minGarments: REFERRAL.minGarments,
      remaining: REFERRAL.minGarments - redeemed.garments,
    });
  }
  return redeemed.readyAt && redeemed.readyAt > Date.now()
    ? t('Fast geschafft: Deine Anproben extra kommen ab morgen.')
    : t('Fast geschafft: Deine Anproben extra werden gleich gutgeschrieben.');
}

const styles = StyleSheet.create({
  box: { gap: spacing.md },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  codeBox: { flex: 1, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.surface },
  code: { ...typo.headline, letterSpacing: tracking.code },
  enter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  input: { flex: 1 },
  flush: { marginHorizontal: 0 },
  gift: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
});
