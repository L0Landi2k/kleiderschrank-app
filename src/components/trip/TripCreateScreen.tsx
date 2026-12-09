import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { CitySearch } from '@/components/outfit/CitySearch';
import { Button, Chip, EmptyState, Notice, Screen, SectionTitle, TextLink, Txt, type IconName } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { missingForOutfits } from '@/domain/outfitEngine';
import { TRIP_MAX_DAYS, tripLength } from '@/domain/trip';
import type { OccasionId } from '@/domain/types';
import { cityRegion, type WeatherCity } from '@/domain/weather';
import { createTrip } from '@/services/trip';
import { useActiveGarments, useOccasions, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { daysLabel, formatRange } from './format';
import { RangeCalendar, type DateRange } from './RangeCalendar';
import { TripTopBar } from './TripTopBar';

/** Neue Reise: Ziel, Zeitraum, Anlässe – ein Formular, in unter einer Minute fertig. */
export function TripCreateScreen() {
  const garments = useActiveGarments();
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const occasions = useOccasions();
  const today = isoDate();
  const [city, setCity] = useState<WeatherCity | undefined>();
  const [range, setRange] = useState<DateRange>({});
  const [chosen, setChosen] = useState<OccasionId[]>(['casual']);
  const [busy, setBusy] = useState(false);

  const hydrated = useWardrobe((s) => s.hydrated);
  // Vor dem Laden des Schranks nicht „zu wenig Teile“ aufblitzen lassen.
  const missing = hydrated ? missingForOutfits(forWardrobe(garments, wardrobeType)) : null;
  if (missing) {
    return (
      <Screen>
        <TripTopBar title="Neue Reise" icon="close" fallback="/trip" />
        <EmptyState
          icon="briefcase-outline"
          title="Erst ein paar Teile"
          text={`Für einen Koffer brauchen wir Kleidung aus deinem Schrank. ${missing}`}
          action={<Button testID="trip-go-wardrobe" label="Zum Kleiderschrank" icon="arrow-forward" onPress={() => router.navigate('/' as never)} />}
        />
      </Screen>
    );
  }

  const toggle = (id: OccasionId) =>
    setChosen((list) => (list.includes(id) ? (list.length > 1 ? list.filter((x) => x !== id) : list) : [...list, id]));

  const length = range.start ? tripLength(range.start, range.end ?? range.start) : 0;
  const ready = !!city && !!range.start && !busy;

  const submit = async () => {
    if (!city || !range.start) return;
    setBusy(true);
    try {
      const trip = await createTrip({ city, start: range.start, end: range.end ?? range.start, occasions: chosen });
      router.replace(`/trip/${trip.id}` as never);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <TripTopBar title="Neue Reise" icon="close" fallback="/trip" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="trip-new-scroll">
        <Txt variant="headline">Wohin geht es?</Txt>
        {city ? (
          <View style={styles.city} testID="trip-city">
            <View style={styles.cityIcon}>
              <Ionicons name="location" size={18} color={colors.highlight} />
            </View>
            <View style={{ flex: 1 }}>
              <Txt variant="title" numberOfLines={1}>
                {city.name}
              </Txt>
              {cityRegion(city) ? (
                <Txt variant="caption" numberOfLines={1}>
                  {cityRegion(city)}
                </Txt>
              ) : null}
            </View>
            <TextLink testID="trip-city-change" label="Ändern" onPress={() => setCity(undefined)} />
          </View>
        ) : (
          <CitySearch testPrefix="trip-city" label="Reiseziel suchen" placeholder="Stadt, z. B. Lissabon" onChoose={setCity} autoFocus />
        )}

        <SectionTitle style={styles.section}>Wann?</SectionTitle>
        <RangeCalendar value={range} onChange={setRange} today={today} />
        <View style={styles.rangeLine} testID="trip-range-summary">
          <Ionicons name="calendar-outline" size={16} color={colors.textMuted} />
          <Txt variant="small" style={{ flex: 1 }}>
            {!range.start
              ? 'Tippe auf den Tag der Anreise.'
              : !range.end
                ? `Anreise ${formatRange(range.start, range.start)}. Jetzt die Abreise antippen – oder so lassen für einen Tag.`
                : `${formatRange(range.start, range.end)} · ${daysLabel(length)}`}
          </Txt>
        </View>
        {length > TRIP_MAX_DAYS ? (
          <Notice
            tone="info"
            icon="information-circle-outline"
            text={`Wir planen die ersten ${TRIP_MAX_DAYS} Tage, danach kombinierst du aus dem Koffer neu.`}
            style={styles.flush}
          />
        ) : null}

        <SectionTitle style={styles.section}>Wofür packst du?</SectionTitle>
        <View style={styles.chips}>
          {occasions.map((o) => (
            <Chip
              key={o.id}
              testID={`trip-occasion-${o.id}`}
              label={o.label}
              icon={o.icon as IconName}
              selected={chosen.includes(o.id)}
              onPress={() => toggle(o.id)}
            />
          ))}
        </View>
        <Txt variant="caption">Mehrere möglich. Ausgehen und Festlich planen wir je einmal ein, den Rest verteilen wir auf die Tage.</Txt>

        <Button
          testID="trip-create"
          label={busy ? 'Koffer wird zusammengestellt …' : 'Koffer zusammenstellen'}
          icon="briefcase-outline"
          loading={busy}
          disabled={!ready}
          onPress={() => void submit()}
          style={styles.submit}
        />
        {!city || !range.start ? (
          <Txt variant="caption" center>
            {!city ? 'Wähle zuerst ein Reiseziel.' : 'Wähle noch den Zeitraum.'}
          </Txt>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.md,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  city: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  cityIcon: { width: 36, height: 36, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  section: { paddingHorizontal: 0, paddingTop: spacing.lg, paddingBottom: 0 },
  rangeLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  submit: { marginTop: spacing.lg },
  flush: { marginHorizontal: 0 },
});
