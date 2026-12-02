import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Badge, Txt, type IconName } from '@/components/ui';
import { colors, radius, spacing } from '@/theme';

/** Auswahl nach Mehrfachauswahl in der Galerie: Schnell-Import oder jedes Foto einzeln prüfen. */
export function ImportChoiceStep({
  count,
  reviewLimit,
  onQuick,
  onReview,
}: {
  count: number;
  /** Höchstzahl Fotos beim einzelnen Prüfen. */
  reviewLimit: number;
  onQuick: () => void;
  onReview: () => void;
}) {
  const reviewCount = Math.min(count, reviewLimit);
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Txt variant="label" muted>
        {count} Fotos ausgewählt
      </Txt>
      <Txt variant="display">Wie möchtest du sie hinzufügen?</Txt>

      <View style={styles.options}>
        <ChoiceOption
          testID="import-quick"
          icon="flash-outline"
          title="Schnell-Import"
          recommended
          text="Läuft im Hintergrund, die App erkennt alles selbst. Du kannst den Schrank sofort weiter nutzen und später nachbessern."
          onPress={onQuick}
        />
        <ChoiceOption
          testID="import-review"
          icon="list-outline"
          title="Einzeln prüfen"
          text={
            count > reviewLimit
              ? `Du siehst jedes Teil vor dem Speichern und kannst Angaben ändern. Das geht mit bis zu ${reviewLimit} Fotos auf einmal, also mit den ersten ${reviewCount}.`
              : 'Du siehst jedes Teil vor dem Speichern und kannst Angaben direkt ändern.'
          }
          onPress={onReview}
        />
      </View>
    </ScrollView>
  );
}

function ChoiceOption({
  testID,
  icon,
  title,
  text,
  recommended,
  onPress,
}: {
  testID: string;
  icon: IconName;
  title: string;
  text: string;
  recommended?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}${recommended ? ' (empfohlen)' : ''}. ${text}`}
      onPress={onPress}
      style={({ pressed }) => [styles.option, recommended && styles.optionRecommended, pressed && styles.pressed]}>
      <View style={[styles.icon, recommended && styles.iconRecommended]}>
        <Ionicons name={icon} size={22} color={recommended ? colors.onAccent : colors.text} />
      </View>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <Txt variant="title">{title}</Txt>
          {recommended ? <Badge label="Empfohlen" tone="highlight" /> : null}
        </View>
        <Txt variant="small" muted>
          {text}
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.sm, width: '100%', maxWidth: 560, alignSelf: 'center' },
  options: { gap: spacing.md, marginTop: spacing.lg },
  // Kartenstil wie auf der Abo-Seite: weiß, feiner Rand, Empfehlung mit Camel-Rand.
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 96,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  optionRecommended: { borderColor: colors.highlight },
  pressed: { backgroundColor: colors.surface },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  iconRecommended: { backgroundColor: colors.accent },
  text: { flex: 1, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
});
