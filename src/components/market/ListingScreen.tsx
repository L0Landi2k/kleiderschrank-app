import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Button, Card, Notice, Screen, Txt } from '@/components/ui';
import { formatCents } from '@/domain/market';
import { matchListing } from '@/domain/marketMatch';
import { CONDITION_LABEL } from '@/domain/resale';
import type { ShopProductInfo } from '@/domain/shopProduct';
import type { Condition } from '@/domain/types';
import { locale, t as tr } from '@/i18n';
import { buyListing, errorText, fetchListing, listingPhoto, RUNS_SIZE_LABEL, useMarket, WORN_FIT_LABEL, type Listing, type SellerProfile } from '@/services/market';
import { isShopTryOnAvailable, startShopTryOn } from '@/services/shop/tryOn';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { MAX_CONTENT_WIDTH, spacing } from '@/theme';

import { ListingPhoto, PriceLine, TopBar } from './parts';

/** Passform-Angaben des Verkäufers in die Form der Shop-Anprobe übersetzen (Größenhinweis). */
function productOf(l: Listing): ShopProductInfo {
  const t = l.traits;
  return {
    name: l.title,
    brand: t.brand,
    price: l.priceCents / 100,
    currency: 'EUR',
    material: t.material,
    fit: {
      cut: t.wornFit === 'tight' ? 'slim' : t.wornFit === 'loose' ? 'loose' : t.wornFit === 'regular' ? 'regular' : undefined,
      sizeAdvice: t.runsSize === 'small' ? 'larger' : t.runsSize === 'large' ? 'smaller' : t.runsSize === 'true' ? 'true' : undefined,
      notes: t.size ? [tr('Größe des Teils: {size}', { size: t.size })] : undefined,
    },
  };
}

export function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const garments = useActiveGarments();
  const prefs = useWardrobe((s) => s.prefs);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const status = useMarket((s) => s.status);
  const [data, setData] = useState<{ listing: Listing; seller: SellerProfile } | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState<'buy' | 'try' | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchListing(id)
      .then(setData)
      .catch((e) => setError(errorText(e)));
  }, [id]);

  if (!data) {
    return (
      <Screen>
        <TopBar title={tr('Inserat')} testID="listing" fallback="/market" />
        <View style={styles.content}>{error ? <Notice tone="error" text={error} /> : <Txt muted>{tr('Wird geladen …')}</Txt>}</View>
      </Screen>
    );
  }

  const { listing: l, seller } = data;
  const t = l.traits;
  const match = matchListing({ ...t, id: l.id }, garments, prefs, wardrobeType);
  const photos = [...(l.hasCover ? [0] : []), ...Array.from({ length: l.photoCount }, (_, i) => i + 1)];
  const available = l.status === 'active';

  const tryOn = async () => {
    setBusy('try');
    setError(undefined);
    try {
      const imageUri = await listingPhoto(l.id, l.hasCover ? 0 : 1);
      const tryId = await startShopTryOn({ imageUri, product: productOf(l) });
      router.push(`/shop/${tryId}` as never);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const buy = async () => {
    setBusy('buy');
    setError(undefined);
    try {
      const { orderId, checkoutUrl } = await buyListing(l.id);
      await WebBrowser.openBrowserAsync(checkoutUrl);
      router.replace({ pathname: '/market/order/[id]', params: { id: orderId } } as never);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const facts = [
    t.size && tr('Größe {size}', { size: t.size }),
    t.brand,
    t.condition && t.condition in CONDITION_LABEL ? tr('Zustand {condition}', { condition: CONDITION_LABEL[t.condition as Condition] }) : undefined,
    t.runsSize && RUNS_SIZE_LABEL[t.runsSize],
    t.wornFit && WORN_FIT_LABEL[t.wornFit],
    t.material,
  ].filter(Boolean);

  return (
    <Screen>
      <TopBar title={tr('Inserat')} testID="listing" fallback="/market" />
      <ScrollView contentContainerStyle={styles.content} testID="listing-scroll">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          {photos.map((n) => (
            <View key={n}>
              <ListingPhoto id={l.id} n={n} style={styles.photo} contain={n === 0} />
              <Txt variant="caption" muted>
                {n === 0 ? tr('KI-Darstellung') : tr('Foto {n}', { n })}
              </Txt>
            </View>
          ))}
        </ScrollView>

        <Txt variant="headline">{l.title}</Txt>
        <Txt variant="title">{formatCents(l.priceCents)}</Txt>
        <PriceLine priceCents={l.priceCents} shippingCents={l.shippingCents} />
        <Badge tone="success" icon="shield-checkmark-outline" label={tr('Käuferschutz inklusive')} />
        {facts.length ? <Txt variant="small">{facts.join(' · ')}</Txt> : null}
        {t.conditionNotes ? <Txt variant="small" muted>{tr('Hinweise: {notes}', { notes: t.conditionNotes })}</Txt> : null}
        {l.description ? <Txt>{l.description}</Txt> : null}

        <Card soft style={styles.card}>
          <Txt variant="label" muted>
            {tr('Passt zu dir?')}
          </Txt>
          {match.eligible ? null : <Txt variant="small">{tr('Die Größe weicht von deinen Teilen ab.')}</Txt>}
          {match.reasons.slice(0, 3).map((r) => (
            <Txt key={r} variant="small">
              {r}
            </Txt>
          ))}
        </Card>

        <Card soft style={styles.card}>
          <Txt variant="label" muted>
            {tr('Verkäufer')}
          </Txt>
          <Txt variant="small">
            {[
              seller.verified ? tr('Verifiziert') : tr('Noch nicht verifiziert'),
              tr('{count} Verkäufe', { count: seller.completedSales }),
              seller.completedSales ? tr('{rate} % Reklamationen', { rate: Math.round(seller.claimRate * 100) }) : undefined,
              seller.avgStars != null ? tr('{stars} Sterne ({ratings})', { stars: seller.avgStars.toFixed(1), ratings: seller.ratings }) : undefined,
              seller.memberSince ? tr('dabei seit {date}', { date: new Date(seller.memberSince).toLocaleDateString(locale(), { month: 'long', year: 'numeric' }) }) : undefined,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
        </Card>

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} /> : null}
        <Button
          testID="listing-tryon"
          variant="secondary"
          icon="body-outline"
          label={tr('Auf meinem Modell anprobieren')}
          onPress={() => void tryOn()}
          loading={busy === 'try'}
          disabled={!isShopTryOnAvailable()}
        />
        <Button
          testID="listing-buy"
          icon="bag-check-outline"
          label={available ? tr('Kaufen für {price}', { price: formatCents(l.priceCents + l.shippingCents) }) : tr('Nicht mehr verfügbar')}
          onPress={() => void buy()}
          loading={busy === 'buy'}
          disabled={!available || !status?.canTrade}
        />
        <Txt variant="caption" center>
          {tr('Dein Geld liegt sicher beim Zahlungsdienst, bis du das Teil geprüft hast. Nach der Zustellung hast du 3 Tage Zeit, ein Problem zu melden.')}
        </Txt>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  photos: { gap: spacing.sm },
  photo: { width: 220, height: 290 },
  card: { gap: spacing.xs },
});
