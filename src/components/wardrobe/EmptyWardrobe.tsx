import { Ionicons } from '@expo/vector-icons';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Button, Txt, type IconName } from '@/components/ui';
import { colors, spacing } from '@/theme';

import { useDemoLoader } from './useDemoLoader';

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: 'camera-outline', title: 'Fotografieren', text: 'Ein Teil pro Foto – am Bügel oder glatt hingelegt.' },
  { icon: 'cut-outline', title: 'Automatisch erkennen & freistellen', text: 'Wir stellen es frei und erkennen Art, Farbe, Passform und Anlässe.' },
  { icon: 'layers-outline', title: 'Outfits kombinieren', text: 'Dein Schrank wie ein Shop – und Outfit-Ideen für jeden Tag.' },
];

export function EmptyWardrobe({ onAdd }: { onAdd: () => void }) {
  const demo = useDemoLoader();
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="label" muted>
        Willkommen
      </Txt>
      <Txt variant="display" style={styles.title}>
        Dein Kleiderschrank ist noch leer
      </Txt>
      <Txt muted>In drei Schritten zu deinem digitalen Schrank:</Txt>
      <View style={styles.steps}>
        {STEPS.map((s, i) => (
          <View key={s.title} style={styles.step}>
            <Txt variant="label" style={styles.num}>
              {String(i + 1).padStart(2, '0')}
            </Txt>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.stepHead}>
                <Ionicons name={s.icon} size={18} color={colors.text} />
                <Txt variant="body" style={{ fontWeight: '600', flexShrink: 1 }}>
                  {s.title}
                </Txt>
              </View>
              <Txt variant="small" muted>
                {s.text}
              </Txt>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.actions}>
        <Button testID="add-first" label="Erstes Teil hinzufügen" icon="add" onPress={onAdd} />
        <Button testID="load-demo" variant="secondary" label={demo.label} loading={false} disabled={demo.loading} onPress={demo.load} />
        {demo.error ? (
          <Txt variant="small" style={{ color: colors.dislike }}>
            {demo.error}
          </Txt>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.md, maxWidth: 520, width: '100%', alignSelf: 'center' },
  title: { marginTop: spacing.xs },
  steps: { marginTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  step: {
    flexDirection: 'row',
    gap: spacing.lg,
    paddingVertical: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  num: { width: 22, paddingTop: 4, color: colors.textMuted },
  actions: { gap: spacing.md, marginTop: spacing.lg },
});
