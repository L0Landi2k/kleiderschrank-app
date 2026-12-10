import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { recapOffer } from '@/domain/monthRecap';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

import { monthLabel } from './recapText';

/** Monat, dessen Rückblick gerade angeboten wird (erste Woche des neuen Monats), sonst undefined. */
export function useRecapOffer(): string | undefined {
  const hydrated = useWardrobe((s) => s.hydrated);
  const wearLog = useWardrobe((s) => s.wearLog);
  const seen = useWardrobe((s) => s.recapSeen);
  return hydrated ? recapOffer(wearLog, isoDate(), seen) : undefined;
}

/**
 * Hinweis auf den Rückblick des Vormonats („Dein November im Schrank“) auf „Heute“ und im Tagebuch.
 * Öffnen oder Wegklicken gilt als gesehen – danach verschwindet er an beiden Stellen.
 */
export function RecapTeaser({ month, testID = 'recap-teaser' }: { month: string; testID?: string }) {
  const markRecapSeen = useWardrobe((s) => s.markRecapSeen);
  const title = t('Dein {month} im Schrank', { month: monthLabel(month, isoDate()) });

  const open = () => {
    markRecapSeen(month);
    router.push(`/recap/${month}` as never);
  };

  return (
    <View style={styles.box} testID={testID}>
      <Pressable
        testID={`${testID}-open`}
        accessibilityRole="button"
        accessibilityLabel={t('{title}. Rückblick ansehen', { title })}
        onPress={open}
        style={({ pressed }) => [styles.main, pressed && { opacity: 0.7 }]}>
        <View style={styles.icon}>
          <Ionicons name="sparkles-outline" size={18} color={colors.highlight} />
        </View>
        <View style={styles.text}>
          <Txt variant="small" numberOfLines={1} style={styles.title}>
            {title}
          </Txt>
          <View style={styles.cta}>
            <Txt variant="caption" style={styles.ctaText}>
              {t('Rückblick ansehen')}
            </Txt>
            <Ionicons name="arrow-forward" size={12} color={colors.highlight} />
          </View>
        </View>
      </Pressable>
      <IconButton
        testID={`${testID}-dismiss`}
        icon="close"
        size={18}
        color={colors.textMuted}
        label={t('Hinweis ausblenden')}
        onPress={() => markRecapSeen(month)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radius.lg,
    backgroundColor: colors.highlightBg,
  },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  icon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  text: { flex: 1, gap: 1 },
  title: { fontWeight: '600' },
  cta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  ctaText: { color: colors.highlight, fontWeight: '600' },
});
