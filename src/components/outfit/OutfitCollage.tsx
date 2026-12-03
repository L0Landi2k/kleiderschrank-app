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

/** Spalte der Collage in Prozent der Breite. */
interface Column {
  left: number;
  width: number;
}

/** Relatives Gewicht (Höhe) und Höchsthöhe in Prozent je Kategorie innerhalb einer Spalte. */
const WEIGHT: Record<Category, number> = { outerwear: 1.6, tops: 1, dresses: 1, bottoms: 1.15, shoes: 1, bags: 1, jewelry: 0.6, accessories: 0.7 };
const MAX_HEIGHT: Partial<Record<Category, number>> = { shoes: 40, bags: 40, jewelry: 24, accessories: 28 };
/** Taschen und Accessoires sitzen etwas schmaler in ihrer Spalte. */
const INSET: Partial<Record<Category, number>> = { bags: 0.12, jewelry: 0.22, accessories: 0.2 };

/**
 * Teile untereinander in eine Spalte setzen: Höhen nach Gewicht, kleine Teile gedeckelt,
 * übriger Platz verteilt sich oben und unten, damit die Spalte optisch mittig sitzt.
 */
function stack(col: Column, items: Garment[], gap = 2, top = 3, bottom = 97): Slot[] {
  if (!items.length) return [];
  const single = items.length === 1;
  const from = single ? top + 3 : top;
  const avail = (single ? bottom - 3 : bottom) - from - gap * (items.length - 1);
  const sum = items.reduce((n, g) => n + WEIGHT[g.category], 0);
  const heights = items.map((g) => Math.min((avail * WEIGHT[g.category]) / sum, MAX_HEIGHT[g.category] ?? 100));
  const used = heights.reduce((n, h) => n + h, 0) + gap * (items.length - 1);
  let y = from + (avail + gap * (items.length - 1) - used) / 2;
  return items.map((g, i) => {
    const inset = col.width * (INSET[g.category] ?? 0);
    const slot = { garment: g, left: col.left + inset, width: col.width - 2 * inset, top: y, height: heights[i] };
    y += heights[i] + gap;
    return slot;
  });
}

/**
 * Flatlay-Anordnung, abhängig vom Seitenverhältnis der Fläche (Breite/Höhe):
 * - hochkant/quadratisch: links die Hauptteile (Oberteil über Unterteil bzw. Kleid),
 *   rechts Jacke, Tasche bzw. Accessoire und Schuhe untereinander;
 * - quer: drei Spalten – Jacke | Hauptteile | Tasche und Schuhe –, damit breite Kacheln gefüllt sind.
 */
export function layoutCollage(items: Garment[], aspect = 1): Slot[] {
  const top = first(items, 'tops');
  const bottom = first(items, 'bottoms');
  const dress = first(items, 'dresses');
  const outer = first(items, 'outerwear');
  const shoes = first(items, 'shoes');
  // Die Tasche bekommt den Platz zwischen Jacke und Schuhen; ein Accessoire rückt dann nach unten links.
  const acc = first(items, 'bags') ?? first(items, 'jewelry') ?? first(items, 'accessories');
  const wide = aspect >= 1.2;

  const main: Garment[] = dress ? [dress] : ([top, bottom].filter(Boolean) as Garment[]);
  const small = [acc, shoes].filter(Boolean) as Garment[];
  const slots: Slot[] = [];
  // Unterteil zuerst zeichnen, damit das Oberteil den Bund überdeckt (leichte Überlappung).
  const pushMain = (col: Column) => slots.push(...stack(col, main, -2).reverse());

  if (!main.length) {
    // Nur Nebenteile (z. B. gespeicherte Kombination aus Jacke und Schuhen): eine mittige Spalte.
    const rest = [outer, ...small].filter(Boolean) as Garment[];
    slots.push(...stack(wide ? { left: 30, width: 40 } : { left: 20, width: 60 }, rest));
  } else if (wide && outer && small.length) {
    slots.push(...stack({ left: 2, width: 31 }, [outer], 2, 6, 94));
    pushMain({ left: 34, width: 32 });
    slots.push(...stack({ left: 67, width: 31 }, small, 4, 6, 94));
  } else if (outer || small.length) {
    const side = [outer, ...small].filter(Boolean) as Garment[];
    pushMain(wide ? { left: 8, width: 44 } : { left: 3, width: 55 });
    slots.push(...stack(wide ? { left: 54, width: 40 } : { left: 60, width: 37 }, side, 3));
  } else {
    pushMain(wide ? { left: 25, width: 50 } : { left: 18, width: 64 });
  }

  // Weitere Accessoires (gespeicherte Outfits dürfen mehrere haben) klein unten links.
  const extra = items.filter((g) => (g.category === 'accessories' || g.category === 'bags' || g.category === 'jewelry') && g !== acc).slice(0, 2);
  extra.forEach((g, i) => slots.push({ garment: g, left: 3 + i * 16, top: 82, width: 15, height: 15 }));
  return slots;
}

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
