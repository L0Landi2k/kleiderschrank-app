import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt } from '@/components/ui';
import type { NetLevel } from '@/domain/netQuality';
import { t } from '@/i18n';
import { checkConnection, connectionExtraSeconds, lastCallWasService, useNetQuality } from '@/services/network/quality';
import { colors, radius, spacing } from '@/theme';

/** Balken wie bei Videokonferenzen: 4 = gut, 2 = langsam, 0 = keine Verbindung. */
export function SignalBars({ level, color = colors.text }: { level: NetLevel; color?: string }) {
  const filled = level === 'offline' ? 0 : level === 'slow' ? 2 : 4;
  return (
    <View style={styles.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2, 3].map((i) => (
        <View key={i} style={[styles.bar, { height: 4 + i * 3, backgroundColor: i < filled ? color : colors.borderStrong }]} />
      ))}
    </View>
  );
}

type NoticeKind = 'slow' | 'offline' | 'service';

/** Welcher Hinweis gilt gerade (oder keiner)? */
export function useConnectionNotice(): NoticeKind | null {
  const level = useNetQuality((s) => s.level);
  useNetQuality((s) => s.lastCall);
  if (level === 'offline') return 'offline';
  if (level === 'slow') return 'slow';
  if (lastCallWasService()) return 'service';
  return null;
}

function texts(kind: NoticeKind): { title: string; detail: string } {
  if (kind === 'offline') {
    return {
      title: t('Keine Internetverbindung'),
      detail: t('Dein Schrank, deine Outfits und fertige Anproben funktionieren weiter. Neue Anproben gehen, sobald du wieder online bist.'),
    };
  }
  if (kind === 'service') {
    return {
      title: t('Bilddienst gerade ausgelastet'),
      detail: t('Deine Verbindung ist in Ordnung. Der Bilddienst rechnet gerade länger als sonst, das liegt nicht an deinem Handy. Fertige Anproben und das Studio laufen normal.'),
    };
  }
  const extra = connectionExtraSeconds();
  return {
    title: t('Langsame Internetverbindung'),
    detail: t(
      'Schrank und Studio funktionieren normal. Neue Anproben dauern gerade etwa {seconds} s länger, weil die Bilder über deine Verbindung hoch- und heruntergeladen werden. Im WLAN geht es schneller.',
      { seconds: extra },
    ),
  };
}

/**
 * Hinweis bei schwacher Verbindung (oder ausgelastetem Bilddienst), damit lange Wartezeiten nicht
 * wie ein Fehler der App wirken. Bei guter Verbindung unsichtbar. Antippen klappt die Erklärung auf.
 * Misst beim Öffnen des Bildschirms (höchstens alle paar Minuten).
 */
export function ConnectionNotice({ style, testID = 'connection-notice' }: { style?: StyleProp<ViewStyle>; testID?: string }) {
  useFocusEffect(() => {
    void checkConnection();
  });
  const kind = useConnectionNotice();
  const level = useNetQuality((s) => s.level);
  const [open, setOpen] = useState(false);
  if (!kind) return null;
  const { title, detail } = texts(kind);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={t('Erklärung ein- oder ausblenden')}
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen((v) => !v)}
      style={({ pressed }) => [styles.box, pressed && { opacity: 0.8 }, style]}>
      <View style={styles.row}>
        <SignalBars level={kind === 'service' ? 'good' : level} color={colors.warningText} />
        <Txt variant="small" style={styles.title} numberOfLines={1}>
          {title}
        </Txt>
        <Ionicons name={open ? 'chevron-up' : 'information-circle-outline'} size={16} color={colors.warningText} />
      </View>
      {open ? (
        <Txt variant="small" style={styles.detail} testID={`${testID}-detail`}>
          {detail}
        </Txt>
      ) : null}
    </Pressable>
  );
}

/** Eine Zeile unter dem Fortschritt einer Anprobe: warum es gerade länger dauert. */
export function ConnectionHint({ light = false }: { light?: boolean }) {
  const kind = useConnectionNotice();
  if (!kind || kind === 'offline') return null;
  const color = light ? colors.onAccent : colors.textMuted;
  return (
    <View style={styles.hint} testID="connection-hint">
      <SignalBars level={kind === 'slow' ? 'slow' : 'good'} color={color} />
      <Txt variant="caption" style={{ color }} numberOfLines={2}>
        {kind === 'slow' ? t('Langsame Verbindung, dauert etwas länger') : t('Bilddienst ausgelastet, nicht dein Handy')}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.warningBg,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
    gap: spacing.xs,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  title: { flex: 1, color: colors.warningText, fontWeight: '600' },
  detail: { color: colors.warningText },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 13 },
  bar: { width: 3, borderRadius: 1 },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, justifyContent: 'center' },
});
