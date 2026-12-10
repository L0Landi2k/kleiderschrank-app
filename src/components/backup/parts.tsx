import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Txt, type IconName } from '@/components/ui';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Schmaler Fortschrittsbalken. */
export function ProgressBar({ done, total, testID }: { done: number; total: number; testID?: string }) {
  const share = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <View
      testID={testID}
      style={styles.track}
      accessibilityRole="progressbar"
      accessibilityLabel={t('Fortschritt')}
      accessibilityValue={{ min: 0, max: total, now: done }}>
      <View style={[styles.fill, { width: `${Math.max(3, share * 100)}%` }]} />
    </View>
  );
}

/** Zeile mit Symbol, Titel und Text (Was wird gesichert?). */
export function FeatureRow({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={18} color={colors.text} />
      </View>
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Txt variant="body" style={styles.rowTitle}>
          {title}
        </Txt>
        {text ? (
          <Txt variant="small" muted>
            {text}
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** Aktuelle Zeit, minütlich aktualisiert (für „Gesichert vor 5 Min“). */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export const PRIVACY_TEXT =
  t('Deine Teile, Outfits, dein Tagebuch und deine Fotos (auch dein persönliches Modell) werden verschlüsselt übertragen und in deinem anonymen Konto gespeichert, ohne Name und ohne E-Mail. Nur wer deinen Wiederherstellungscode kennt, kommt daran. Du kannst die Sicherung jederzeit ausschalten und löschen.');

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surfacePressed, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.accent },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.highlightBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { fontWeight: '600' },
});
