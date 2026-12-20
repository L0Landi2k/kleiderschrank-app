import { useEffect, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { Button, Card, Notice, TextLink, Txt } from '@/components/ui';
import { GIFTS, giftLabel, packDescription, packLabel, PACKS, packsToOffer, type GiftId, type PackId } from '@/domain/extras';
import { locale, t } from '@/i18n';
import { fetchExtras, type GiftCodeInfo } from '@/services/backend/api';
import { loadExtraOffers, purchaseExtra, purchasesAvailable, type ExtraOffer } from '@/services/purchases';
import { useAccount } from '@/store/account';
import { colors, radius, spacing } from '@/theme';

/**
 * Zusatzkäufe (src/domain/extras.ts): Anproben-Paket und Modell-Wechsel für Abonnentinnen, Abo verschenken für alle.
 * Sichtbar nur, wenn der Server sie meldet (`/v1/me` → `extras`), Käufe möglich sind und der Store das Produkt kennt.
 */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function useExtraOffers(productIds: readonly string[], enabled: boolean): ExtraOffer[] {
  const [offers, setOffers] = useState<ExtraOffer[]>([]);
  const available = purchasesAvailable();
  const key = productIds.join(',');
  useEffect(() => {
    if (!enabled || !available) return;
    let alive = true;
    void loadExtraOffers(key.split(',')).then((o) => alive && setOffers(o));
    return () => {
      alive = false;
    };
  }, [key, enabled, available]);
  return enabled ? offers : [];
}

const offerFor = (offers: readonly ExtraOffer[], productId: string) => offers.find((o) => o.productId.split(':')[0] === productId);

/** Nach dem Kauf: Der Server bucht per Webhook, das dauert ein paar Sekunden. */
async function waitForAccount(check: () => boolean): Promise<boolean> {
  for (let i = 0; i < 6; i++) {
    await sleep(i === 0 ? 1500 : 2500);
    await useAccount.getState().refresh();
    if (check()) return true;
  }
  return false;
}

function quotaLimit(key: 'tryOns' | 'avatars'): number {
  return useAccount.getState().status?.quotas.find((q) => q.key === key)?.limit ?? 0;
}

function usePackBuy() {
  const [busy, setBusy] = useState<PackId | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);
  const buy = async (id: PackId, offer: ExtraOffer) => {
    if (busy) return;
    setBusy(id);
    setMessage(null);
    try {
      const key = PACKS[id].grants.tryOns ? 'tryOns' : 'avatars';
      const before = quotaLimit(key);
      const result = await purchaseExtra(offer);
      if (result.status === 'error') setMessage({ tone: 'warning', text: result.message });
      if (result.status !== 'ok') return;
      setMessage({ tone: 'success', text: t('Danke! Wird gutgeschrieben …') });
      const done = await waitForAccount(() => quotaLimit(key) > before);
      setMessage(
        done
          ? { tone: 'success', text: id === 'tryOns20' ? t('Erledigt: 20 Extra-Anproben sind da.') : t('Erledigt: Du kannst dein Modell noch einmal wechseln.') }
          : { tone: 'warning', text: t('Der Kauf ist durch, die Gutschrift dauert etwas länger. Schau gleich noch einmal vorbei.') },
      );
    } finally {
      setBusy(null);
    }
  };
  return { busy, message, buy };
}

/** Kurzer Hinweis, wenn die Anproben verbraucht sind (unter der Anprobe). */
export function TryOnPackHint({ testID = 'pack-hint' }: { testID?: string }) {
  const status = useAccount((s) => s.status);
  const enabled = !!status?.extras?.packs;
  const show = !!status && packsToOffer({ enabled, plan: status.user.plan, introTrial: status.user.introTrial, quotas: status.quotas }).includes('tryOns20');
  const left = status?.quotas.find((q) => q.key === 'tryOns');
  const offers = useExtraOffers([PACKS.tryOns20.productId], show);
  const { busy, message, buy } = usePackBuy();
  const offer = offerFor(offers, PACKS.tryOns20.productId);
  if (!show || !offer || !left || left.limit == null || left.used < left.limit) return message ? <Notice tone={message.tone} text={message.text} /> : null;
  return (
    <View testID={testID} style={styles.hint}>
      <Txt variant="small" style={{ flex: 1 }}>
        {t('Anproben für diesen Monat verbraucht.')}
      </Txt>
      <Button testID={`${testID}-buy`} small variant="secondary" label={t('20 für {price}', { price: offer.priceString })} loading={busy === 'tryOns20'} onPress={() => void buy('tryOns20', offer)} />
    </View>
  );
}

/** Abo-Seite: Pakete (mit Abo) und Abo verschenken. */
export function ExtrasSection() {
  const status = useAccount((s) => s.status);
  const packsOn = !!status?.extras?.packs && !!status && status.user.plan !== 'free' && !status.user.introTrial;
  const giftsOn = !!status?.extras?.gifts;
  const packOffers = useExtraOffers(
    Object.values(PACKS).map((p) => p.productId),
    packsOn,
  );
  const giftOffers = useExtraOffers(
    Object.values(GIFTS).map((g) => g.productId),
    giftsOn,
  );
  if (!status || (!packsOn && !giftsOn)) return null;
  // Was gerade knapp ist, steht oben.
  const urgent = packsToOffer({ enabled: packsOn, plan: status.user.plan, introTrial: status.user.introTrial, quotas: status.quotas });
  const packIds = (Object.keys(PACKS) as PackId[]).sort((a, b) => Number(urgent.includes(b)) - Number(urgent.includes(a)));
  return (
    <>
      {packsOn && packOffers.length ? <PackList ids={packIds} offers={packOffers} /> : null}
      {giftsOn ? <GiftBlock offers={giftOffers} /> : null}
    </>
  );
}

