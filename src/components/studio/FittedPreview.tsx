import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';

import type { Tuck } from '@/domain/styling';
import type { Category, Garment } from '@/domain/types';
import { t } from '@/i18n';
import { hasFit, studioBase } from '@/services/studio/fit';
import { useWardrobe } from '@/store/wardrobe';
import { colors } from '@/theme';

import { fitCanvas, layerOrderFor, tuckedOrder, tuckLine, tuckSpan } from './layout';
import { TuckedClip } from './TuckedClip';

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
  const [area, setArea] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== area.width || height !== area.height) setArea({ width, height });
  };
  const byCategory: Partial<Record<Category, Garment>> = {};
  for (const g of garments) if (hasFit(g, base.key)) byCategory[g.category] = g;
  const bottoms = byCategory.bottoms?.fitted;
  const tuckedAt = tuck === 'in' && byCategory.tops && bottoms ? tuckLine(bottoms.box, bottoms.waist) : null;
  const order = tuckedAt != null ? tuckedOrder(layerOrderFor(byCategory)) : layerOrderFor(byCategory);
  const { width: W, height: H } = fitCanvas(area.width, area.height, base.aspect);
  return (
    <View style={[styles.box, style]} onLayout={onLayout} testID={testID} accessibilityLabel={t('Vorschau: Outfit am Studio-Modell')}>
      {W > 0 ? (
        <View style={{ width: W, height: H }}>
          <Image source={base.source} style={StyleSheet.absoluteFill} contentFit="fill" accessibilityLabel={t('Studio-Modell')} />
          {order.map((category) => {
            const layer = byCategory[category]?.fitted;
            if (!layer) return null;
            const content = (
              <>
                {layer.halo ? (
                  <Image source={{ uri: layer.halo.uri }} style={boxStyle(layer.halo.box, W, H)} contentFit="fill" transition={120} />
                ) : null}
                <Image source={{ uri: layer.uri }} style={boxStyle(layer.box, W, H)} contentFit="fill" transition={120} />
              </>
            );
            if (category === 'tops' && tuckedAt != null && bottoms) {
              return (
                <TuckedClip key={category} W={W} H={H} line={tuckedAt} span={tuckSpan(bottoms.box, bottoms.waistSpan)}>
                  {content}
                </TuckedClip>
              );
            }
            return (
              <View key={category} style={StyleSheet.absoluteFill} pointerEvents="none">
                {content}
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Lage einer Ebene im Basisbild (normiert) in Punkten. */
export function boxStyle([x0, y0, x1, y1]: [number, number, number, number], W: number, H: number) {
  return { position: 'absolute' as const, left: x0 * W, top: y0 * H, width: (x1 - x0) * W, height: (y1 - y0) * H };
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.tile, overflow: 'hidden' },
});
