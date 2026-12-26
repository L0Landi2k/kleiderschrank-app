import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import { colors, iconSize, shadow, spacing, stage, studioSizes, tones } from '@/theme';

/** Knopfleiste am rechten Rand der Bühne: Kulisse und Modell. */
export function StageRail({
  scene,
  onModel,
  modelOpen,
  style,
}: {
  /** Fehlt, wenn vor grauem Grund keine Kulisse möglich ist. */
  scene?: { open: boolean; onPress: () => void };
  onModel: () => void;
  modelOpen: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.rail, style]}>
      {scene ? <RailButton icon="image-outline" label={t('Kulisse')} testID="studio-scene" selected={scene.open} onPress={scene.onPress} /> : null}
      <RailButton icon="person-outline" label={t('Modell')} testID="studio-photo" selected={modelOpen} onPress={onModel} />
    </View>
  );
}

function RailButton({ icon, label, selected, onPress, testID }: { icon: IconName; label: string; selected: boolean; onPress: () => void; testID: string }) {
  const fg = selected ? colors.onAccent : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.button, selected && styles.selected, pressed && { opacity: 0.7 }]}>
      <Ionicons name={icon} size={iconSize.md} color={fg} />
      <Txt variant="caption" numberOfLines={1} adjustsFontSizeToFit style={[styles.text, { color: fg }]}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  rail: { width: studioSizes.rail, padding: spacing.xs, gap: spacing.sm, alignItems: 'stretch', borderRadius: studioSizes.rail / 2, backgroundColor: stage.glass, ...shadow.md },
  button: { minHeight: 54, alignItems: 'center', justifyContent: 'center', gap: spacing.xxs, borderRadius: studioSizes.rail / 2 },
  selected: { backgroundColor: tones.tryOn.ink },
  text: { fontSize: 11, lineHeight: 14, fontWeight: '500', color: colors.text, textAlign: 'center' },
});
