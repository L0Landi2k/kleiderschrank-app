import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { Button, EmptyState, Screen, Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { packProgress, sortTrips, tripLength } from '@/domain/trip';
import { tripTitle } from '@/domain/tripStops';
import type { Trip } from '@/domain/types';
import { t as tr } from '@/i18n';
import { useTrips } from '@/store/trips';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { countdown, daysLabel, formatRange } from './format';
import { MailTripCards } from './MailTripCards';
import { TripTopBar } from './TripTopBar';

function TripRow({ trip, today, past }: { trip: Trip; today: string; past?: boolean }) {
  const p = packProgress(trip);
  const status = past ? formatRange(trip.start, trip.end) : `${countdown(trip.start, trip.end, today)} · ${formatRange(trip.start, trip.end)}`;
  return (
    <Pressable
      testID={`trip-row-${trip.id}`}
      accessibilityRole="button"
      accessibilityLabel={tr('{name}, {status}, {done} von {total} gepackt', { name: tripTitle(trip), status, done: p.done, total: p.total })}
      onPress={() => router.push(`/trip/${trip.id}` as never)}
      style={({ pressed }) => [styles.row, past && styles.rowPast, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.rowIcon}>
        <Ionicons name="briefcase-outline" size={20} color={past ? colors.textMuted : colors.highlight} />
      </View>
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Txt variant="title" numberOfLines={1}>
          {tripTitle(trip)}
        </Txt>
        <Txt variant="caption" numberOfLines={1}>
          {past ? `${status} · ${daysLabel(tripLength(trip.start, trip.end))}` : status}
        </Txt>
        {!past ? (
          <View style={styles.bar}>
            <View style={[styles.barFill, { width: `${p.total ? (p.done / p.total) * 100 : 0}%` }]} />
          </View>
        ) : null}
      </View>
      {!past ? (
        <Txt variant="small" muted>
          {p.done}/{p.total}
        </Txt>
      ) : null}
      <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
    </Pressable>
  );
}

/** Alle Reisen: kommende oben, vergangene darunter. */
export function TripListScreen() {
  const trips = useTrips((s) => s.trips);
  const today = isoDate();
  const { upcoming, past } = sortTrips(trips, today);
  const create = () => router.push('/trip/new' as never);

  return (
    <Screen>
      <TripTopBar title={tr('Koffer packen')} />
      {trips.length === 0 ? (
        <>
          <View style={styles.mailTop}>
            <MailTripCards />
          </View>
          <EmptyState
            icon="briefcase-outline"
            title={tr('Wohin geht es?')}
            text={tr(
              'Sag uns Ziel und Zeitraum. Wir stellen aus deinem Schrank einen Koffer zusammen, der zum Wetter passt, mit Outfit für jeden Tag und Packliste zum Abhaken.',
            )}
            action={<Button testID="trip-empty-create" label={tr('Reise planen')} icon="add" onPress={create} />}
          />
          <Txt variant="caption" center style={styles.shareTip}>
            {tr('Schon gebucht? In Booking.com, Airbnb & Co. auf „Teilen“ tippen und Tuckly wählen: Ort und Daten übernehmen wir.')}
          </Txt>
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.content} testID="trip-list">
          <Txt variant="display">{tr('Deine Reisen')}</Txt>
          <MailTripCards />
          {upcoming.length ? (
            <View style={styles.list}>
              {upcoming.map((t) => (
                <TripRow key={t.id} trip={t} today={today} />
              ))}
            </View>
          ) : (
            <Txt muted>{tr('Gerade ist keine Reise geplant.')}</Txt>
          )}
          <Button testID="trip-create-new" label={tr('Neue Reise planen')} icon="add" onPress={create} />
          {past.length ? (
            <>
              <Txt variant="label" style={styles.pastTitle}>
                {tr('Vergangen')}
              </Txt>
              <View style={styles.list}>
                {past.map((t) => (
                  <TripRow key={t.id} trip={t} today={today} past />
                ))}
              </View>
            </>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.lg,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  list: { gap: spacing.sm },
  mailTop: { paddingHorizontal: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  shareTip: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 72,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  rowPast: { backgroundColor: colors.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowIcon: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  bar: { height: 3, marginTop: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.bg, overflow: 'hidden' },
  barFill: { height: 3, borderRadius: radius.pill, backgroundColor: colors.highlight },
  pastTitle: { marginTop: spacing.md, color: colors.textMuted },
});
