import { Pressable, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import type { Category, Garment } from '@/domain/types';
import { colors } from '@/theme';

interface Slot {
  garment: Garment;
  /** Prozentwerte relativ zur Collage. */
  left: number;
  top: number;
  width: number;
  height: number;
}

const first = (items: Garment[], cat: Category) => items.find((g) => g.category === cat);

/**
 * Flatlay-Anordnung: links die Hauptteile (Oberteil über Unterteil bzw. Kleid),
 * rechts Jacke, Tasche bzw. Accessoire und Schuhe untereinander.
 */
export function layoutCollage(items: Garment[]): Slot[] {
  const top = first(items, 'tops');
  const bottom = first(items, 'bottoms');
  const dress = first(items, 'dresses');
  const outer = first(items, 'outerwear');
  const shoes = first(items, 'shoes');
  // Die Tasche bekommt den Platz zwischen Jacke und Schuhen; ein Accessoire rückt dann nach unten links.
  const acc = first(items, 'bags') ?? first(items, 'accessories');
  const slots: Slot[] = [];

  const hasRight = !!(outer || shoes || acc);
  const L = hasRight ? { left: 3, width: 56 } : { left: 18, width: 64 };
  const R = { left: 60, width: 37 };

  if (dress) slots.push({ garment: dress, ...L, top: 4, height: 92 });
  if (!dress && top && bottom) {
    slots.push({ garment: bottom, ...L, top: 46, height: 51 });
    slots.push({ garment: top, ...L, top: 3, height: 45 });
  } else if (!dress && (top || bottom)) {
    slots.push({ garment: (top ?? bottom)!, ...L, top: 6, height: 88 });
  }

  // Rechte Spalte von oben nach unten füllen.
  if (outer && acc && shoes) {
    slots.push({ garment: outer, ...R, top: 3, height: 47 });
    slots.push({ garment: acc, left: R.left + 5, width: R.width - 10, top: 51, height: 21 });
    slots.push({ garment: shoes, ...R, top: 72, height: 25 });
  } else if (outer && shoes) {
    slots.push({ garment: outer, ...R, top: 3, height: 55 });
    slots.push({ garment: shoes, ...R, top: 64, height: 31 });
  } else if (outer && acc) {
    slots.push({ garment: outer, ...R, top: 3, height: 60 });
    slots.push({ garment: acc, left: R.left + 6, width: R.width - 12, top: 68, height: 24 });
  } else if (acc && shoes) {
    slots.push({ garment: acc, left: R.left + 6, width: R.width - 12, top: 10, height: 28 });
    slots.push({ garment: shoes, ...R, top: 56, height: 34 });
  } else if (outer) {
    slots.push({ garment: outer, ...R, top: 6, height: 70 });
  } else if (shoes) {
    slots.push({ garment: shoes, ...R, top: 58, height: 34 });
  } else if (acc) {
    slots.push({ garment: acc, left: R.left + 6, width: R.width - 12, top: 10, height: 28 });
  }

  // Weitere Accessoires (gespeicherte Outfits dürfen mehrere haben) klein unten links.
  const extra = items.filter((g) => (g.category === 'accessories' || g.category === 'bags') && g !== acc).slice(0, 2);
  extra.forEach((g, i) => slots.push({ garment: g, left: 3 + i * 16, top: 82, width: 15, height: 15 }));
  return slots;
}

const pct = (v: number) => `${v}%` as DimensionValue;

/** Kompakte Collage der Teile eines Outfits auf Kachelgrund. */
export function OutfitCollage({
  garments,
  onPressGarment,
  aspect = 1,
  style,
  testID,
}: {
  garments: Garment[];
  onPressGarment?: (garment: Garment) => void;
  /** Breite/Höhe der Collage; null = Größe kommt vom Eltern-Style. */
  aspect?: number | null;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const slots = layoutCollage(garments);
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
