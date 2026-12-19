import { type StyleProp, type ViewStyle } from 'react-native';

import type { Tuck } from '@/domain/styling';
import type { Garment } from '@/domain/types';
import { hasFit, studioBase } from '@/services/studio/fit';
import { useWardrobe } from '@/store/wardrobe';

import { LayerStack } from './LayerStack';

/** true, wenn jedes Teil eine aktuelle Studio-Ebene hat: Dann gibt es das Outfit sofort als Vorschau. */
export function usePreviewReady(garments: Garment[]): boolean {
  const profile = useWardrobe((s) => s.profile);
  const key = studioBase(profile).key;
  return garments.length > 0 && garments.every((g) => hasFit(g, key));
}

/**
 * Outfit sofort angezogen zeigen, ohne Wartezeit und ohne Kosten: die einmal angepassten Studio-Ebenen
 * deckungsgleich auf dem Studio-Modell (wie im Studio, nur ohne Wischen). Dient auf „Heute“ als Vorschau,
 * bis die fotorealistische Anprobe fertig ist.
 */
export function FittedPreview({ garments, tuck, style, testID }: { garments: Garment[]; tuck?: Tuck | null; style?: StyleProp<ViewStyle>; testID?: string }) {
  const profile = useWardrobe((s) => s.profile);
  const base = studioBase(profile);
  return <LayerStack base={base} garments={garments.filter((g) => hasFit(g, base.key))} tuck={tuck} style={style} testID={testID} />;
}
