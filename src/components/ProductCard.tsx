import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { CATEGORY_LABEL, formatPrice } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, shadow, spacing } from '@/theme';

import { GarmentImage } from './GarmentImage';
import { Badge, ColorDot, Txt } from './ui';

/** Produktkarte im Stil eines Mode-Onlineshops. */
export const ProductCard = memo(function ProductCard({
  garment,
  inLaundry,
  onPress,
  onToggleFavorite,
}: {
  garment: Garment;
  /** Gerade in der Wäsche (`laundry.ts`): kleiner Tropfen auf dem Bild. */
  inLaundry?: boolean;
  onPress?: () => void;
  onToggleFavorite?: () => void;
}) {
  return (
    <Pressable
      testID={`garment-card-${garment.id}`}
      accessibilityRole="button"
      accessibilityLabel={garment.needsReview ? t('{name}, neu, noch nicht geprüft', { name: garment.name }) : inLaundry ? t('{name}, in der Wäsche', { name: garment.name }) : garment.name}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View>
        <GarmentImage garment={garment} style={styles.image} />
        {garment.needsReview ? <Badge testID={`garment-new-${garment.id}`} label={t('Neu')} tone="highlight" style={styles.badge} /> : null}
        {inLaundry ? (
          <View testID={`garment-laundry-${garment.id}`} style={styles.laundry}>
            <Ionicons name="water-outline" size={15} color={colors.textMuted} />
          </View>
        ) : null}
        {onToggleFavorite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={garment.favorite ? t('Favorit entfernen') : t('Als Favorit merken')}
            hitSlop={10}
            onPress={onToggleFavorite}
            style={styles.heart}>
            <Ionicons name={garment.favorite ? 'heart' : 'heart-outline'} size={18} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      {/* Feste Zeilen (Marke bzw. Art, Name, Farben + Preis), damit Karten einer Reihe bündig stehen. */}
      <View style={styles.meta}>
        <Txt variant="label" numberOfLines={1} style={[styles.brand, !garment.brand && styles.brandFallback]}>
          {garment.brand || CATEGORY_LABEL[garment.category]}
        </Txt>
        <Txt variant="small" numberOfLines={1} style={styles.name}>
          {garment.name}
        </Txt>
        <View style={styles.row}>
          <View style={styles.dots}>
            {garment.colors.slice(0, 3).map((c, i) => (
              <ColorDot key={`${c.hex}-${i}`} hex={c.hex} size={9} />
            ))}
          </View>
          {garment.price != null ? (
            <Txt variant="small" numberOfLines={1} style={styles.price}>
              {formatPrice(garment.price)}
            </Txt>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flex: 1 },
  image: { borderRadius: radius.xs },
  badge: { position: 'absolute', left: spacing.sm, top: spacing.sm },
  laundry: {
    position: 'absolute',
    left: spacing.sm,
    bottom: spacing.sm,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  heart: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
    ...shadow.sm,
  },
  meta: { paddingTop: spacing.sm, paddingHorizontal: spacing.xxs, gap: spacing.xxs },
  brand: { fontSize: 10, lineHeight: 13, letterSpacing: 1 },
  brandFallback: { color: colors.textMuted },
  name: { color: colors.text },
  price: { fontWeight: '600', flexShrink: 0 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 18 },
  dots: { flexDirection: 'row', gap: spacing.xs, flexShrink: 1 },
});
