import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { yearlyOfferTitle } from '@/domain/nudges';
import { winBackDue, yearlySwitchSaving, yearlySwitchStage, type YearlySwitchStage } from '@/domain/offers';
import { formatEur, PLANS, type PlanId } from '@/domain/plans';
import { locale, t, tp } from '@/i18n';
import { useTrackSeen } from '@/services/metrics';
import { loadSpecialOffer, purchasesAvailable, purchaseSpecial, type SpecialOffer, type SpecialOfferKind } from '@/services/purchases';
import { useAccount, waitForPlan } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

/**
 * Angebote aus dem Store, die zur Lage der Kundin passen: Jahresabo-Wechsel (Monat 1 und 3 auf „Heute“, sonst auf
 * der Abo-Seite) und das Rückhol-Angebot für Ehemalige. Fehlt das Angebot im Store, erscheint nichts.
 */

function useSpecial(kind: SpecialOfferKind | null, plan: PlanId | null, period: 'month' | 'year'): SpecialOffer | null {
  const [special, setSpecial] = useState<SpecialOffer | null>(null);
  const available = purchasesAvailable();
  useEffect(() => {
    if (!kind || !plan || plan === 'free' || !available) return;
    let alive = true;
    void loadSpecialOffer(kind, plan, period).then((o) => alive && setSpecial(o));
    return () => {
      alive = false;
    };
  }, [kind, plan, period, available]);
  return kind ? special : null;
}

/** Ersparnis gegenüber 11 Monatszahlungen, nur wenn der Store-Preis in Euro ist. */
function savingText(special: SpecialOffer, plan: PlanId): string | null {
  if (!special.priceString.includes('€')) return null;
  const offerEur = special.discount?.price ?? (special.option ? (special.option.pricingPhases[0]?.price.amountMicros ?? 0) / 1e6 : undefined);
  const saving = yearlySwitchSaving(plan, PLANS[plan].priceMonthEur, offerEur);
  return saving ? formatEur(saving) : null;
}

function useBuy(special: SpecialOffer | null, target: PlanId) {
  const status = useAccount((s) => s.status);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const buy = async () => {
    if (!special) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await purchaseSpecial(special, status ? { plan: status.user.plan, period: status.user.billingPeriod } : null);
      if (result.status === 'error') setMessage(result.message);
      if (result.status === 'ok') {
        setMessage(t('Danke! Dein Abo wird umgestellt …'));
        await waitForPlan(target);
        setMessage(t('Erledigt. Danke, dass du dabei bleibst!'));
      }
    } finally {
      setBusy(false);
    }
  };
  return { busy, message, buy };
}

/** Steht auf „Heute“ das Jahresabo-Angebot an? (Monat 1 bzw. 3, nicht weggeklickt, Store bietet es an.) */
export function useYearlyOfferDue(): { stage: YearlySwitchStage; special: SpecialOffer } | null {
  const user = useAccount((s) => s.status?.user);
  const seen = useWardrobe((s) => s.profile.yearlyOfferSeen);
  const stage = user ? yearlySwitchStage(user, Date.now(), seen) : null;
  const plan = stage && user ? user.plan : null;
  const special = useSpecial(stage ? 'yearlySwitch' : null, plan, 'year');
  return stage && special ? { stage, special } : null;
}

/** Karte auf „Heute“: Wechsel aufs Jahresabo, mit Preis und Ersparnis aus dem Store. */
export function YearlyOfferCard({ stage, special }: { stage: YearlySwitchStage; special: SpecialOffer }) {
  const plan = useAccount((s) => s.status?.user.plan) ?? 'plus';
  const setProfile = useWardrobe((s) => s.setProfile);
  const { busy, message, buy } = useBuy(special, plan);
  const later = () => {
    const seen = useWardrobe.getState().profile.yearlyOfferSeen ?? [];
    setProfile({ yearlyOfferSeen: [...seen, stage] });
  };
  const saving = savingText(special, plan);
  useTrackSeen('offer_seen', `yearly_${stage}`);
  return (
    <View style={styles.box} testID="yearly-offer">
      <Txt variant="title">{yearlyOfferTitle(stage)}</Txt>
      <Txt variant="small" muted>
        {saving
          ? t('Wechsle aufs Jahresabo: die nächsten 11 Monate für {price}, du sparst {saving}.', { price: special.priceString, saving })
          : t('Wechsle aufs Jahresabo: die nächsten 11 Monate für {price}.', { price: special.priceString })}
      </Txt>
      <View style={styles.row}>
        <Button testID="yearly-offer-take" small icon="sparkles-outline" label={t('Zum Jahresabo wechseln')} loading={busy} onPress={() => void buy()} />
        <Button testID="yearly-offer-later" small variant="ghost" label={t('Später')} onPress={later} />
      </View>
      {message ? <Txt variant="caption">{message}</Txt> : null}
    </View>
  );
}

