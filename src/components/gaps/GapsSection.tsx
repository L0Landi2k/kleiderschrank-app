import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Txt } from '@/components/ui';
import { formatMoney } from '@/domain/catalog';
import type { PartnerOffer } from '@/domain/partners';
import type { Garment } from '@/domain/types';
import { wardrobeGaps, type WardrobeGap } from '@/domain/wardrobeGaps';
import { t } from '@/i18n';
import { usePartnerOffers } from '@/services/partners';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, spacing } from '@/theme';

import { GapImage } from './GapImage';

/** So viele eigene Teile zeigt die Karte als kleine Bilder. */
const MINI = 4;
const CARD_MAX = 280;

/**
 * „Was dir fehlt“: drei Basics, die mit dem vorhandenen Schrank die meisten neuen Kombinationen ergeben, als große
 * Karten mit Beispielbild. Holt sich alles selbst und lässt sich so auf jeder Seite einsetzen; antippen → `/gap/<id>`.
 */
export function GapsSection() {
  const garments = useWardrobe((s) => s.garments);
  const type = useWardrobe((s) => s.profile.wardrobeType);
  const gaps = wardrobeGaps(garments, type);
  const offers = usePartnerOffers(
    gaps.map((g) => g.id),
    type,
  );
  const { width } = useWindowDimensions();
  if (!gaps.length) return null;
  const byId = new Map(garments.map((g) => [g.id, g]));
  // Die nächste Karte schaut am Rand hervor, damit man sieht, dass es weitergeht.
  const cardWidth = Math.min(CARD_MAX, Math.round(width * 0.68));
  return (
    <View style={styles.section} testID="wardrobe-gaps">
      <View style={styles.head}>
        <Txt variant="headline">{t('Was dir fehlt')}</Txt>
        <Txt variant="small" muted>
          {t('Diese Basics würden mit deinem Schrank die meisten neuen Kombinationen ergeben:')}
        </Txt>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} snapToInterval={cardWidth + spacing.md} decelerationRate="fast">
        {gaps.map((gap) => (
          <GapCard
            key={gap.id}
            gap={gap}
            width={cardWidth}
            partners={gap.partnerIds.slice(0, MINI).flatMap((id) => byId.get(id) ?? [])}
            offers={offers[gap.id] ?? []}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function GapCard({ gap, width, partners, offers }: { gap: WardrobeGap; width: number; partners: Garment[]; offers: PartnerOffer[] }) {
  const cheapest = offers.length ? offers.reduce((a, b) => (b.priceCents < a.priceCents ? b : a)) : undefined;
  return (
    <Pressable
      testID={`gap-${gap.id}`}
      accessibilityRole="button"
      accessibilityLabel={t('{name}, passt zu {count} deiner Teile. Ansehen', { name: gap.label, count: gap.partners })}
      onPress={() => router.push(`/gap/${gap.id}`)}
      style={({ pressed }) => [styles.card, { width }, pressed && { opacity: opacity.pressed }]}>
      <GapImage id={gap.id} label={gap.label} aspect={1} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Txt variant="title" style={{ flex: 1 }} numberOfLines={2}>
            {gap.label}
          </Txt>
          <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textMuted} />
        </View>
        <Txt variant="small" style={{ color: colors.highlight }}>
          {t('passt zu {count} deiner Teile', { count: gap.partners })}
        </Txt>
        <View style={styles.minis}>
          {partners.map((g) => (
            <GarmentImage key={g.id} garment={g} aspect={1} padding={spacing.xs} style={styles.mini} />
          ))}
        </View>
        {cheapest ? (
          <Txt variant="caption" testID={`gap-offer-${gap.id}`}>
            {t('Anzeige · ab {price} bei {shop}', { price: formatMoney(cheapest.priceCents, cheapest.currency), shop: cheapest.partner })}
          </Txt>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: spacing.xl, gap: spacing.md },
  head: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  row: { paddingHorizontal: spacing.lg, gap: spacing.md },
  card: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  body: { padding: spacing.md, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  minis: { flexDirection: 'row', gap: spacing.xs, paddingTop: spacing.xs },
  mini: { flex: 1, maxWidth: `${100 / MINI}%`, width: undefined, borderRadius: radius.sm },
});
