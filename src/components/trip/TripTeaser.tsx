import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { Txt } from '@/components/ui';
import { daysBetweenIso } from '@/components/outfit/dates';
import { isoDate } from '@/domain/catalog';
import { packProgress, upcomingTrip } from '@/domain/trip';
import type { Trip } from '@/domain/types';
import { t } from '@/i18n';
import { useTrips } from '@/store/trips';
import { colors, radius, spacing } from '@/theme';

/** Reise, die „Heute“ gerade anstößt (beginnt in den nächsten 14 Tagen oder läuft), erst nach dem Laden. */
export function useTeaserTrip(): Trip | undefined {
  const hydrated = useTrips((s) => s.hydrated);
  const trips = useTrips((s) => s.trips);
  return hydrated ? upcomingTrip(trips, isoDate()) : undefined;
}

/** Anstoß auf „Heute“: eine Reise beginnt in den nächsten 14 Tagen oder läuft gerade. */
export function TripTeaser({ trip }: { trip: Trip }) {
  const today = isoDate();
  const p = packProgress(trip);
  const n = daysBetweenIso(today, trip.start);
  const title =
    trip.start <= today ? t('Unterwegs in {city}', { city: trip.city.name }) : n === 1 ? t('Morgen nach {city}', { city: trip.city.name }) : t('In {n} Tagen nach {city}', { n, city: trip.city.name });
  const sub = trip.start <= today ? t('Outfits und Koffer ansehen') : p.done === p.total && p.total ? t('Alles gepackt. Gute Reise.') : p.total ? t('{done} von {total} gepackt', { done: p.done, total: p.total }) : t('Outfits und Packliste ansehen');
  return (
    <Pressable
      testID="trip-teaser"
      accessibilityRole="button"
      accessibilityLabel={t('{title}. {sub}. Koffer öffnen', { title, sub })}
      onPress={() => router.push(`/trip/${trip.id}` as never)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.icon}>
        <Ionicons name="briefcase-outline" size={18} color={colors.highlight} />
      </View>
      <View style={styles.text}>
        <Txt variant="small" numberOfLines={1} style={styles.title}>
          {title}
        </Txt>
        <Txt variant="caption" numberOfLines={1}>
          {sub}
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

// Gleiche Fläche wie Wetterzeile und Serie im Statusband.
const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  icon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  text: { flex: 1, gap: 1 },
  title: { fontWeight: '600' },
});