function PackList({ ids, offers }: { ids: PackId[]; offers: ExtraOffer[] }) {
  const { busy, message, buy } = usePackBuy();
  return (
    <View style={styles.block} testID="extras-packs">
      <Txt variant="label" style={styles.blockTitle}>
        {t('Mehr dazu, ohne Abo-Wechsel')}
      </Txt>
      <Card style={{ gap: spacing.md }}>
        {ids.map((id) => {
          const offer = offerFor(offers, PACKS[id].productId);
          if (!offer) return null;
          return (
            <View key={id} style={styles.row}>
              <View style={{ flex: 1, gap: spacing.xs }}>
                <Txt variant="body" style={styles.strong}>{packLabel(id)}</Txt>
                <Txt variant="small" muted>
                  {packDescription(id)}
                </Txt>
              </View>
              <Button testID={`extras-buy-${id}`} small label={offer.priceString} loading={busy === id} disabled={!!busy} onPress={() => void buy(id, offer)} />
            </View>
          );
        })}
        {message ? <Notice tone={message.tone} text={message.text} /> : null}
      </Card>
    </View>
  );
}

function GiftBlock({ offers }: { offers: ExtraOffer[] }) {
  const [codes, setCodes] = useState<GiftCodeInfo[] | null>(null);
  const [busy, setBusy] = useState<GiftId | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; text: string } | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchExtras()
      .then((r) => alive && setCodes(r.giftCodes))
      .catch(() => alive && setCodes([]));
    return () => {
      alive = false;
    };
  }, []);

  const buy = async (id: GiftId, offer: ExtraOffer) => {
    if (busy) return;
    setBusy(id);
    setMessage(null);
    try {
      const before = codes?.length ?? 0;
      const result = await purchaseExtra(offer);
      if (result.status === 'error') setMessage({ tone: 'warning', text: result.message });
      if (result.status !== 'ok') return;
      setMessage({ tone: 'success', text: t('Danke! Dein Gutschein wird erstellt …') });
      for (let i = 0; i < 6; i++) {
        await sleep(i === 0 ? 1500 : 2500);
        const next = await fetchExtras().catch(() => null);
        if (next && next.giftCodes.length > before) {
          setCodes(next.giftCodes);
          setMessage({ tone: 'success', text: t('Dein Gutschein ist fertig. Teile den Code, eingelöst wird er unter Profil → Abo → „Code einlösen“.') });
          return;
        }
      }
      setMessage({ tone: 'warning', text: t('Der Kauf ist durch, der Gutschein dauert etwas länger. Schau gleich noch einmal vorbei.') });
    } finally {
      setBusy(null);
    }
  };

  const share = (c: GiftCodeInfo) =>
    void Share.share({
      message: t('Ich schenke dir {gift} bei Tuckly! Lade die App und löse den Code unter Profil → Abo → „Code einlösen“ ein: {code}', {
        gift: c.gift ? giftLabel(c.gift) : t('ein Abo'),
        code: c.code,
      }),
    }).catch(() => undefined);

  const available = (Object.keys(GIFTS) as GiftId[]).filter((id) => offerFor(offers, GIFTS[id].productId));
  if (!available.length && !codes?.length) return null;
  return (
    <View style={styles.block} testID="extras-gifts">
      <Txt variant="label" style={styles.blockTitle}>
        {t('Tuckly verschenken')}
      </Txt>
      <Card style={{ gap: spacing.md }}>
        {available.length ? (
          <Txt variant="small" muted>
            {t('Einmal zahlen, kein Abo: Du bekommst einen Code, den du weitergibst. Er gilt ein Jahr lang.')}
          </Txt>
        ) : null}
        {available.map((id) => {
          const offer = offerFor(offers, GIFTS[id].productId)!;
          return (
            <View key={id} style={styles.row}>
              <Txt variant="body" style={[styles.strong, { flex: 1 }]}>
                {giftLabel(id)}
              </Txt>
              <Button testID={`extras-gift-${id}`} small variant="secondary" label={offer.priceString} loading={busy === id} disabled={!!busy} onPress={() => void buy(id, offer)} />
            </View>
          );
        })}
        {message ? <Notice tone={message.tone} text={message.text} /> : null}
        {codes?.length ? (
          <View style={{ gap: spacing.sm }} testID="extras-gift-codes">
            <Txt variant="label">{t('Deine Gutscheine')}</Txt>
            {codes.map((c) => (
              <View key={c.code} style={styles.codeRow}>
                <View style={{ flex: 1 }}>
                  <Txt variant="body" selectable style={[styles.strong, { letterSpacing: 1 }]}>
                    {c.code}
                  </Txt>
                  <Txt variant="caption">
                    {[c.gift ? giftLabel(c.gift) : null, giftStatusLabel(c)].filter(Boolean).join(' · ')}
                  </Txt>
                </View>
                {c.status === 'open' ? <TextLink testID={`extras-share-${c.code}`} label={t('Code teilen')} onPress={() => share(c)} /> : null}
              </View>
            ))}
          </View>
        ) : null}
      </Card>
    </View>
  );
}

function giftStatusLabel(c: GiftCodeInfo): string {
  switch (c.status) {
    case 'open':
      return t('gültig bis {date}', { date: new Date(c.expiresAt).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }) });
    case 'redeemed':
      return t('eingelöst');
    case 'expired':
      return t('abgelaufen');
    case 'revoked':
      return t('erstattet');
  }
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: spacing.lg, paddingTop: spacing.xl, gap: spacing.sm },
  blockTitle: { paddingHorizontal: spacing.xs, color: colors.textMuted },
  strong: { fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xs, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface },
});
