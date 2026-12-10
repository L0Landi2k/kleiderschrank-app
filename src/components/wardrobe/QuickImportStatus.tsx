import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { TextLink, Txt } from '@/components/ui';
import { t, tp } from '@/i18n';
import { cancelQuickImport, hasQuickImportStatus, resetQuickImport, useQuickImport } from '@/services/quickImport';
import { colors, GUTTER, radius, spacing } from '@/theme';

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
            {tp(total, 'Import läuft: {current} von {count} Teil', 'Import läuft: {current} von {count} Teilen', { current })}
          </Txt>
          <Txt variant="caption">{t('Du kannst die App weiter nutzen.')}</Txt>
        </View>
        <TextLink testID="quick-import-cancel" label={t('Abbrechen')} accessibilityLabel={t('Schnell-Import abbrechen')} onPress={cancelQuickImport} />
      </View>
    );
  }

  const notes: string[] = [];
  if (failed) notes.push(tp(failed, '1 Foto konnte nicht erkannt werden.', '{count} Fotos konnten nicht erkannt werden.'));
  if (skippedForLimit) notes.push(tp(skippedForLimit, '1 Foto passt nicht mehr in deinen Schrank.', '{count} Fotos passen nicht mehr in deinen Schrank.'));

  return (
    <View testID="quick-import-status" style={styles.row}>
      <Ionicons name={done ? 'checkmark-circle' : 'alert-circle-outline'} size={20} color={done ? colors.like : colors.warningText} />
      <View style={styles.text}>
        <Txt variant="small" style={styles.title}>
          {done === 0 ? t('Import hat nicht geklappt') : tp(done, '1 Teil importiert', '{count} Teile importiert')}
        </Txt>
        {done ? <Txt variant="caption">{t('Mit „Neu“ markierte Teile kannst du in Ruhe prüfen.')}</Txt> : null}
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
              label={t('Mehr Platz im Abo')}
              accessibilityLabel={t('Abo-Stufen ansehen')}
              color={colors.highlight}
              onPress={() => router.push('/plans' as never)}
            />
          </View>
        ) : null}
      </View>
      <TextLink testID="quick-import-dismiss" label={t('OK')} accessibilityLabel={t('Import-Hinweis ausblenden')} onPress={resetQuickImport} />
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
