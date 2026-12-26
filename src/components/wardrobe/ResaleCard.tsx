import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import { useState } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Txt } from '@/components/ui';
import { formatPrice } from '@/domain/catalog';
import { BRAND_TIER_LABEL, CONDITION_LABEL, estimateResale, formatRange, listingText, newPriceLine, sourceHost } from '@/domain/resale';
import type { Garment } from '@/domain/types';
import { quantityOf } from '@/domain/quantity';
import { t } from '@/i18n';
import { useMarketEnabled } from '@/services/market';
import { PlusRow } from '@/components/account/PlusRow';
import { useFeature } from '@/store/account';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { parsePrice } from './GarmentForm';
import { TextField } from './fields';

/** Seiten, auf denen man eine Anzeige aufgibt. */
const PLATFORMS = [
  { id: 'vinted', label: 'Vinted', url: 'https://www.vinted.de/items/new' },
  { id: 'ebay', label: 'eBay', url: 'https://www.ebay.de/sl/sell' },
  { id: 'kleinanzeigen', label: 'Kleinanzeigen', url: 'https://www.kleinanzeigen.de/p-anzeige-aufgeben-schritt2.html' },
] as const;

/**
 * Wertschätzung eines Teils. Im Schrank eine kompakte Zeile („Wert ca. 10–16 €“);
 * bei aussortierten Teilen zusätzlich die Verkaufshilfe mit fertigem Anzeigentext.
 */
export function ResaleCard({ garment }: { garment: Garment }) {
  const estimate = estimateResale(garment);
  const archived = !!garment.archivedAt;
  const [copied, setCopied] = useState(false);
  const [soldText, setSoldText] = useState('');
  const listing = listingText(garment);
  const source = garment.newPriceCheck?.source;
  const market = useMarketEnabled();
  const router = useRouter();
  const valueIncluded = useFeature('value');

  const share = async () => {
    const message = `${listing.title}\n\n${listing.body}\n\n${t('Preis: {price} €', { price: listing.price })}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(message);
      } else {
        await Share.share({ message, title: listing.title });
      }
      setCopied(true);
    } catch {
      // Abgebrochen: nichts zu tun.
    }
  };

  const sold = parsePrice(soldText);
  const saveSold = () => {
    if (sold == null) return;
    useWardrobe.getState().updateGarment(garment.id, { soldPrice: sold });
    setSoldText('');
  };

  // Kostenlose Stufe: statt der Schätzung eine ruhige Zeile zum Abo. Verkauftes bleibt eintragbar, sobald das Abo läuft.
  if (!valueIncluded) return <PlusRow feature="value" testID="resale-locked" text={t('Was ist dieses Teil noch wert? Die Schätzung gibt es mit Plus.')} />;

  return (
    <Card soft style={styles.card} testID="resale-card">
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          <Txt variant="label" muted>
            {archived ? t('Verkaufshilfe') : quantityOf(garment) > 1 ? t('Geschätzter Wert je Stück') : t('Geschätzter Wert')}
          </Txt>
          <Txt variant="headline" testID="resale-range">
            {formatRange(estimate)}
          </Txt>
        </View>
        <Ionicons name="pricetag-outline" size={22} color={colors.highlight} />
      </View>
      <Txt variant="caption">
        {t('{details}. Vorsichtige Schätzung für den Verkauf aus zweiter Hand, keine Garantie.', {
          details: [t('Zustand {condition}', { condition: CONDITION_LABEL[estimate.condition] }), BRAND_TIER_LABEL[estimate.tier]].join(' · '),
        })}
      </Txt>
      <View style={styles.newPrice}>
        <Txt variant="caption" testID="resale-new-price" style={{ flexShrink: 1 }}>
          {newPriceLine(estimate, garment.newPriceCheck)}
        </Txt>
        {estimate.basis === 'web' && source ? (
          <Chip
            testID="resale-new-price-source"
            icon="open-outline"
            label={sourceHost(source) ?? t('Quelle')}
            onPress={() => void Linking.openURL(source).catch(() => undefined)}
          />
        ) : null}
      </View>
      {garment.conditionNotes ? <Txt variant="caption">{t('Aufgefallen: {notes}', { notes: garment.conditionNotes })}</Txt> : null}

      {archived ? (
        garment.soldPrice != null ? (
          <View style={styles.soldRow}>
            <Ionicons name="checkmark-circle" size={18} color={colors.like} />
            <Txt variant="small" style={{ flex: 1 }} testID="resale-sold">
              {t('Verkauft für {price}', { price: formatPrice(garment.soldPrice) })}
            </Txt>
            <Chip testID="resale-sold-undo" label={t('Ändern')} onPress={() => useWardrobe.getState().updateGarment(garment.id, { soldPrice: undefined })} />
          </View>
        ) : (
          <>
            <View style={styles.listing}>
              <Txt variant="small" style={{ fontWeight: '600' }}>
                {listing.title}
              </Txt>
              <Txt variant="small" muted>
                {listing.body}
              </Txt>
              <Txt variant="small" style={{ fontWeight: '600' }}>
                {t('Preisvorschlag: {price} €', { price: listing.price })}
              </Txt>
            </View>
            {market ? (
              <Button
                testID="resale-market"
                small
                icon="storefront-outline"
                label={t('Im Tuckly-Marktplatz verkaufen')}
                onPress={() => router.push({ pathname: '/market/sell', params: { garment: garment.id } } as never)}
              />
            ) : null}
            <Button
              testID="resale-share"
              small
              label={copied ? (Platform.OS === 'web' ? t('Anzeigentext kopiert') : t('Anzeigentext geteilt')) : Platform.OS === 'web' ? t('Anzeigentext kopieren') : t('Anzeigentext teilen oder kopieren')}
              icon={copied ? 'checkmark' : 'copy-outline'}
              onPress={share}
            />
            <View style={styles.platforms}>
              {PLATFORMS.map((p) => (
                <Chip key={p.id} testID={`resale-open-${p.id}`} icon="open-outline" label={p.label} onPress={() => void Linking.openURL(p.url).catch(() => undefined)} />
              ))}
            </View>
            <TextField
              testID="resale-sold-input"
              accessibilityLabel={t('Verkauft für, Betrag in Euro')}
              value={soldText}
              onChangeText={setSoldText}
              onSubmitEditing={saveSold}
              placeholder={t('Verkauft? Erlös eintragen, z. B. 13')}
              keyboardType="decimal-pad"
              returnKeyType="done"
              right={sold != null ? <Chip testID="resale-sold-save" label={t('Speichern')} selected onPress={saveSold} /> : <Txt muted>€</Txt>}
            />
          </>
        )
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: spacing.lg, gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  listing: { gap: spacing.xs, padding: spacing.md, backgroundColor: colors.bg, borderRadius: radius.md },
  platforms: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  newPrice: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  soldRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
