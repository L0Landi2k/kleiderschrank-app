import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { TextLink, Txt, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import { colors, iconSize, radius, sizes, spacing, tones } from '@/theme';

export interface ModelAction {
  icon: IconName;
  label: string;
  testID: string;
  onPress: () => void;
}

/** Modell wechseln: ersetzt wie die Kulissenwahl das Blatt unter der Bühne und sagt, wozu das Foto dient. */
export function ModelPicker({ personal, actions, onDone }: { personal: boolean; actions: ModelAction[]; onDone: () => void }) {
  return (
    <View testID="studio-photo-menu" style={styles.root}>
      <View style={styles.head}>
        <Txt variant="headline" style={{ flex: 1 }}>
          {t('Modell')}
        </Txt>
        <TextLink label={t('Fertig')} testID="studio-model-done" onPress={onDone} />
      </View>
      <Txt variant="small" muted>
        {personal ? t('Du siehst deine Teile gerade an deiner eigenen Figur.') : t('Mit einem Ganzkörperfoto von dir siehst du deine Teile an deiner eigenen Figur statt an unserem Modell.')}
      </Txt>
      <View style={styles.list}>
        {actions.map(({ icon, label, testID, onPress }) => (
          <Pressable key={testID} testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
            <View style={styles.icon}>
              <Ionicons name={icon} size={iconSize.md} color={tones.tryOn.ink} />
            </View>
            <Txt variant="body" style={{ flex: 1 }}>
              {label}
            </Txt>
            <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm, paddingHorizontal: spacing.xl },
  head: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  list: { gap: spacing.sm, paddingTop: spacing.xs },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  icon: { width: sizes.iconCircle, height: sizes.iconCircle, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: tones.tryOn.bg },
});
