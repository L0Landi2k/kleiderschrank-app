import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { sortTrips } from '@/domain/trip';
import { t } from '@/i18n';
import { useTrips } from '@/store/trips';
import { colors, radius, spacing } from '@/theme';

import { formatRange } from './format';

/**
 * Öffnet „Koffer packen“: ohne Reisen gleich das Anlegen, mit genau einer kommenden die Reise selbst,
 * sonst die Liste. Gemeinsam für Tagebuch (Karte und Kopf) und Profil.
 */
export function openTripPlanner() {
  const trips = useTrips.getState().trips;
  const next = sortTrips(trips, isoDate()).upcoming[0];
  router.push((next && trips.length === 1 ? `/trip/${next.id}` : trips.length ? '/trip' : '/trip/new') as never);
}

/** Fester Einstieg im Tagebuch: „Koffer packen“, mit der nächsten Reise, falls geplant. */
export function TripEntry() {
  const trips = useTrips((s) => s.trips);
  const next = sortTrips(trips, isoDate()).upcoming[0];
  return (
    <Pressable
      testID="diary-trip-entry"
      accessibilityRole="button"
      accessibilityLabel={next ? t('Koffer packen. Nächste Reise: {city}', { city: next.city.name }) : t('Koffer packen: Outfits und Packliste für eine Reise')}
      onPress={openTripPlanner}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.icon}>
        <Ionicons name="briefcase-outline" size={20} color={colors.highlight} />
      </View>
      <View style={{ flex: 1, gap: 1 }}>
        <Txt variant="title">{t('Koffer packen')}</Txt>
        <Txt variant="caption" numberOfLines={1}>
          {next ? `${next.city.name} · ${formatRange(next.start, next.end)}` : t('Outfits und Packliste zum Wetter')}
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 64,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  icon: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
});
