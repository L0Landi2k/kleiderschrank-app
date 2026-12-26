import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Badge, Button, SectionTitle, Txt } from '@/components/ui';
import { formatMoney } from '@/domain/catalog';
import type { PartnerOffer } from '@/domain/partners';
import type { ShopProductInfo } from '@/domain/shopProduct';
import { t } from '@/i18n';
import { offerImageUrl, openOffer } from '@/services/partners';
import { colors, iconSize, opacity, radius, spacing } from '@/theme';

/**
 * Angebote der Shop-Partner zu einem Basic. Werbung ist als solche gekennzeichnet (jede Karte trägt „Anzeige“) und
 * erklärt, woran wir verdienen. Ohne Angebote erscheint nichts.
 */
export function OfferList({ offers }: { offers: PartnerOffer[] }) {
  const [error, setError] = useState<string | null>(null);
  if (!offers.length) return null;

  const open = (offer: PartnerOffer) => {
    setError(null);
    openOffer(offer).catch((e: unknown) => setError(e instanceof Error ? e.message : t('Der Shop lässt sich gerade nicht öffnen.')));
  };
  const tryOn = (offer: PartnerOffer) => {
    const product: ShopProductInfo = { name: offer.title, brand: offer.brand, price: offer.priceCents / 100, currency: offer.currency };
    router.push({ pathname: '/shop', params: { image: offerImageUrl(offer), product: JSON.stringify(product) } });
  };

  return (
    <View testID="gap-offers">
      <SectionTitle>{t('Passende Angebote')}</SectionTitle>
      <Txt variant="small" muted style={styles.intro} testID="offers-intro">
        {t('Antippen öffnet den Shop. Kaufst du dort, bekommt Tuckly eine Provision, der Preis bleibt gleich.')}
      </Txt>
      <View style={styles.grid}>
        {offers.map((o) => (
          <View key={o.id} style={styles.item}>
            <Pressable
              testID={`offer-${o.id}`}
              accessibilityRole="link"
              accessibilityLabel={t('Anzeige: {name} bei {shop}, {price}. Shop öffnen', { name: o.title, shop: o.partner, price: formatMoney(o.priceCents, o.currency) })}
              onPress={() => open(o)}
              style={({ pressed }) => [styles.product, pressed && { opacity: opacity.pressed }]}>
              <View style={styles.tile}>
                <Image source={{ uri: offerImageUrl(o) }} style={styles.image} contentFit="contain" transition={120} />
                <Badge label={t('Anzeige')} style={styles.badge} />
              </View>
              <Txt variant="caption" numberOfLines={1}>
                {[o.brand, o.partner].filter((x, i, l) => x && l.indexOf(x) === i).join(' · ')}
              </Txt>
              <Txt variant="small" numberOfLines={2}>
                {o.title}
              </Txt>
              <View style={styles.prices}>
                <Txt variant="button">{formatMoney(o.priceCents, o.currency)}</Txt>
                {o.oldPriceCents ? (
                  <Txt variant="caption" style={styles.oldPrice}>
                    {formatMoney(o.oldPriceCents, o.currency)}
                  </Txt>
                ) : null}
                <Ionicons name="open-outline" size={iconSize.sm} color={colors.textMuted} style={styles.openIcon} />
              </View>
            </Pressable>
            {o.tryOn ? <Button testID={`offer-try-${o.id}`} small variant="outline" label={t('Echt anziehen')} onPress={() => tryOn(o)} style={styles.tryOn} /> : null}
          </View>
        ))}
      </View>
      {error ? (
        <Txt variant="small" style={styles.note}>
          {error}
        </Txt>
      ) : null}
      <Txt variant="caption" style={styles.note} testID="offers-disclosure">
        {t('Was dir fehlt und die Reihenfolge der Angebote hängen nicht von der Provision ab. Preise können sich im Shop geändert haben.')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.lg, justifyContent: 'space-between', rowGap: spacing.lg },
  item: { width: '48%' },
  intro: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  product: { gap: spacing.xxs },
  tile: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.tile, marginBottom: spacing.xs },
  image: { flex: 1 },
  badge: { position: 'absolute', left: spacing.sm, top: spacing.sm, backgroundColor: colors.bg },
  prices: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  openIcon: { marginLeft: 'auto', alignSelf: 'center' },
  tryOn: { marginTop: spacing.sm },
  oldPrice: { textDecorationLine: 'line-through' },
  note: { paddingHorizontal: spacing.lg, paddingTop: spacing.md },
});
