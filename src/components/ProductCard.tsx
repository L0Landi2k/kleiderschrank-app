import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatPrice } from '@/domain/catalog';
import type { Garment } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

import { GarmentImage } from './GarmentImage';
import { Badge, ColorDot, Txt } from './ui';

/** Produktkarte im Stil eines Mode-Onlineshops. */
export const ProductCard = memo(function ProductCard({
  garment,
  onPress,
  onToggleFavorite,
}: {
  garment: Garment;
  onPress?: () => void;
  onToggleFavorite?: () => void;
}) {
  return (
    <Pressable
      testID={`garment-card-${garment.id}`}
      accessibilityRole="button"
      accessibilityLabel={garment.needsReview ? `${garment.name}, neu, noch nicht geprüft` : garment.name}
      onPress={onPress}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      <View>
        <GarmentImage garment={garment} style={styles.image} />
        {garment.needsReview ? <Badge testID={`garment-new-${garment.id}`} label="Neu" tone="highlight" style={styles.badge} /> : null}
        {onToggleFavorite ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={garment.favorite ? 'Favorit entfernen' : 'Als Favorit merken'}
            hitSlop={10}
            onPress={onToggleFavorite}
            style={styles.heart}>
            <Ionicons name={garment.favorite ? 'heart' : 'heart-outline'} size={18} color={colors.text} />
          </Pressable>
        ) : null}
      </View>
      <View style={styles.meta}>
        {garment.brand ? (
          <Txt variant="label" numberOfLines={1}>
            {garment.brand}
          </Txt>
        ) : null}
        <Txt variant="small" numberOfLines={1} style={styles.name}>
          {garment.name}
        </Txt>
        <View style={styles.row}>
          <View style={styles.dots}>
            {garment.colors.slice(0, 3).map((c, i) => (
              <ColorDot key={`${c.hex}-${i}`} hex={c.hex} size={10} />
            ))}
          </View>
          {garment.price != null ? <Txt variant="small" style={styles.price}>{formatPrice(garment.price)}</Txt> : null}
        </View>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flex: 1 },
  image: { borderRadius: radius.xs },
  badge: { position: 'absolute', left: spacing.sm, top: spacing.sm },
  heart: {
    position: 'absolute',
    right: spacing.sm,
    bottom: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlayLight,
  },
  meta: { paddingTop: spacing.sm + 2, paddingHorizontal: 2, gap: 3 },
  name: { color: colors.text },
  price: { fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2, minHeight: 18 },
  dots: { flexDirection: 'row', gap: 4 },
});
