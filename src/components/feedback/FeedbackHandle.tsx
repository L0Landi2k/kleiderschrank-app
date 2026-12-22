import { Ionicons } from '@expo/vector-icons';
import { usePathname } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { t } from '@/i18n';
import { noteScreen } from '@/services/feedback';
import { captureCurrentScreen } from '@/services/shareImage';
import { useAccount } from '@/store/account';
import { useNeedsConsent } from '@/store/consent';
import { colors, shadow } from '@/theme';

import { openFeedback } from './openFeedback';

/**
 * Pilottest: kleiner Griff am rechten Rand, von überall „Fehler melden“ mit fertigem Bildschirmfoto. Nur mit
 * Tester-Zugang sichtbar. Merkt sich nebenbei für alle die letzten Bereiche (für die technischen Angaben).
 */
export function FeedbackHandle() {
  const path = usePathname();
  const tester = useAccount((s) => !!s.status?.user.testerUntil);
  const consentOpen = useNeedsConsent();
  const busy = useRef(false);

  useEffect(() => noteScreen(path), [path]);

  if (!tester || consentOpen || path.startsWith('/feedback')) return null;

  const open = async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      openFeedback(await captureCurrentScreen());
    } finally {
      busy.current = false;
    }
  };

  return (
    <Pressable testID="feedback-handle" accessibilityRole="button" accessibilityLabel={t('Fehler melden')} onPress={() => void open()} style={styles.touch}>
      <View style={styles.handle}>
        <Ionicons name="bug-outline" size={16} color={colors.onAccent} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Schmaler Griff, große Tippfläche.
  touch: { position: 'absolute', right: 0, top: '38%', width: 44, height: 56, alignItems: 'flex-end', justifyContent: 'center' },
  handle: {
    width: 26,
    height: 44,
    borderTopLeftRadius: 13,
    borderBottomLeftRadius: 13,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.85,
    ...shadow.sm,
  },
});
