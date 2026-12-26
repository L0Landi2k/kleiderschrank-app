import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { IconButton, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { spacing } from '@/theme';

/** Kopfzeile der Reise-Screens: Zurück links, Titel in Versalien mittig, optional Aktion rechts. */
export function TripTopBar({ title, right, fallback = '/(tabs)/planner', icon = 'chevron-back' }: { title: string; right?: ReactNode; fallback?: string; icon?: 'chevron-back' | 'close' }) {
  const back = () => (router.canGoBack() ? router.back() : router.replace(fallback as never));
  return (
    <View style={styles.topBar}>
      <IconButton testID="trip-back" icon={icon} size={26} label={icon === 'close' ? t('Schließen') : t('Zurück')} onPress={back} style={styles.side} />
      <Txt variant="label" style={styles.title} numberOfLines={1}>
        {title}
      </Txt>
      <View style={styles.side}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  title: { flex: 1, textAlign: 'center' },
  side: { width: 44, height: 44 },
});
