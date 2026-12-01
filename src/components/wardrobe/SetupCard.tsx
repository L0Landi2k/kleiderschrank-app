import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { setupProgress } from '@/domain/setup';
import type { Garment } from '@/domain/types';
import { colors, radius, spacing } from '@/theme';

/**
 * Karte „Schrank-Aufbau“: wie weit der Schrank ist und was die nächste Stufe
 * bringt. Verschwindet, sobald die letzte Stufe erreicht ist.
 */
export function SetupCard({ garments, onAdd }: { garments: Garment[]; onAdd: () => void }) {
  const p = setupProgress(garments);
  if (!p.next) return null;
  const pieces = p.toNext === 1 ? '1 Teil' : `${p.toNext} Teile`;

  return (
    <View testID="setup-card" style={styles.card}>
      <View style={styles.head}>
        <Txt variant="label" style={styles.label}>
          Schrank-Aufbau
        </Txt>
        {p.stage ? (
          <Txt variant="caption" numberOfLines={1} style={styles.reached}>
            Erreicht: {p.stage.title}
          </Txt>
        ) : null}
      </View>
      <Txt variant="headline">
        {p.count} von {p.next.count} Teilen
      </Txt>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityLabel={`Schrank-Aufbau: ${p.count} von ${p.next.count} Teilen`}
        accessibilityValue={{ min: 0, max: 100, now: Math.round(p.progress * 100) }}>
        <View style={[styles.fill, { width: `${Math.max(2, Math.round(p.progress * 100))}%` }]} />
      </View>
      <Txt variant="small">
        Noch {pieces} bis „{p.next.title}“. <Txt variant="small" muted>{p.next.unlock}</Txt>
      </Txt>
      {p.gaps.length ? (
        <View style={styles.gaps}>
          {p.gaps.map((gap) => (
            <View key={gap} style={styles.gap}>
              <Ionicons name="ellipse" size={5} color={colors.highlight} style={styles.dot} />
              <Txt variant="caption" style={styles.gapText}>
                {gap}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
      <Button testID="setup-add" variant="outline" small icon="add" label="Teile hinzufügen" onPress={onAdd} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    marginBottom: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  label: { color: colors.highlight },
  reached: { flexShrink: 1 },
  track: { height: 4, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden', marginVertical: spacing.xs },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.highlight },
  gaps: { gap: spacing.xs },
  gap: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  dot: { marginTop: 6 },
  gapText: { flex: 1, color: colors.text },
  button: { alignSelf: 'flex-start', marginTop: spacing.xs },
});
