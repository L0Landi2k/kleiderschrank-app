import { Pressable, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { layoutCollage } from '@/domain/collage';
import type { Garment } from '@/domain/types';
import { colors } from '@/theme';

const pct = (v: number) => `${v}%` as DimensionValue;

/** Kompakte Collage der Teile eines Outfits auf Kachelgrund. */
export function OutfitCollage({
  garments,
  onPressGarment,
  aspect = 1,
  layoutAspect,
  style,
  testID,
}: {
  garments: Garment[];
  onPressGarment?: (garment: Garment) => void;
  /** Breite/Höhe der Collage; null = Größe kommt vom Eltern-Style. */
  aspect?: number | null;
  /** Seitenverhältnis für die Anordnung, wenn `aspect` null ist (Größe vom Eltern-Style). */
  layoutAspect?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const slots = layoutCollage(garments, aspect ?? layoutAspect ?? 1);
  return (
    <View testID={testID} style={[styles.box, aspect ? { aspectRatio: aspect } : null, style]}>
      {slots.map((s) => {
        const pos = {
          left: pct(s.left),
          top: pct(s.top),
          width: pct(s.width),
          height: pct(s.height),
        };
        const image = (
          <GarmentImage garment={s.garment} aspect={null} background="transparent" padding={0} style={styles.fill} />
        );
        return onPressGarment ? (
          <Pressable
            key={s.garment.id}
            accessibilityRole="button"
            accessibilityLabel={s.garment.name}
            onPress={() => onPressGarment(s.garment)}
            style={[styles.slot, pos]}>
            {image}
          </Pressable>
        ) : (
          <View key={s.garment.id} style={[styles.slot, pos]}>
            {image}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: '100%', backgroundColor: colors.tile, overflow: 'hidden' },
  slot: { position: 'absolute' },
  fill: { width: '100%', height: '100%' },
});
