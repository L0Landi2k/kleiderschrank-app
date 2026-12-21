import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LegalLinks } from '@/components/consent/LegalLinks';
import { Stepper } from '@/components/family/shared';
import { Badge, Button, Card, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import {
  FAMILY,
  PLAN_IDS,
  PLANS,
  familyPriceEur,
  STORE_TRIAL_LIMITS,
  formatEur,
  planFeatures,
  planRank,
  recommendedPlan,
  trialLeftLabel,
  yearlyPerMonth,
  yearlySavingPercent,
  type BillingPeriod,
  type Plan,
  type PlanId,
  type QuotaStatus,
} from '@/domain/plans';
import { locale, t, tp } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { loadStoreOffers, manageSubscriptionUrl, openCustomerCenter, purchase, purchasesAvailable, restorePurchases, type StoreOffer } from '@/services/purchases';
import { useTrackSeen } from '@/services/metrics';
import { useAccount, useTrial, waitForPlan } from '@/store/account';
import { useBackup } from '@/store/backup';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { ExtrasSection } from './ExtrasSection';
import { PlansOffers } from './OfferCards';
import { OfflineLine, QuotaBar } from './QuotaBar';
import { SummaryCard } from './SummaryCard';
import { useItemUsage, useWardrobeSummary } from './usage';

/**
 * Abo-Seite: was die Nutzerin aufgebaut hat, die drei Stufen mit Empfehlung und (mit Backend)
 * der Verbrauch. Gekauft wird über RevenueCat (App Store / Google Play), sobald die App aus dem Store
 * kommt und ein SDK-Schlüssel gesetzt ist; sonst ist der Button deaktiviert und ein Hinweis erklärt, warum.
 */
export function PlansScreen() {
  const router = useRouter();
  // Kennzahlen: Abo-Seite geöffnet, mit Herkunft (gesperrte Funktion bzw. direkt).
  const { from } = useLocalSearchParams<{ from?: string }>();
  useTrackSeen('plans_open', typeof from === 'string' ? from : 'direct');
  const status = useAccount((s) => s.status);
  const error = useAccount((s) => s.error);
  const backend = isBackendMode();
  const summary = useWardrobeSummary();
  const items = useItemUsage();
  const trial = useTrial();
  const introTrial = !!status?.user.introTrial;
  const signedOut = useBackup((s) => s.signedOut);
  const [period, setPeriod] = useState<BillingPeriod>('year');
  const store = useStore(status?.user.id ?? null);
  const ownChildren = status?.user.plan === 'family' ? (status.user.familyChildren ?? 1) : 1;
  const [children, setChildren] = useState(ownChildren);
  const shared = !!status?.user.sharedFrom;

  const currentId: PlanId | null = backend ? (status?.user.plan ?? 'free') : null;
  // Empfehlung nach Schrankgröße: mit Backend die angerechneten eigenen Teile, im Prototyp der sichtbare Schrank.
  const count = items ? items.used : summary.items;
  const suggested = recommendedPlan(count);
  const recommended = currentId && planRank(currentId) > planRank(suggested) ? currentId : suggested;
  const reason = recommendReason(recommended, count);
  const quotas: QuotaStatus[] = [
    ...(items ? [items] : []),
    ...(status?.quotas ?? []).filter((q) => q.limit != null && q.limit > 0 && (q.key === 'tryOns' || q.key === 'shopPhotos' || q.key === 'styleChat')),
  ];
  const maxSaving = Math.max(...PLAN_IDS.map((id) => yearlySavingPercent(PLANS[id]) ?? 0));

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile' as never));

  return (
    <Screen background={colors.canvas}>
      <View style={styles.topBar}>
        <IconButton testID="plans-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
          {t('Abo')}
        </Txt>
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="plans-scroll">
        <View style={styles.intro}>
          <Txt variant="display">{trial?.expired ? t('Mach weiter, wo du aufgehört hast.') : t('Dein ganzer Kleiderschrank. Jeden Tag das passende Outfit.')}</Txt>
          <Txt muted>{t('Mit Plus passt alles hinein, was du besitzt: als einheitliche Shop-Fotos, zum Anprobieren im Studio und mit Vorschlägen für das Wetter von heute.')}</Txt>
        </View>

        {backend && !signedOut ? (
          <View style={styles.block}>
            <PlansOffers />
          </View>
        ) : null}

        {summary.items > 0 ? (
          <View style={styles.block}>
            <Txt variant="label" style={styles.blockTitle}>
              {t('Das hast du dir aufgebaut')}
            </Txt>
            <SummaryCard hideWhenEmpty title={t('Dein Schrank')} />
          </View>
        ) : null}

        {/* Abgemeldet: Verbrauch gehört zum umgezogenen Konto – nicht veraltet anzeigen. */}
        {backend && !signedOut ? (
          <View style={styles.block} testID="plans-usage">
            <Txt variant="label" style={styles.blockTitle}>
              {trial ? t('Deine Testphase: {left}', { left: trialLeftLabel(trial) }) : currentId === 'free' ? t('Du nutzt Tuckly kostenlos') : status?.user.storeTrial ? t('Deine Probezeit mit {plan}', { plan: PLANS[currentId ?? 'plus'].label }) : t('Dein Abo: {plan}', { plan: PLANS[currentId ?? 'free'].label })}
            </Txt>
            <Card>
              {quotas.map((q) => (
                <QuotaBar key={q.key} quota={q} />
              ))}
              {status && quotas.some((q) => !q.lifetime && !q.yearly && q.key !== 'items') ? (
                <Txt variant="caption">{t('Anproben und Stil-Fragen füllen sich am {date} wieder auf.', { date: new Date(status.resetAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })}</Txt>
              ) : null}
              {error ? <OfflineLine /> : null}
            </Card>
          </View>
        ) : null}

        <View style={styles.block}>
          <View style={styles.toggle} accessibilityRole="radiogroup">
            <PeriodOption testID="billing-year" label={t('Jährlich')} selected={period === 'year'} onPress={() => setPeriod('year')} saving={maxSaving} />
            <PeriodOption testID="billing-month" label={t('Monatlich')} selected={period === 'month'} onPress={() => setPeriod('month')} />
          </View>
        </View>

        <View style={[styles.block, { gap: spacing.md }]}>
          {PLAN_IDS.map((id) => (
            <PlanCard
              key={id}
              // Familie: Preis hängt an der Zahl der Kinder.
              plan={id === 'family' ? { ...PLANS.family, priceMonthEur: familyPriceEur(children, 'month'), priceYearEur: familyPriceEur(children, 'year') } : PLANS[id]}
              period={period}
              // Einstiegs-Probezeit/Geschenkmonat ist kein Store-Abo: Plus bleibt kaufbar (sonst kein Weg ins Abo).
              current={!signedOut && !introTrial && id === currentId && !trial?.expired && (id !== 'family' || shared || children === ownChildren)}
              recommended={id === recommended && id !== currentId}
              reason={reason}
              offer={shared && id === 'family' ? undefined : store.offers.find((o) => o.plan === id && o.period === period && (id !== 'family' || (o.children ?? 1) === children))}
              currentPeriod={introTrial ? null : (status?.user.billingPeriod ?? null)}
              busy={store.busy}
              onBuy={(offer) => void store.buy(offer, status?.user.plan ?? 'free', status?.user.billingPeriod ?? null, ownChildren)}
              children={id === 'family' ? children : undefined}
              onChildren={id === 'family' && !shared ? setChildren : undefined}
              note={id === 'family' && shared ? t('Läuft über das Abo deines Partners oder deiner Partnerin.') : undefined}
              message={store.message && store.messagePlan === id ? store.message : null}
            />
          ))}
          {store.message && !store.messagePlan ? <Notice tone={store.message.tone} text={store.message.text} /> : null}
          {store.available ? null : (
          <View style={styles.storeNote} testID="plans-store-note">
            <Ionicons name="time-outline" size={18} color={colors.highlight} />
            <Txt variant="small" style={{ flex: 1 }}>
              {backend
                ? t('Das Abo startet mit der Veröffentlichung im App Store und bei Google Play.')
                : t('Das Abo startet mit der Veröffentlichung im App Store und bei Google Play. Bis dahin nutzt du alles kostenlos.')}
            </Txt>
          </View>
          )}
        </View>

        {/* Zusatzkäufe (Anproben-Paket, Modell-Wechsel, Abo verschenken): nur wenn der Server sie freigibt. */}
        {backend && !signedOut ? <ExtrasSection /> : null}

        <View style={[styles.block, styles.footer]}>
          <FooterLine icon="shield-checkmark-outline" text={t('Wird ein Limit erreicht oder endet ein Abo, geht nichts verloren: Alle Teile bleiben und sind mit dem nächsten Abo sofort wieder da.')} />
          <FooterLine icon="refresh-outline" text={t('Jederzeit kündbar über den App Store bzw. Google Play.')} />
          <Txt variant="caption" style={{ paddingLeft: spacing.xl + spacing.xs }}>
            {t('Preise inkl. MwSt. Maßgeblich ist der Preis im Store.')}
          </Txt>
          {store.offers.some((o) => o.freeTrialDays) ? (
            <Txt variant="caption" style={{ paddingLeft: spacing.xl + spacing.xs }} testID="plans-trial-note">
              {t('Die Gratis-Probezeit gibt es einmal. Kündigst du sie nicht mindestens 24 Stunden vor ihrem Ende im Store, beginnt danach das Abo zum angegebenen Preis. In der Probezeit bekommen die ersten {items} Teile ein Shop-Foto und du hast {tryOns} Anproben; dein ganzer Schrank folgt mit der ersten Zahlung.', { items: STORE_TRIAL_LIMITS.shopPhotos, tryOns: STORE_TRIAL_LIMITS.tryOns.count })}
            </Txt>
          ) : null}
          {store.available ? (
            <Txt variant="caption" style={{ paddingLeft: spacing.xl + spacing.xs }}>
              {t('Das Abo verlängert sich automatisch um die gewählte Laufzeit, wenn du es nicht mindestens 24 Stunden vor Ablauf im Store kündigst.')}
            </Txt>
          ) : null}
          <View style={styles.links}>
            {store.available ? <TextLink testID="plans-restore" label={t('Käufe wiederherstellen')} disabled={store.busy} onPress={() => void store.restore()} /> : null}
            {store.available && currentId && currentId !== 'free' ? (
              <TextLink
                testID="plans-manage"
                label={t('Abo verwalten')}
                // Kundencenter (RevenueCat): Kündigen mit Grund und passendem Angebot; sonst die Abo-Seite im Store.
                onPress={() =>
                  void openCustomerCenter().then(async (shown) => {
                    if (shown) return void useAccount.getState().refresh();
                    const url = await manageSubscriptionUrl();
                    if (url) await Linking.openURL(url);
                  })
                }
              />
            ) : null}
          </View>
          <LegalLinks />
        </View>
      </ScrollView>
    </Screen>
  );
}

/** Ein Satz, warum diese Stufe passt. */
function recommendReason(id: PlanId, count: number): string {
  const max = PLANS[id].limits.maxItems;
  if (count === 0) return t('Mit {plan} passt dein ganzer Schrank hinein: Platz für {max} Teile.', { plan: PLANS[id].label, max });
  const teile = tp(count, '1 Teil', '{count} Teile');
  return t('Dein Schrank hat {teile}. Mit {plan} ist Platz für {max}, also genug Luft für alles, was noch dazukommt.', { teile, plan: PLANS[id].label, max });
}

function PeriodOption({ label, selected, onPress, saving, testID }: { label: string; selected: boolean; onPress: () => void; saving?: number; testID: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={saving ? t('{label}, bis zu {saving} % günstiger', { label, saving }) : label}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={[styles.option, selected && styles.optionOn]}>
      <Txt variant="button" style={{ color: selected ? colors.onAccent : colors.text }}>
        {label}
      </Txt>
      {saving ? <Badge label={t('bis {saving} % günstiger', { saving })} tone="highlight" style={selected ? styles.badgeOnDark : undefined} /> : null}
    </Pressable>
  );
}

/**
 * Store-Angebote laden und kaufen. Nach dem Kauf wartet die Seite, bis der Server das Abo kennt
 * (Webhook von RevenueCat), damit Limits sofort passen.
 */
function useStore(accountId: string | null) {
  const available = purchasesAvailable() && !!accountId;
  const [offers, setOffers] = useState<StoreOffer[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error' | 'info'; text: string } | null>(null);
  // Meldung zum Kauf direkt an der Karte zeigen, die angetippt wurde (unten in der Liste wäre sie außer Sicht).
  const [messagePlan, setMessagePlan] = useState<PlanId | null>(null);

  useEffect(() => {
    if (!available) return;
    let alive = true;
    loadStoreOffers()
      .then((list) => alive && setOffers(list))
      .catch(() => alive && setMessage({ tone: 'error', text: t('Die Abo-Angebote konnten gerade nicht geladen werden. Bitte später noch einmal öffnen.') }));
    return () => {
      alive = false;
    };
  }, [available, accountId]);

  const buy = async (offer: StoreOffer, plan: PlanId, period: BillingPeriod | null, children = 1) => {
    setBusy(true);
    setMessage(null);
    setMessagePlan(offer.plan);
    try {
      const result = await purchase(offer, { plan, period, children });
      if (result.status === 'cancelled') return;
      if (result.status === 'error') {
        setMessage({ tone: 'error', text: result.message });
        return;
      }
      setMessage({ tone: 'info', text: t('Danke! Dein Abo wird freigeschaltet …') });
      const arrived = await waitForPlan(offer.plan);
      setMessage(
        arrived
          ? { tone: 'success', text: t('{plan} ist aktiv. Viel Freude mit deinem ganzen Schrank!', { plan: PLANS[offer.plan].label }) }
          : { tone: 'info', text: t('Der Kauf hat geklappt. Die Freischaltung dauert noch einen Moment und erscheint hier automatisch.') },
      );
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    setBusy(true);
    setMessage(null);
    setMessagePlan(null);
    try {
      const active = await restorePurchases();
      if (active) await useAccount.getState().refresh();
      setMessage(active ? { tone: 'success', text: t('Dein Abo ist wieder mit diesem Konto verbunden.') } : { tone: 'info', text: t('Zu deinem Store-Konto wurde kein aktives Abo gefunden.') });
    } catch {
      setMessage({ tone: 'error', text: t('Käufe konnten gerade nicht geprüft werden. Bitte später noch einmal versuchen.') });
    } finally {
      setBusy(false);
    }
  };

  return { available, offers, busy, message, messagePlan, buy, restore };
}

function PlanCard({
  plan,
  period,
  current,
  recommended,
  reason,
  offer,
  currentPeriod,
  busy,
  onBuy,
  children,
  onChildren,
  note,
  message,
}: {
  plan: Plan;
  period: BillingPeriod;
  current: boolean;
  recommended: boolean;
  reason: string;
  offer?: StoreOffer;
  currentPeriod: BillingPeriod | null;
  busy: boolean;
  onBuy: (offer: StoreOffer) => void;
  /** Nur Familie: gewählte Zahl der Kinder (mit `onChildren` änderbar). */
  children?: number;
  onChildren?: (n: number) => void;
  note?: string;
  message?: { tone: 'success' | 'error' | 'info'; text: string } | null;
}) {
  const saving = yearlySavingPercent(plan);
  const paid = plan.priceMonthEur != null && plan.priceYearEur != null;
  const price = !paid ? t('0 €') : period === 'year' ? (yearlyPerMonth(plan) ?? '') : (offer?.priceString ?? formatEur(plan.priceMonthEur ?? 0));
  // Mit Store-Angebot gilt dessen Preis (Landeswährung, Store-Aktionen).
  const yearPrice = offer?.priceString ?? formatEur(plan.priceYearEur ?? 0);
  const priceNote = !paid
    ? t('Dauerhaft kostenlos')
    : offer?.freeTrialDays
      ? t('{days} Tage gratis, danach {price}', { days: offer.freeTrialDays, price: period === 'year' ? t('{price} im Jahr', { price: yearPrice }) : t('{price} im Monat', { price: offer.priceString }) })
      : period === 'year'
      ? saving
        ? t('{price} im Jahr · {saving} % günstiger als monatlich', { price: yearPrice, saving })
        : t('{price} im Jahr', { price: yearPrice })
      : t('Monatlich kündbar');
  // Gleiche Stufe, andere Laufzeit: Wechsel anbieten.
  const switchPeriod = current && offer && currentPeriod && currentPeriod !== period;
  return (
    <View style={[styles.card, recommended && styles.cardRecommended, current && styles.cardCurrent]} testID={`plan-card-${plan.id}`}>
      {recommended || current ? (
        <View style={styles.badges}>
          {recommended ? <Badge label={t('Empfohlen für dich')} tone="highlight" icon="star" testID="plan-recommended" /> : null}
          {current ? <Badge label={t('Aktuell')} tone="dark" testID="plan-current-badge" /> : null}
        </View>
      ) : null}
      <View style={styles.cardHead}>
        <View style={{ flex: 1 }}>
          <Txt variant="headline">{plan.label}</Txt>
          <Txt variant="small" muted>
            {plan.tagline}
          </Txt>
        </View>
        <View style={styles.price}>
          <Txt variant="headline" testID={`plan-price-${plan.id}`}>
            {price}
          </Txt>
          {paid ? <Txt variant="caption">{t('im Monat')}</Txt> : null}
        </View>
      </View>
      <Txt variant="caption">{note ?? priceNote}</Txt>
      {children != null && onChildren ? (
        <View style={styles.children} testID="plan-family-children">
          <View style={{ flex: 1 }}>
            <Txt variant="small">{tp(children, 'Ein Kind', '{count} Kinder')}</Txt>
            <Txt variant="caption">{t('Jedes weitere Kind {price} im Monat', { price: formatEur(period === 'year' ? Math.round((FAMILY.extraChildEur.year / 12) * 100) / 100 : FAMILY.extraChildEur.month) })}</Txt>
          </View>
          <Stepper testID="plan-children" label={t('Zahl der Kinder')} value={children} max={FAMILY.maxChildren} onChange={onChildren} />
        </View>
      ) : null}
      {recommended ? (
        <Txt variant="small" style={{ color: colors.highlight }} testID="plan-recommend-reason">
          {reason}
        </Txt>
      ) : null}
      <View style={{ gap: spacing.xs }}>
        {planFeatures(plan).map((f) => (
          <View key={f} style={styles.feature}>
            <Ionicons name="checkmark" size={16} color={colors.like} style={{ marginTop: 1 }} />
            <Txt variant="small" style={{ flex: 1 }}>
              {f}
            </Txt>
          </View>
        ))}
      </View>
      {paid && (!current || switchPeriod) ? (
        offer ? (
          <Button
            testID={`plan-buy-${plan.id}`}
            small
            variant={recommended ? 'primary' : 'outline'}
            label={switchPeriod ? (period === 'year' ? t('Auf jährlich wechseln') : t('Auf monatlich wechseln')) : offer.freeTrialDays ? t('{days} Tage gratis testen', { days: offer.freeTrialDays }) : t('{plan} wählen', { plan: plan.label })}
            loading={busy}
            disabled={busy}
            onPress={() => onBuy(offer)}
          />
        ) : (
          <Button testID={`plan-buy-${plan.id}`} small variant={recommended ? 'primary' : 'outline'} label={t('Bald verfügbar')} disabled />
        )
      ) : null}
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
    </View>
  );
}

function FooterLine({ icon, text }: { icon: 'shield-checkmark-outline' | 'refresh-outline'; text: string }) {
  return (
    <View style={styles.feature}>
      <Ionicons name={icon} size={18} color={colors.textMuted} />
      <Txt variant="small" muted style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52, gap: spacing.xs },
  iconBtn: { width: 44, height: 44 },
  content: { paddingBottom: spacing.xxl * 2, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  intro: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm },
  block: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm },
  blockTitle: { paddingHorizontal: spacing.xs, color: colors.textMuted },
  toggle: { flexDirection: 'row', backgroundColor: colors.surfacePressed, borderRadius: radius.lg, padding: spacing.xs, gap: spacing.xs },
  option: {
    flex: 1,
    minHeight: 56,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
  },
  optionOn: { backgroundColor: colors.accent },
  badgeOnDark: { backgroundColor: colors.highlightBg },
  card: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm, borderWidth: 1, borderColor: colors.bg },
  cardRecommended: { borderColor: colors.highlight, borderWidth: 1.5 },
  cardCurrent: { borderColor: colors.accent },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  cardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  price: { alignItems: 'flex-end' },
  feature: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  children: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs },
  storeNote: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', backgroundColor: colors.highlightBg, borderRadius: radius.md, padding: spacing.md },
  footer: { gap: spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, paddingLeft: spacing.xl + spacing.xs },
});
