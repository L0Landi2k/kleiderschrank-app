import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Button, TextLink, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

import { OutfitCollage } from './OutfitCollage';

/**
 * Vorausgeplantes Outfit: hervorgehobene Karte mit Collage, Teileliste, Hauptaktion
 * („Heute getragen“) und einer leisen Nebenaktion („Doch etwas anderes“ / „Plan entfernen“).
 */
export function PlannedCard({
  title,
  subtitle,
  garments,
  onPressGarment,
  primary,
  secondary,
  testID,
  style,
}: {
  title: string;
  subtitle?: string;
  garments: Garment[];
  onPressGarment?: (g: Garment) => void;
  primary?: { label: string; onPress: () => void; testID: string };
  secondary: { label: string; onPress: () => void; testID: string };
  testID: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View testID={testID} style={[styles.card, style]}>
      <View style={styles.row}>
        <OutfitCollage garments={garments} aspect={3 / 4} style={styles.collage} onPressGarment={onPressGarment} />
        <View style={styles.body}>
          <View style={styles.label}>
            <Ionicons name="calendar" size={13} color={colors.highlight} />
            <Txt variant="label" style={{ color: colors.highlight, flexShrink: 1 }} numberOfLines={1}>
              {title}
            </Txt>
          </View>
          {subtitle ? (
            <Txt variant="title" numberOfLines={1}>
              {subtitle}
            </Txt>
          ) : null}
          <View style={styles.pieces}>
            {garments.map((g) => (
              <Pressable
                key={g.id}
                accessibilityRole="button"
                accessibilityLabel={`${g.name} öffnen`}
                disabled={!onPressGarment}
                onPress={() => onPressGarment?.(g)}
                style={({ pressed }) => [styles.piece, pressed && { opacity: 0.6 }]}>
                <Txt variant="small" numberOfLines={1}>
                  {g.name}
                </Txt>
              </Pressable>
            ))}
          </View>
        </View>
      </View>
      <View style={styles.actions}>
        {primary ? <Button testID={primary.testID} label={primary.label} icon="checkmark" onPress={primary.onPress} style={styles.primary} /> : null}
        <TextLink testID={secondary.testID} label={secondary.label} onPress={secondary.onPress} color={colors.textMuted} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
  row: { flexDirection: 'row', gap: spacing.md },
  collage: { width: 112, borderRadius: radius.sm, backgroundColor: colors.bg },
  body: { flex: 1, gap: spacing.xs },
  label: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pieces: { marginTop: spacing.xs },
  piece: { minHeight: 26, justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: spacing.lg, rowGap: spacing.md },
  primary: { flexGrow: 1, minWidth: 180 },
});
