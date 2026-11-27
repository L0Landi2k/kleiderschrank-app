import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import type { Garment } from '@/domain/types';
import { colors, TILE_ASPECT } from '@/theme';

/**
 * Einheitliche Produktkachel: freigestelltes Teil mittig auf hellem Grund,
 * immer im selben Seitenverhältnis und mit demselben Rand.
 */
export function GarmentImage({
  garment,
  style,
  background = colors.tile,
  padding = '9%',
  aspect = TILE_ASPECT,
}: {
  garment: Pick<Garment, 'imageUri' | 'name'>;
  style?: StyleProp<ViewStyle>;
  background?: string;
  padding?: ViewStyle['padding'];
  /** Seitenverhältnis der Kachel; null = Größe kommt vom Eltern-Style. */
  aspect?: number | null;
}) {
  return (
    <View style={[styles.tile, { backgroundColor: background, padding }, aspect ? { aspectRatio: aspect } : null, style]}>
      <Image
        source={{ uri: garment.imageUri }}
        style={styles.image}
        contentFit="contain"
        transition={120}
        accessibilityLabel={garment.name}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: '100%', overflow: 'hidden' },
  image: { flex: 1, width: '100%', height: '100%' },
});
