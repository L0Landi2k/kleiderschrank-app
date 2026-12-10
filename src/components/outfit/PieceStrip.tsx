import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Txt } from '@/components/ui';
import type { Category, Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Einzahl-Bezeichnungen unter den Miniaturen. */
export const PIECE_LABEL: Record<Category, string> = {
  tops: t('Oberteil'),
  bottoms: t('Unterteil'),
  dresses: t('Kleid'),
  outerwear: t('Jacke'),
  shoes: t('Schuhe'),
  bags: t('Tasche'),
  jewelry: t('Schmuck'),
  accessories: t('Extra'),
};

/**
 * Leiste kleiner Produktkacheln eines Outfits („Teile des Looks“). Jede Kachel öffnet das Teil;
 * der Name steht im Screenreader-Label, sichtbar ist nur die Kategorie.
 */
export function PieceStrip({
  garments,
  onPressGarment,
  testIDFor,
  captions = true,
  background = colors.tile,
  style,
}: {
  garments: Garment[];
  onPressGarment?: (g: Garment) => void;
  /** testID je Teil (z. B. `piece-0-<id>`). */
  testIDFor?: (g: Garment) => string;
  /** Kategorie unter der Kachel zeigen. */
  captions?: boolean;
  /** Kachelgrund; auf farbigen Karten Weiß statt Kachelton. */
  background?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.row, style]}>
      {garments.map((g) => (
        <Pressable
          key={g.id}
          testID={testIDFor?.(g)}
          accessibilityRole="button"
          accessibilityLabel={t('{name} öffnen', { name: g.name })}
          disabled={!onPressGarment}
          onPress={() => onPressGarment?.(g)}
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.6 }]}>
          <GarmentImage garment={g} aspect={1} padding="12%" background={background} style={styles.thumb} />
          {captions ? (
            <Txt variant="caption" numberOfLines={1} style={styles.caption}>
              {PIECE_LABEL[g.category]}
            </Txt>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  // Gleich breite Kacheln, höchstens 64 pt – bei sechs Teilen schmaler, nie unter 44 pt.
  item: { flex: 1, maxWidth: 64, minWidth: 44, gap: spacing.xs },
  thumb: { borderRadius: radius.sm },
  caption: { fontSize: 11, lineHeight: 14, textAlign: 'center', color: colors.textMuted },
});