/**
 * Abo-Seite: passende Angebote und Geschenke oben. Jahresabo-Wechsel für Monatskundinnen jederzeit (die Hinweise
 * darauf kommen nur zweimal), Rückhol-Angebot für Ehemalige, Geschenkmonat und Gutschriften aus Einladungen.
 */
export function PlansOffers() {
  const status = useAccount((s) => s.status);
  const user = status?.user;
  const monthly = !!user && (user.plan === 'plus' || user.plan === 'premium') && user.billingPeriod === 'month' && !user.storeTrial && !user.sharedFrom;
  const winBack = !!user && winBackDue(user, Date.now());
  const yearly = useSpecial(monthly ? 'yearlySwitch' : null, user?.plan ?? null, 'year');
  const comeBack = useSpecial(winBack ? 'winBack' : null, winBack ? 'plus' : null, 'month');
  const yearlyBuy = useBuy(yearly, user?.plan ?? 'plus');
  const comeBackBuy = useBuy(comeBack, 'plus');
  const gift = user?.giftUntil && user.giftUntil > Date.now() ? new Date(user.giftUntil).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) : null;
  const rewards = status?.rewards;
  useTrackSeen('offer_seen', 'win_back', !!comeBack);
  useTrackSeen('offer_seen', 'yearly_plans', !!yearly);
  if (!yearly && !comeBack && !gift && !rewards?.months && !rewards?.owed) return null;
  const saving = yearly && user ? savingText(yearly, user.plan) : null;
  return (
    <View style={{ gap: spacing.md }} testID="plans-offers">
      {gift ? (
        <View style={styles.box} testID="plans-gift">
          <Txt variant="headline">{user?.giftKind === 'partner' ? t('Geschenkt zum Verknüpfen: Plus bis {date}', { date: gift }) : t('Geschenkt fürs Einladen: Plus bis {date}', { date: gift })}</Txt>
          <Txt variant="small" muted>
            {t('Danach geht es kostenlos weiter, deine Teile bleiben. Mit einem Abo behältst du alles.')}
          </Txt>
        </View>
      ) : null}
      {rewards?.months || rewards?.owed ? (
        <Txt variant="small" muted testID="plans-rewards">
          {[
            rewards.months ? tp(rewards.months, 'Fürs Einladen hast du einen Gratismonat bekommen. Danke!', 'Fürs Einladen hast du {count} Gratismonate bekommen. Danke!') : '',
            rewards.owed ? tp(rewards.owed, 'Ein Gratismonat folgt, sobald dein laufendes Abo endet.', '{count} Gratismonate folgen, sobald dein laufendes Abo endet.') : '',
          ]
            .filter(Boolean)
            .join(' ')}
        </Txt>
      ) : null}
      {yearly && user ? (
        <View style={styles.box} testID="plans-yearly-switch">
          <Txt variant="headline">{t('Aufs Jahresabo wechseln')}</Txt>
          <Txt variant="small" muted>
            {saving
              ? t('Die nächsten 11 Monate für {price} statt monatlich, du sparst {saving}.', { price: yearly.priceString, saving })
              : t('Die nächsten 11 Monate für {price} statt monatlich.', { price: yearly.priceString })}
          </Txt>
          <Button testID="plans-yearly-switch-take" small icon="sparkles-outline" label={t('Zum Jahresabo wechseln')} loading={yearlyBuy.busy} onPress={() => void yearlyBuy.buy()} />
          {yearlyBuy.message ? <Txt variant="caption">{yearlyBuy.message}</Txt> : null}
        </View>
      ) : null}
      {comeBack ? (
        <View style={styles.box} testID="plans-win-back">
          <Txt variant="headline">{t('Schön, dass du wieder da bist')}</Txt>
          <Txt variant="small" muted>
            {t('Dein Schrank ist noch komplett da. Hol dir Plus zurück: der erste Monat für {price}, danach {full} im Monat, jederzeit kündbar.', { price: comeBack.priceString, full: comeBack.fullPriceString })}
          </Txt>
          <Button testID="plans-win-back-take" small icon="sparkles-outline" label={t('Plus zurückholen')} loading={comeBackBuy.busy} onPress={() => void comeBackBuy.buy()} />
          {comeBackBuy.message ? <Txt variant="caption">{comeBackBuy.message}</Txt> : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.sm, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
  row: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginTop: spacing.xs },
});
