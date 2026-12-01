import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { TextLink, Txt } from '@/components/ui';
import { cancelQuickImport, hasQuickImportStatus, resetQuickImport, useQuickImport } from '@/services/quickImport';
import { colors, GUTTER, radius, spacing } from '@/theme';

function photos(n: number): string {
  return n === 1 ? '1 Foto' : `${n} Fotos`;
}

/** Schmale Statuszeile über dem Raster: Fortschritt bzw. Ergebnis des Schnell-Imports. */
export function QuickImportStatus() {
  const router = useRouter();
  const state = useQuickImport();
  if (!hasQuickImportStatus(state)) return null;
  const { total, done, failed, running, skippedForLimit, lastError } = state;

  if (running) {
    const current = Math.min(total, done + failed + 1);
    return (
      <View testID="quick-import-status" style={styles.row} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={colors.highlight} />
        <View style={styles.text}>
          <Txt variant="small" style={styles.title}>
            Import läuft: {current} von {total} {total === 1 ? 'Teil' : 'Teilen'}
          </Txt>
          <Txt variant="caption">Du kannst die App weiter nutzen.</Txt>
        </View>
        <TextLink testID="quick-import-cancel" label="Abbrechen" accessibilityLabel="Schnell-Import abbrechen" onPress={cancelQuickImport} />
      </View>
    );
  }

  const notes: string[] = [];
  if (failed) notes.push(`${photos(failed)} ${failed === 1 ? 'konnte' : 'konnten'} nicht erkannt werden.`);
  if (skippedForLimit) notes.push(`${photos(skippedForLimit)} ${skippedForLimit === 1 ? 'passt' : 'passen'} nicht mehr in deinen Schrank.`);

  return (
    <View testID="quick-import-status" style={styles.row}>
      <Ionicons name={done ? 'checkmark-circle' : 'alert-circle-outline'} size={20} color={done ? colors.like : colors.warningText} />
      <View style={styles.text}>
        <Txt variant="small" style={styles.title}>
          {done === 0 ? 'Import hat nicht geklappt' : done === 1 ? '1 Teil importiert' : `${done} Teile importiert`}
        </Txt>
        {done ? <Txt variant="caption">Mit „Neu“ markierte Teile kannst du in Ruhe prüfen.</Txt> : null}
        {done === 0 && lastError ? (
          <Txt variant="caption" numberOfLines={3}>
            {lastError}
          </Txt>
        ) : null}
        {notes.map((n) => (
          <Txt key={n} variant="caption">
            {n}
          </Txt>
        ))}
        {skippedForLimit ? (
          <View style={styles.link}>
            <TextLink
              testID="quick-import-plans"
              label="Mehr Platz im Abo"
              accessibilityLabel="Abo-Stufen ansehen"
              color={colors.highlight}
              onPress={() => router.push('/plans' as never)}
            />
          </View>
        ) : null}
      </View>
      <TextLink testID="quick-import-dismiss" label="OK" accessibilityLabel="Import-Hinweis ausblenden" onPress={resetQuickImport} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: GUTTER,
    marginBottom: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 52,
    borderRadius: radius.md,
    backgroundColor: colors.highlightBg,
  },
  text: { flex: 1, gap: 2 },
  title: { fontWeight: '600' },
  link: { alignSelf: 'flex-start' },
});
