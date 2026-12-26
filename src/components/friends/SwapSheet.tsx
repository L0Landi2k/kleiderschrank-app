import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { Button, Txt } from '@/components/ui';
import { swapCandidates } from '@/domain/askSwap';
import { PART_LABEL, WISH_INLINE, type Wish } from '@/domain/friends';
import { forWardrobe } from '@/domain/gender';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { ASK_ASPECT } from '@/services/friends/build';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing, stroke, tones } from '@/theme';

import { BottomSheet } from './shared';

export interface SwapTarget {
  garments: Garment[];
  old: Garment;
  wish?: Wish;
  /** Wer den Tipp gegeben hat. */
  from: string;
}

/** Tipp umsetzen: passende eigene Teile statt des genannten, gleich im Outfit zu sehen. */
export function SwapSheet({ target, onClose, onWear }: { target: SwapTarget | null; onClose: () => void; onWear: (garmentIds: string[]) => void }) {
  return (
    <BottomSheet visible={!!target} onClose={onClose} testID="ask-swap">
      {target ? <Content target={target} onClose={onClose} onWear={onWear} /> : null}
    </BottomSheet>
  );
}

function Content({ target: { garments, old, wish, from }, onClose, onWear }: { target: SwapTarget; onClose: () => void; onWear: (garmentIds: string[]) => void }) {
  const active = useActiveGarments();
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const pool = forWardrobe(active, wardrobeType).filter((g) => !g.storedAt);
  const options = swapCandidates(garments, old, wish, pool);
  const [pick, setPick] = useState(options[0]?.id);
  const chosen = options.find((g) => g.id === pick);
  const title = wish ? t('{part}: {wish}', { part: PART_LABEL[old.category], wish: WISH_INLINE[wish] }) : PART_LABEL[old.category];

  if (!chosen) {
    return (
      <>
        <Txt variant="headline">{t('Nichts Passendes im Schrank')}</Txt>
        <Txt muted>{t('Für den Tipp von {name} gibt es gerade kein anderes Teil.', { name: from })}</Txt>
        <Button testID="ask-swap-close" label={t('Schließen')} variant="secondary" onPress={onClose} />
      </>
    );
  }
  const swapped = garments.map((g) => (g.id === old.id ? chosen : g));
  return (
    <>
      <Txt variant="label">{t('Tipp von {name}', { name: from })}</Txt>
      <Txt variant="headline">{title}</Txt>
      <View style={styles.look}>
        <OutfitCollage garments={swapped} aspect={null} layoutAspect={ASK_ASPECT} style={styles.collage} testID="ask-swap-look" />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {options.map((g, i) => (
          <Pressable key={g.id} testID={`ask-swap-${i}`} accessibilityRole="radio" accessibilityState={{ selected: g.id === pick }} accessibilityLabel={g.name} onPress={() => setPick(g.id)} style={[styles.tile, g.id === pick && styles.tileOn]}>
            <GarmentImage garment={g} aspect={1} background="transparent" />
          </Pressable>
        ))}
      </ScrollView>
      <Txt muted numberOfLines={1}>
        {chosen.name}
      </Txt>
      <Button testID="ask-swap-wear" label={t('Heute tragen')} onPress={() => onWear(swapped.map((g) => g.id))} />
    </>
  );
}

const styles = StyleSheet.create({
  look: { height: 280, borderRadius: radius.lg, backgroundColor: tones.today.bg, alignItems: 'center', overflow: 'hidden' },
  collage: { height: '100%', width: 'auto', aspectRatio: ASK_ASPECT, backgroundColor: 'transparent' },
  row: { gap: spacing.sm },
  tile: { width: 84, height: 84, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: stroke.thick, borderColor: 'transparent', overflow: 'hidden' },
  tileOn: { borderColor: colors.accent },
});
