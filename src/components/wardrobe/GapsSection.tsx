import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { SectionTitle, TextLink, Txt } from '@/components/ui';
import { CATEGORY_LABEL } from '@/domain/catalog';
import { wardrobeGaps } from '@/domain/wardrobeGaps';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

/**
 * „Was dir fehlt“: drei Basics, die mit dem vorhandenen Schrank die meisten neuen Kombinationen ergeben.
 * Ruhig im Tagebuch unter den Zahlen, kein Banner, keine Shop-Links – nur der Hinweis auf die Shop-Anprobe.
 */
export function GapsSection({ garments }: { garments: Garment[] }) {
  const type = useWardrobe((s) => s.profile.wardrobeType);
  const gaps = wardrobeGaps(garments, type);
  if (!gaps.length) return null;
  return (
    <>
      <SectionTitle>{t('Was dir fehlt')}</SectionTitle>
      <View style={styles.card} testID="wardrobe-gaps">
        <Txt variant="small" muted>
          {t('Diese Basics würden mit deinem Schrank die meisten neuen Kombinationen ergeben:')}
        </Txt>
        {gaps.map((g) => (
          <View key={g.id} style={styles.row} testID={`gap-${g.id}`}>
            <View style={[styles.swatch, { backgroundColor: g.hex }]} />
            <View style={{ flex: 1 }}>
              <Txt variant="small">{g.label}</Txt>
              <Txt variant="caption">{CATEGORY_LABEL[g.category]}</Txt>
            </View>
            <Txt variant="caption">{t('passt zu {count} deiner Teile', { count: g.partners })}</Txt>
          </View>
        ))}
        <TextLink
          testID="gaps-try-on"
          accessibilityLabel={t('Zur Shop-Anprobe: Teil vor dem Kauf anprobieren')}
          label={t('Vor dem Kauf anprobieren')}
          onPress={() => router.push('/shop')}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    gap: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: { width: 20, height: 20, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
});
