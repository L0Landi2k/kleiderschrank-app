import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { CitySearch } from '@/components/outfit/CitySearch';
import { Button, Chip, EmptyState, Notice, Screen, SectionTitle, TextLink, Txt, type IconName } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { missingForOutfits } from '@/domain/outfitEngine';
import { tripCalendarDays, type TripCalendarDay } from '@/domain/calendarOccasion';
import { occasionLabel } from '@/domain/occasions';
import { addDays } from '@/domain/rotation';
import { TRIP_MAX_DAYS, tripDates, tripLength } from '@/domain/trip';
import { MAX_STOPS } from '@/domain/tripStops';
import { sanitizeTripPrefill, type TripPrefill } from '@/domain/tripShare';
import { DEFAULT_LUGGAGE, TRIP_KIND_ICON, TRIP_KIND_OCCASIONS, TRIP_KINDS, tripKindLabel, type TripKind, type TripLuggage } from '@/domain/packing';
import type { OccasionId, TripStop } from '@/domain/types';
import { cityRegion, type WeatherCity } from '@/domain/weather';
import { t } from '@/i18n';
import { calendarAvailable, calendarPermission, eventsBetween } from '@/services/calendar';
import { createTrip } from '@/services/trip';
import { useSettings } from '@/store/settings';
import { useActiveGarments, useCurrentCustoms, useOccasions, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { daysLabel, formatRange, weekdayShort } from './format';
import { LuggagePicker } from './LuggagePicker';
import { RangeCalendar, type DateRange } from './RangeCalendar';
import { TripImport } from './TripImport';
import { TripTopBar } from './TripTopBar';

/** Neue Reise: Ziel, Zeitraum, Anlässe – ein Formular, in unter einer Minute fertig. */
export function TripCreateScreen() {
  const garments = useActiveGarments();
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const occasions = useOccasions();
  const today = isoDate();
  // Vorbelegung aus einer geteilten Buchung (Booking.com, Airbnb …); kommt über die Adresse, also prüfen.
  const params = useLocalSearchParams<{ prefill?: string; shared?: string }>();
  const [initial] = useState(() => sanitizeTripPrefill(params.prefill, today));
  const [imported, setImported] = useState<TripPrefill | undefined>(initial);
  const sharedEmpty = params.shared === '1' && !initial;
  const [city, setCity] = useState<WeatherCity | undefined>(initial?.city);
  const [range, setRange] = useState<DateRange>(() => rangeOf(initial));
  // Neue Vorbelegung = Kalender neu aufbauen (springt in den Monat der Anreise).
  const [calendarKey, setCalendarKey] = useState(0);
  const [chosen, setChosen] = useState<OccasionId[]>(['casual']);
  const [busy, setBusy] = useState(false);
  const [kinds, setKinds] = useState<TripKind[]>([]);
  const [luggage, setLuggage] = useState<TripLuggage>(DEFAULT_LUGGAGE);
  // Weitere Orte (München → Salzburg): je ab einem Reisetag.
  const [stops, setStops] = useState<TripStop[]>(initial?.stops ?? []);
  const [addingStop, setAddingStop] = useState(false);

  const customOccasions = useWardrobe((s) => s.customOccasions);
  const currentCustoms = useCurrentCustoms();
  const calendarOn = useSettings((s) => s.calendarHints);
  // Termine im Reisezeitraum (z. B. „Hochzeit“ am Samstag): Anlass vorwählen und am richtigen Tag einplanen.
  const [calendarDays, setCalendarDays] = useState<TripCalendarDay[]>([]);
  const rangeKey = range.start ? `${range.start}|${range.end ?? range.start}` : '';
  useEffect(() => {
    if (!rangeKey || !calendarOn || !calendarAvailable()) {
      setCalendarDays([]);
      return;
    }
    let alive = true;
    void (async () => {
      if ((await calendarPermission()) !== 'granted') return;
      const [first, last] = rangeKey.split('|');
      const dates = tripDates(first, last);
      const events = await eventsBetween(new Date(`${first}T00:00:00`), new Date(`${addDays(dates[dates.length - 1], 1)}T00:00:00`)).catch(() => []);
      if (!alive) return;
      const days = tripCalendarDays(events, dates, currentCustoms);
      setCalendarDays(days);
      if (days.length) setChosen((list) => [...new Set([...list, ...days.map((d) => d.occasion)])]);
    })();
    return () => {
      alive = false;
    };
    // Nur bei neuem Zeitraum lesen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, calendarOn]);

  const hydrated = useWardrobe((s) => s.hydrated);
  // Vor dem Laden des Schranks nicht „zu wenig Teile“ aufblitzen lassen.
  const missing = hydrated ? missingForOutfits(forWardrobe(garments, wardrobeType)) : null;
  if (missing) {
    return (
      <Screen>
        <TripTopBar title={t('Neue Reise')} icon="close" fallback="/trip" />
        <EmptyState
          icon="briefcase-outline"
          title={t('Erst ein paar Teile')}
          text={t('Für einen Koffer brauchen wir Kleidung aus deinem Schrank. {missing}', { missing })}
          action={
            <Button testID="trip-go-wardrobe" label={t('Zum Kleiderschrank')} icon="arrow-forward" onPress={() => router.navigate('/' as never)} />
          }
        />
      </Screen>
    );
  }

  const applyPrefill = (p: TripPrefill) => {
    setImported(p);
    setCity(p.city);
    setRange(rangeOf(p));
    setStops(p.stops ?? []);
    setCalendarKey((k) => k + 1);
  };

  const toggle = (id: OccasionId) =>
    setChosen((list) => (list.includes(id) ? (list.length > 1 ? list.filter((x) => x !== id) : list) : [...list, id]));

  /** Reiseart an/aus: ihre Anlässe kommen dazu bzw. gehen wieder, wenn keine andere Reiseart sie braucht. */
  const toggleKind = (kind: TripKind) => {
    const on = !kinds.includes(kind);
    const next = on ? [...kinds, kind] : kinds.filter((k) => k !== kind);
    setKinds(next);
    setChosen((list) => {
      if (on) return [...new Set([...list, ...TRIP_KIND_OCCASIONS[kind]])];
      const still = new Set(next.flatMap((k) => TRIP_KIND_OCCASIONS[k]));
      const rest = list.filter((o) => still.has(o as never) || !TRIP_KIND_OCCASIONS[kind].includes(o as never));
      return rest.length ? rest : ['casual'];
    });
  };

  const length = range.start ? tripLength(range.start, range.end ?? range.start) : 0;
  const dates = range.start ? tripDates(range.start, range.end ?? range.start) : [];
  // Ab dem zweiten Tag kann man woanders sein; Stationen außerhalb eines geänderten Zeitraums fallen weg.
  const stopDates = dates.slice(1);
  const validStops = stops.filter((st) => stopDates.includes(st.from)).sort((a, b) => (a.from < b.from ? -1 : 1));

  const addStop = (c: WeatherCity) => {
    setAddingStop(false);
    const last = validStops[validStops.length - 1]?.from ?? '';
    const free = stopDates.filter((d) => d > last && !validStops.some((st) => st.from === d));
    const from = free[Math.floor((free.length - 1) / 2)] ?? stopDates.find((d) => !validStops.some((st) => st.from === d));
    if (from) setStops([...validStops, { city: c, from }]);
  };
  const moveStop = (i: number, from: string) => setStops(validStops.map((st, k) => (k === i ? { ...st, from } : st)));
  const removeStop = (i: number) => setStops(validStops.filter((_, k) => k !== i));
  const ready = !!city && !!range.start && !busy;

  const submit = async () => {
    if (!city || !range.start) return;
    setBusy(true);
    try {
      // Nur Kalender-Tage, deren Anlass noch gewählt ist (abgewählt = verteilen wie sonst).
      const fixedOccasions = Object.fromEntries(calendarDays.filter((d) => chosen.includes(d.occasion)).map((d) => [d.date, d.occasion]));
      const trip = await createTrip({
        city,
        start: range.start,
        end: range.end ?? range.start,
        occasions: chosen,
        fixedOccasions,
        kinds,
        luggage,
        stops: validStops,
      });
      router.replace(`/trip/${trip.id}` as never);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <TripTopBar title={t('Neue Reise')} icon="close" fallback="/trip" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="trip-new-scroll">
        <Txt variant="headline">{t('Wohin geht es?')}</Txt>
        {imported ? (
          <Notice
            tone="info"
            icon="sparkles-outline"
            text={
              imported.placeHint && !city
                ? t('Aus deiner Buchung übernommen. Den Ort „{place}“ haben wir nicht sicher gefunden: bitte unten auswählen.', { place: imported.placeHint })
                : !imported.city && !city
                  ? t('Reisedaten aus deiner Buchung übernommen. Wähle noch das Reiseziel.')
                  : imported.source
                    ? t('Aus {source} übernommen. Bitte kurz prüfen, dann den Koffer zusammenstellen.', { source: imported.source })
                    : t('Aus deiner Buchung übernommen. Bitte kurz prüfen, dann den Koffer zusammenstellen.')
            }
            style={styles.flush}
          />
        ) : sharedEmpty ? (
          <Notice
            tone="info"
            icon="information-circle-outline"
            text={t('Aus dem Geteilten konnten wir Ort und Daten nicht lesen. Wähle sie unten selbst oder füg die Buchungsbestätigung ein.')}
            style={styles.flush}
          />
        ) : null}
        {!imported ? <TripImport onPrefill={applyPrefill} startOpen={sharedEmpty} /> : null}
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
            <TextLink testID="trip-city-change" label={t('Ändern')} onPress={() => setCity(undefined)} />
          </View>
        ) : (
          <CitySearch
            key={imported?.placeHint ?? ''}
            testPrefix="trip-city"
            label={t('Reiseziel suchen')}
            placeholder={t('Stadt, z. B. Lissabon')}
            onChoose={setCity}
            initialQuery={imported?.placeHint}
            autoFocus={!imported && !sharedEmpty}
          />
        )}

        <SectionTitle style={styles.section}>{t('Wann?')}</SectionTitle>
        <RangeCalendar key={calendarKey} value={range} onChange={setRange} today={today} />
        <View style={styles.rangeLine} testID="trip-range-summary">
          <Ionicons name="calendar-outline" size={16} color={colors.textMuted} />
          <Txt variant="small" style={{ flex: 1 }}>
            {!range.start
              ? t('Tippe auf den Tag der Anreise.')
              : !range.end
                ? t('Anreise {range}. Jetzt die Abreise antippen – oder so lassen für einen Tag.', { range: formatRange(range.start, range.start) })
                : `${formatRange(range.start, range.end)} · ${daysLabel(length)}`}
          </Txt>
        </View>
        {city && stopDates.length ? (
          <>
            <SectionTitle style={styles.section}>{t('Weitere Orte?')}</SectionTitle>
            {validStops.map((st, i) => (
              <View key={`${st.city.name}-${i}`} style={styles.stop} testID={`trip-stop-${i}`}>
                <View style={styles.stopHead}>
                  <Ionicons name="navigate-outline" size={16} color={colors.highlight} />
                  <Txt variant="title" numberOfLines={1} style={{ flex: 1 }}>
                    {st.city.name}
                  </Txt>
                  <TextLink testID={`trip-stop-remove-${i}`} label={t('Entfernen')} color={colors.textMuted} onPress={() => removeStop(i)} />
                </View>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stopDates}>
                  {stopDates.map((d) => {
                    const taken = validStops.some((o, k) => k !== i && o.from === d);
                    return (
                      <Chip
                        key={d}
                        testID={`trip-stop-${i}-from-${d}`}
                        label={t('ab {day} {date}.', { day: weekdayShort(d), date: Number(d.slice(8)) })}
                        selected={st.from === d}
                        onPress={() => (taken ? undefined : moveStop(i, d))}
                        style={taken ? styles.chipTaken : undefined}
                      />
                    );
                  })}
                </ScrollView>
              </View>
            ))}
            {addingStop ? (
              <CitySearch testPrefix="trip-stop-city" label={t('Weiteren Ort suchen')} placeholder={t('Stadt, z. B. Salzburg')} onChoose={addStop} autoFocus />
            ) : validStops.length < MAX_STOPS && validStops.length < stopDates.length ? (
              <View style={styles.rangeLine}>
                <TextLink testID="trip-stop-add" label={validStops.length ? t('Noch ein Ort') : t('Weiteren Ort hinzufügen')} onPress={() => setAddingStop(true)} />
              </View>
            ) : null}
            <Txt variant="caption">
              {t('Optional, z. B. erst München, dann Salzburg. Wir packen für das Wetter an jedem Ort, am Tag der Weiterfahrt für beide.')}
            </Txt>
          </>
        ) : null}

        {length > TRIP_MAX_DAYS ? (
          <Notice
            tone="info"
            icon="information-circle-outline"
            text={t('Wir planen die ersten {days} Tage, danach kombinierst du aus dem Koffer neu.', { days: TRIP_MAX_DAYS })}
            style={styles.flush}
          />
        ) : null}

        <SectionTitle style={styles.section}>{t('Was für eine Reise?')}</SectionTitle>
        <View style={styles.chips}>
          {TRIP_KINDS.map((k) => (
            <Chip
              key={k}
              testID={`trip-kind-${k}`}
              label={tripKindLabel(k)}
              icon={TRIP_KIND_ICON[k] as IconName}
              selected={kinds.includes(k)}
              onPress={() => toggleKind(k)}
            />
          ))}
        </View>
        <Txt variant="caption">{t('Optional. Bringt passende Anlässe und Dinge wie Badesachen oder Wanderschuhe auf die Checkliste.')}</Txt>

        <SectionTitle style={styles.section}>{t('Wofür packst du?')}</SectionTitle>
        {calendarDays.length ? (
          <View style={styles.rangeLine} testID="trip-calendar-line">
            <Ionicons name="calendar-outline" size={16} color={colors.highlight} />
            <Txt variant="small" style={{ flex: 1 }}>
              {t('In dieser Zeit im Kalender:')}{' '}
              {calendarDays
                .slice(0, 3)
                .map((d) => `${d.keyword} (${weekdayShort(d.date)})`)
                .join(', ')}
              {calendarDays.length > 3 ? ' …' : ''}.{' '}
              {calendarDays.length === 1
                ? t('{occasion} planen wir für diesen Tag ein.', {
                    occasion: occasionLabel(calendarDays[0].occasion, customOccasions),
                  })
                : t('Wir planen die Anlässe für diese Tage ein.')}
            </Txt>
          </View>
        ) : null}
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
        <Txt variant="caption">
          {kinds.includes('party')
            ? t('Mehrere möglich. Ausgehen planen wir an mehreren Abenden ein, Festlich einmal.')
            : t('Mehrere möglich. Ausgehen und Festlich planen wir je einmal ein, den Rest verteilen wir auf die Tage.')}
        </Txt>

        <SectionTitle style={styles.section}>{t('Womit reist du?')}</SectionTitle>
        <LuggagePicker value={luggage} onChange={setLuggage} testPrefix="trip-new-luggage" />
        <Txt variant="caption">
          {t('Wenig Platz? Dann kombinieren wir mehr: eine Hose zu mehreren Oberteilen, Strick zum Drüberziehen statt einer zweiten Jacke.')}
        </Txt>

        <Button
          testID="trip-create"
          label={busy ? t('Koffer wird zusammengestellt …') : t('Koffer zusammenstellen')}
          icon="briefcase-outline"
          loading={busy}
          disabled={!ready}
          onPress={() => void submit()}
          style={styles.submit}
        />
        {!city || !range.start ? (
          <Txt variant="caption" center>
            {!city ? t('Wähle zuerst ein Reiseziel.') : t('Wähle noch den Zeitraum.')}
          </Txt>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** Zeitraum aus der Vorbelegung (längere Reisen als geplant erklärt der Hinweis unter dem Kalender). */
function rangeOf(p: TripPrefill | undefined): DateRange {
  return p?.start ? { start: p.start, end: p.end } : {};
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
  city: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  cityIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  section: { paddingHorizontal: 0, paddingTop: spacing.lg, paddingBottom: 0 },
  rangeLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  submit: { marginTop: spacing.lg },
  flush: { marginHorizontal: 0 },
  stop: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface },
  stopHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stopDates: { gap: spacing.sm },
  chipTaken: { opacity: 0.35 },
});
