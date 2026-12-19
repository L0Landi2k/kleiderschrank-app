import { type StyleProp, type ViewStyle } from 'react-native';

import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { LayerStack, layersOn, type StackBase } from '@/components/studio/LayerStack';
import type { Garment } from '@/domain/types';

/** Lässt sich das Outfit vollständig am Modell zeigen? */
export function onModel(base: StackBase | null, garments: Garment[]): boolean {
  return !!base && garments.length > 0 && layersOn(garments, base.key).length === garments.length;
}

/**
 * Ein Outfit zeigen: angezogen am Modell, wenn das Modell da ist und jedes Teil dort eine Ebene hat, sonst als
 * Collage. Kostet nichts und wartet auf nichts.
 */
export function Look({
  base,
  garments,
  collage,
  style,
  label,
  testID,
}: {
  base: StackBase | null;
  garments: Garment[];
  /** Immer als Collage (z. B. wenn der Look daneben kein Modell hat: zwei gleiche Darstellungen wirken ruhiger). */
  collage?: boolean;
  style?: StyleProp<ViewStyle>;
  label?: string;
  testID?: string;
}) {
  const layers = base && !collage ? layersOn(garments, base.key) : [];
  if (base && onModel(base, garments) && !collage) return <LayerStack base={base} garments={layers} style={style} label={label} testID={testID} />;
  return <OutfitCollage garments={garments} aspect={null} layoutAspect={0.6} style={style} testID={testID} />;
}
