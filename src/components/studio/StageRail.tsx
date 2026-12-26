import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt, type IconName } from '@/components/ui';
import type { Tuck } from '@/domain/styling';
import { t } from '@/i18n';
import { colors, iconSize, radius, shadow, sizes, spacing, stage, studioSizes, tones } from '@/theme';

/** Knopfleiste am rechten Rand der Bühne: Kulisse, Oberteil drüber oder drin, Modell. */
export function StageRail({
  scene,
  tuck,
  onTuck,
  onModel,
  modelOpen,
  style,
}: {
  /** Fehlt, wenn vor grauem Grund keine Kulisse möglich ist. */
  scene?: { open: boolean; onPress: () => void };
  /** Fehlt, wenn es nichts zu stecken gibt (kein Oberteil oder keine Hose, Rückansicht). */
  tuck?: Tuck | null;
  onTuck: (tuck: Tuck) => void;
  onModel: () => void;
  modelOpen: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.rail, style]}>
      {scene ? <RailButton icon="image-outline" label={t('Kulisse')} testID="studio-scene" selected={scene.open} onPress={scene.onPress} /> : null}
      {tuck ? (
        <View style={styles.tuck} accessibilityRole="radiogroup" accessibilityLabel={t('Oberteil tragen')} testID="studio-tuck-toggle">
          <Txt variant="caption" style={styles.tuckTitle} numberOfLines={1} adjustsFontSizeToFit>
            {t('Shirt')}
          </Txt>
          <View style={styles.tuckBox}>
            {(['out', 'in'] as const).map((value) => {
              const selected = tuck === value;
              return (
                <Pressable
                  key={value}
                  testID={`studio-tuck-${value}`}
                  accessibilityRole="radio"
                  accessibilityLabel={value === 'in' ? t('Reingesteckt') : t('Drüber getragen')}
                  accessibilityState={{ checked: selected }}
                  hitSlop={value === 'in' ? { bottom: 8, left: 6, right: 6 } : { top: 8, left: 6, right: 6 }}
                  onPress={() => (selected ? undefined : onTuck(value))}
                  style={[styles.tuckOption, selected && styles.selected]}>
                  <Txt variant="caption" numberOfLines={1} adjustsFontSizeToFit style={[styles.text, selected && { color: colors.onAccent }]}>
                    {value === 'in' ? t('drin') : t('drüber')}
                  </Txt>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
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
  tuck: { gap: spacing.xs },
  tuckTitle: { fontSize: 11, lineHeight: 14, fontWeight: '500', color: colors.text, textAlign: 'center' },
  tuckBox: { borderRadius: radius.md, backgroundColor: stage.glassSoft, overflow: 'hidden' },
  tuckOption: { minHeight: sizes.iconCircle, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxs, borderRadius: radius.md },
});
