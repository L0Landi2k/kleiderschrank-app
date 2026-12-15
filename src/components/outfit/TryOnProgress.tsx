import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ConnectionHint } from '@/components/network/ConnectionNotice';
import { Txt } from '@/components/ui';
import { t } from '@/i18n';
import { connectionExtraSeconds, useNetQuality } from '@/services/network/quality';
import { expectedTryOnSeconds } from '@/services/studio/tryOn';
import { colors, spacing } from '@/theme';

/**
 * Fortschritt einer laufenden Anprobe: Balken bis zur erwarteten Dauer und
 * verstrichene Sekunden, damit die Wartezeit greifbar ist.
 */
export function TryOnProgress({ startedAt, light = false, testID }: { startedAt: number; light?: boolean; testID?: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, (now - startedAt) / 1000);
  // Langsame Verbindung: ehrliche Zeit statt eines Balkens, der lange bei „Gleich fertig“ hängt.
  useNetQuality((s) => s.level);
  const expected = expectedTryOnSeconds() + connectionExtraSeconds();
  // Bis zur erwarteten Dauer linear auf 90 %, danach langsam weiter Richtung 99 %.
  const share = seconds <= expected ? (seconds / expected) * 0.9 : 0.9 + 0.09 * (1 - Math.exp(-(seconds - expected) / expected));
  const text = light ? colors.onAccent : colors.text;
  return (
    <View testID={testID} style={styles.wrap} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}>
      <View style={[styles.track, { backgroundColor: light ? colors.overlayLight : colors.border }]}>
        <View style={[styles.bar, { width: `${Math.round(share * 100)}%`, backgroundColor: text }]} />
      </View>
      <Txt variant="caption" center style={{ color: text }}>
        {seconds < expected ? t('Wird angezogen … {seconds} s', { seconds: Math.ceil(expected - seconds) }) : t('Gleich fertig …')}
      </Txt>
      <ConnectionHint light={light} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', gap: spacing.xs, alignItems: 'center' },
  track: { alignSelf: 'stretch', height: 4, borderRadius: 2, overflow: 'hidden' },
  bar: { height: 4, borderRadius: 2 },
});
