import { Image } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Badge } from '@/components/ui';
import type { WardrobeType } from '@/domain/types';
import type { GapId } from '@/domain/wardrobeGaps';
import { t } from '@/i18n';
import { colors, spacing, tones } from '@/theme';

import { gapImage } from './gapImages';

/** Beispielbild eines Basics auf Kachelgrund, immer sichtbar als Beispiel gekennzeichnet. */
export function GapImage({ id, type, label, aspect, style }: { id: GapId; type?: WardrobeType; label: string; aspect: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.tile, { aspectRatio: aspect }, style]}>
      <Image source={gapImage(id, type).source} style={styles.image} contentFit="contain" transition={120} accessibilityLabel={t('Beispielbild: {name}', { name: label })} />
      <Badge label={t('Beispielbild')} style={styles.badge} />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { width: '100%', backgroundColor: tones.tryOn.bg, overflow: 'hidden', padding: spacing.xl },
  image: { flex: 1, width: '100%' },
  badge: { position: 'absolute', left: spacing.sm, top: spacing.sm, backgroundColor: colors.bg },
});
