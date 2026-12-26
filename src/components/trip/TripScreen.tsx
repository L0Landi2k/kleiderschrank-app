import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { router } from 'expo-router';

import { PieceStrip } from '@/components/outfit/PieceStrip';
import { PlannedCard } from '@/components/outfit/PlannedCard';
import { confirmAction } from '@/components/wardrobe/confirm';
import { Button, Chip, EmptyState, IconButton, Notice, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { outfitKey } from '@/domain/outfitEngine';
import { occasionLabel } from '@/domain/occasions';
import { addDays } from '@/domain/rotation';
import { capsuleCombos, dayAccessories, FORECAST_DAYS, forecastHeadline, forecastReach, tripDayAdvice, tripLat, tripLength, tripPieces, piecesDiff, TRIP_MAX_DAYS, type TripLat } from '@/domain/trip';
import { placeOn, tripTitle } from '@/domain/tripStops';
import type { Garment, OccasionId, StylePrefs, Trip, TripDay } from '@/domain/types';
import { seasonName, weatherIcon, weatherLabel, weatherSummary, type DayWeather } from '@/domain/weather';
import { t, tp } from '@/i18n';
import {
  acceptReserve,
  addTripPiece,
  adaptTrip,
  adoptTripPlans,
  checkTripForecast,
  ensureTripAccessories,
  keepTripAsIs,
  planTripPiece,
  removeTripPiece,
  repackTrip,
  reshuffleTrip,
  skipReserve,
  swapTripDay,
  swapTripPiece,
  tripPlanConflicts,
  tripReserve,
  undoTripEdit,
  type ForecastUpdate,
} from '@/services/trip';
import { useTrip, useTrips } from '@/store/trips';
import { useOccasions, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, shadow, spacing } from '@/theme';

import { countdown, dayMonth, daysLabel, formatRange, shortDate, weekdayShort } from './format';
import { LuggageCard } from './LuggageCard';
import { ChildPackCards } from '@/components/family/ChildPackCard';

import { PackList } from './PackList';
import { PieceSheet, type PieceTarget } from './PieceSheet';
import { ReserveCard } from './ReserveCard';
import type { TripLuggage } from '@/domain/packing';
import { TripTopBar } from './TripTopBar';

const SEASON_ICON = {
  winter: 'thermometer-outline',
  autumn: 'leaf-outline',
  spring: 'flower-outline',
  summer: 'sunny-outline',
} as const;

/** Herkunft des Wetters in einem ehrlichen Satz. */
function sourceLabel(trip: Trip, today: string): string {
  if (trip.end < today) return t('Wetter während der Reise');
  const forecast = trip.days.filter((d) => d.source === 'forecast');
  if (forecast.length === trip.days.length) return t('Vorhersage für {city}', { city: tripTitle(trip) });
  const season = seasonName(tripDayAdvice(trip.days[trip.days.length - 1], tripLat(trip)).season);
  if (forecast.length)
    return t('Vorhersage bis {date}, danach nach Jahreszeit ({season})', {
      date: dayMonth(forecast[forecast.length - 1].date),
      season,
    });
  // Noch zu weit weg: ab wann es die echte Vorhersage gibt.
  if (trip.start > forecastReach(today)) {
    return t('Geplant nach Jahreszeit ({season}). Die echte Vorhersage folgt ab dem {date}.', {
      season,
      date: dayMonth(addDays(trip.start, -(FORECAST_DAYS - 1))),
    });
  }
  return t('Wetter folgt, geplant nach Jahreszeit ({season})', { season });
}

/** Wetterzeile in einer Tageskarte; am Tag mit Ortswechsel je Ort („München 26° Sonnig → Salzburg 15° Regen“). */
function dayWeatherLine(day: TripDay, lat: TripLat): { icon: string; text: string } {
  if (day.weather && day.legs?.length)
    return {
      icon: weatherIcon(day.weather.code),
      text: day.legs.map((l) => `${l.name} ${Math.round(l.weather.tempMax)}° ${weatherLabel(l.weather.code)}`).join(' → '),
    };
  if (day.weather)
    return {
      icon: weatherIcon(day.weather.code),
      text: weatherSummary(day.weather),
    };
  const season = tripDayAdvice(day, lat).season;
  return {
    icon: SEASON_ICON[season],
    text: t('Nach Jahreszeit: {season}', { season: seasonName(season) }),
  };
}

function WeatherStrip({ trip }: { trip: Trip }) {
  const lat = tripLat(trip);
  const multi = !!trip.stops?.length;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip} testID="trip-weather">
      {trip.days.map((d) => {
        const w: DayWeather | undefined = d.weather;
        const season = tripDayAdvice(d, lat).season;
        // Mehrere Orte: Ort je Tag, am Wechseltag mit Pfeil.
        const place = multi ? (d.legs?.length || trip.stops?.some((s) => s.from === d.date) ? '→ ' : '') + placeOn(trip, d.date).name : '';
        return (
          <View
            key={d.date}
            style={styles.stripDay}
            accessible
            accessibilityLabel={`${shortDate(d.date)}${place ? `, ${place}` : ''}: ${w ? weatherSummary(w) : t('nach Jahreszeit {season}', { season: seasonName(season) })}`}>
            <Txt variant="caption" style={styles.stripLabel}>
              {weekdayShort(d.date)} {Number(d.date.slice(8))}.
            </Txt>
            <Ionicons name={(w ? weatherIcon(w.code) : SEASON_ICON[season]) as IconName} size={20} color={w ? colors.text : colors.textFaint} />
            <Txt variant={w ? 'small' : 'caption'} style={w ? styles.stripTemp : styles.stripSeason}>
              {d.legs?.length ? d.legs.map((l) => `${Math.round(l.weather.tempMax)}°`).join('→') : w ? `${Math.round(w.tempMax)}°` : seasonName(season)}
            </Txt>
            {place ? (
              <Txt variant="caption" numberOfLines={1} style={styles.stripPlace}>
                {place}
              </Txt>
            ) : null}
          </View>
        );
      })}
    </ScrollView>
  );
}

/** „Aus 9 Teilen werden 14 Outfits“, Zwiebellook-Hinweis und Kombis für spontane Tage. */
function CombosSection({
  trip,
  garments,
  prefs,
  bagMode,
}: {
  trip: Trip;
  garments: Garment[];
  prefs: StylePrefs;
  bagMode: 'optional' | 'preferred';
}) {
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const combos = capsuleCombos(trip, garments, prefs, {
    customOccasions,
    bagMode,
  });
  if (!combos.pieces) return null;
  const byId = new Map(garments.map((g) => [g.id, g]));
  return (
    <View style={styles.combos} testID="trip-combos">
      <View style={styles.combosHead}>
        <Ionicons name="git-merge-outline" size={18} color={colors.highlight} />
        <Txt variant="title" style={{ flex: 1 }} testID="trip-combos-count">
          {tp(combos.combos, 'Aus {pieces} Teilen wird 1 Outfit', 'Aus {pieces} Teilen werden {count} Outfits', { pieces: combos.pieces })}
        </Txt>
      </View>
      {combos.layers.map((l) => (
        <Txt key={l.garment.id} variant="small" muted testID={`trip-layer-${l.garment.id}`}>
          {tp(
            l.over,
            'Zwiebellook: {name} passt über dein Oberteil, für kühle Abende oder den Flieger.',
            'Zwiebellook: {name} passt über {count} Oberteile, für kühle Abende oder den Flieger.',
            {
              name: l.garment.name,
            },
          )}
        </Txt>
      ))}
      {combos.bonus.length ? (
        <>
          <Txt variant="small" muted>
            {t('Geht auch, ohne ein Teil mehr einzupacken:')}
          </Txt>
          {combos.bonus.map((b, i) => (
            <PlannedCard
              key={b.garmentIds.join('|')}
              testID={`trip-bonus-${i}`}
              tone="neutral"
              icon="sparkles-outline"
              title={t('Extra-Kombi {n}', { n: i + 1 })}
              subtitle={occasionLabel(b.occasion, customOccasions) || t('Casual')}
              garments={b.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g)}
              onPressGarment={(g) => router.push(`/garment/${g.id}` as never)}
            />
          ))}
        </>
      ) : null}
    </View>
  );
}

/** Eine Reise: Kopf mit Wetter, dann Packliste oder Outfits je Tag. */
/** So lange zeigt „Übernehmen“ seine Bestätigung. */
const CONFIRM_MS = 3000;
/** Kurzname für die Meldung unten: „Rollkragenpullover“ statt „Schwarzer Rollkragenpullover aus Merino“. */
const shortName = (g: Garment | undefined): string => g?.subcategory.trim() || g?.name || '';
/** So lange bleibt „Rückgängig“ nach einer Änderung am Koffer stehen. */
const UNDO_MS = 9000;

export function TripScreen({ id }: { id: string }) {
  const trip = useTrip(id);
  const hydrated = useTrips((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const prefs = useWardrobe((s) => s.prefs);
  const occasions = useOccasions();
  const togglePacked = useTrips((s) => s.togglePacked);
  const toggleExtra = useTrips((s) => s.toggleExtra);
  const addExtra = useTrips((s) => s.addExtra);
  const removeExtra = useTrips((s) => s.removeExtra);
  const removeTrip = useTrips((s) => s.removeTrip);
  const today = isoDate();

  const [segment, setSegment] = useState<'pack' | 'outfits'>('pack');
  const [menuOpen, setMenuOpen] = useState(false);
  const [update, setUpdate] = useState<ForecastUpdate | null>(null);
  const [message, setMessage] = useState<{
    tone: 'success' | 'info';
    text: string;
  } | null>(null);
  const [shown, setShown] = useState<Record<string, string[]>>({});
  const [occasionFor, setOccasionFor] = useState<string | null>(null);
  /** Tag, für den „Anderes Outfit“ nichts Neues mehr fand (Hinweis direkt in der Karte). */
  const [exhausted, setExhausted] = useState<string | null>(null);
  const [adoptedNow, setAdoptedNow] = useState(false);
  /** Teil, das gerade bearbeitet wird (Menü oder Auswahl offen). */
  const [target, setTarget] = useState<PieceTarget | null>(null);
  /** Meldung nach einer Änderung am Koffer, mit dem Stand davor zum Zurücknehmen. */
  const [edit, setEdit] = useState<{ text: string; before: Trip } | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);

  // Beim Öffnen (sobald die Reisen geladen sind) die Vorhersage nachladen.
  // Vor der Abreise ändert sich der Koffer nie ohne Rückfrage.
  useEffect(() => {
    if (!hydrated) return;
    const t = useTrips.getState().trips.find((x) => x.id === id);
    if (!t) return;
    let alive = true;
    ensureTripAccessories(t);
    void checkTripForecast(t).then((u) => {
      if (alive) setUpdate(u);
    });
    return () => {
      alive = false;
    };
  }, [id, hydrated]);

  // Bestätigung am Knopf „Übernehmen“ nach ein paar Sekunden zurücksetzen.
  useEffect(() => {
    if (!adoptedNow) return;
    const timer = setTimeout(() => setAdoptedNow(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [adoptedNow]);

  useEffect(() => {
    if (!edit) return;
    const timer = setTimeout(() => setEdit(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [edit]);

  if (!hydrated) {
    return (
      <Screen>
        <TripTopBar title={t('Koffer')} fallback="/trip" />
        <View style={styles.loading}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  if (!trip) {
    return (
      <Screen>
        <TripTopBar title={t('Koffer')} fallback="/trip" />
        <EmptyState
          icon="briefcase-outline"
          title={t('Reise nicht gefunden')}
          text={t('Vielleicht wurde sie gelöscht.')}
          action={<Button testID="trip-missing-list" label={t('Alle Reisen')} onPress={() => router.replace('/trip' as never)} />}
        />
      </Screen>
    );
  }

  const byId = new Map(garments.map((g) => [g.id, g]));
  const resolve = (ids: string[]) => ids.map((x) => byId.get(x)).filter((g): g is Garment => !!g);
  const gaps = trip.days.filter((d) => !d.garmentIds.length);
  const fullLength = tripLength(trip.start, trip.end);
  /** Höchstens zwei Namen, dann „und 3 weitere“. */
  const names = (ids: string[]) => {
    const list = ids.map((x) => byId.get(x)?.name).filter((n): n is string => !!n);
    return list.length <= 2
      ? list.join(t(' und '))
      : t('{names} und {count} weitere', {
          names: list.slice(0, 2).join(', '),
          count: list.length - 2,
        });
  };

  const adapt = () => {
    if (!update) return;
    const diff = adaptTrip(trip, update);
    setUpdate(null);
    const parts = [
      diff.added.length ? t('Neu dabei: {names}', { names: names(diff.added) }) : '',
      diff.removed.length ? t('Bleibt zu Hause: {names}', { names: names(diff.removed) }) : '',
    ].filter(Boolean);
    announce({
      tone: 'success',
      text: parts.length ? t('Koffer angepasst. {changes}.', { changes: parts.join('. ') }) : t('Koffer angepasst. Die Teile bleiben dieselben.'),
    });
  };

  const repack = (luggage: TripLuggage) => {
    const diff = repackTrip(trip, luggage);
    const parts = [
      diff.added.length ? t('Neu dabei: {names}', { names: names(diff.added) }) : '',
      diff.removed.length ? t('Bleibt zu Hause: {names}', { names: names(diff.removed) }) : '',
    ].filter(Boolean);
    if (parts.length)
      setMessage({
        tone: 'success',
        text: t('Neu gepackt. {changes}.', { changes: parts.join('. ') }),
      });
  };

  const keep = () => {
    if (!update) return;
    keepTripAsIs(trip, update);
    setUpdate(null);
  };

  /** Hinweis oben zeigen und dorthin scrollen, damit er auch nach Aktionen weiter unten sichtbar ist. */
  const announce = (m: { tone: 'success' | 'info'; text: string }) => {
    setMessage(m);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  /**
   * Nach einer Änderung von Hand: unten kurz sagen, was sich noch bewegt hat (die Liste bleibt, wo sie ist).
   * `chosen`: Teile, die die Nutzerin selbst angefasst hat – die stehen schon im ersten Satz.
   */
  const reportEdit = (after: Trip, lead: string, chosen: string[]) => {
    const own = new Set(chosen);
    const diff = piecesDiff(tripPieces(trip), tripPieces(after));
    const added = diff.added.filter((x) => !own.has(x));
    const removed = diff.removed.filter((x) => !own.has(x));
    const short = (ids: string[]) => {
      const list = ids.map((x) => shortName(byId.get(x))).filter(Boolean);
      return list.length <= 2 ? list.join(t(' und ')) : t('{names} und {count} weitere', { names: list.slice(0, 2).join(', '), count: list.length - 2 });
    };
    const days = after.days
      .map((d, i) => (d.garmentIds.join('|') === trip.days[i]?.garmentIds.join('|') ? 0 : i + 1))
      .filter((n) => n > 0);
    const text = [
      lead,
      days.length ? t('Angepasst: Tag {days}.', { days: days.length > 1 ? days.slice(0, -1).join(', ') + t(' und ') + days[days.length - 1] : String(days[0]) }) : '',
      added.length ? t('Neu dabei: {names}.', { names: short(added) }) : '',
      removed.length ? t('Bleibt zu Hause: {names}.', { names: short(removed) }) : '',
    ]
      .filter(Boolean)
      .join(' ');
    setTarget(null);
    setShown({});
    setExhausted(null);
    setMessage(null);
    setEdit({ text, before: trip });
  };

  const removeByHand = (g: Garment) => reportEdit(removeTripPiece(trip, g.id), t('{name} bleibt zu Hause.', { name: shortName(g) }), [g.id]);

  const reshuffle = () => {
    setMenuOpen(false);
    setEdit(null);
    reshuffleTrip(trip);
    setShown({});
    setExhausted(null);
    announce({
      tone: 'info',
      text: trip.adoptedAt
        ? t('Neu gemischt, auch im Kalender. Abgehaktes und von dir Gewähltes bleiben.')
        : t('Neu gemischt. Abgehaktes und von dir Gewähltes bleiben.'),
    });
  };

  const remove = async () => {
    setMenuOpen(false);
    const ok = await confirmAction(
      t('Reise löschen?'),
      t('Packliste und Outfits für {city} werden gelöscht. Pläne im Kalender bleiben.', { city: tripTitle(trip) }),
      t('Löschen'),
    );
    if (!ok) return;
    removeTrip(trip.id);
    if (router.canGoBack()) router.back();
    else router.replace('/trip' as never);
  };

  const swap = (day: TripDay, occasion?: OccasionId) => {
    const before = day.garmentIds.length ? outfitKey(day.garmentIds) : '';
    const list = [...(shown[day.date] ?? []), ...(before ? [before] : [])];
    const ids = swapTripDay(trip, day.date, list, occasion);
    if (!ids && !occasion) {
      // Alles gezeigt: wieder von vorn beginnen. Der Hinweis steht in der Karte, wo getippt wurde.
      setShown((s) => ({ ...s, [day.date]: [] }));
      setExhausted(day.date);
      return;
    }
    setExhausted(null);
    setShown((s) => ({ ...s, [day.date]: list }));
  };

  const adopt = async () => {
    const conflicts = tripPlanConflicts(trip);
    if (conflicts > 0) {
      const ok = await confirmAction(
        tp(conflicts, '1 Tag hat schon einen Plan', '{count} Tage haben schon einen Plan'),
        t('Ersetzen? Die Reise-Outfits kommen an ihre Stelle.'),
        t('Ersetzen'),
      );
      if (!ok) return;
    }
    if (adoptTripPlans(trip) > 0) setAdoptedNow(true);
  };

  const changed = update ? update.fresh.filter((d) => update.changed.includes(d.date)) : [];
  // „Für alle Fälle“: was wäre, wenn das Wetter umschlägt (nur vor und während der Reise).
  const reserve = tripReserve(trip);

  return (
    <Screen>
      <TripTopBar
        title={t('Koffer')}
        fallback="/trip"
        right={<IconButton testID="trip-menu" icon="ellipsis-horizontal" label={t('Weitere Aktionen')} onPress={() => setMenuOpen((o) => !o)} />}
      />
      {menuOpen ? (
        <>
          <Pressable
            style={styles.menuBackdrop}
            onPress={() => setMenuOpen(false)}
            accessibilityLabel={t('Menü schließen')}
            testID="trip-menu-close"
          />
          <View style={styles.menu} testID="trip-menu-sheet">
            <Pressable
              testID="trip-reshuffle"
              accessibilityRole="button"
              accessibilityLabel={t('Neu mischen')}
              onPress={reshuffle}
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuPressed]}>
              <Ionicons name="shuffle" size={18} color={colors.text} />
              <Txt>{t('Neu mischen')}</Txt>
            </Pressable>
            <Pressable
              testID="trip-delete"
              accessibilityRole="button"
              accessibilityLabel={t('Reise löschen')}
              onPress={() => void remove()}
              style={({ pressed }) => [styles.menuItem, pressed && styles.menuPressed]}>
              <Ionicons name="trash-outline" size={18} color={colors.dislike} />
              <Txt style={{ color: colors.dislike }}>{t('Reise löschen')}</Txt>
            </Pressable>
          </View>
        </>
      ) : null}

      <ScrollView ref={scrollRef} contentContainerStyle={styles.content} testID="trip-scroll">
        <View style={styles.head}>
          <Txt variant="label" style={{ color: colors.highlight }}>
            {countdown(trip.start, trip.end, today)}
          </Txt>
          <Txt variant="display" numberOfLines={2} testID="trip-title">
            {tripTitle(trip)}
          </Txt>
          <Txt variant="small" muted>
            {formatRange(trip.start, trip.end)} · {daysLabel(fullLength)}
          </Txt>
        </View>

        <View style={styles.weather}>
          <WeatherStrip trip={trip} />
          <Txt variant="caption" style={styles.source} testID="trip-weather-source">
            {sourceLabel(trip, today)}
          </Txt>
        </View>

        <View style={styles.block}>
          <LuggageCard trip={trip} garments={garments} onChange={repack} />
        </View>

        {reserve.length ? (
          <View style={styles.block}>
            <ReserveCard
              suggestions={reserve}
              onAccept={(s) => {
                acceptReserve(trip, s);
                announce({
                  tone: 'success',
                  text: t('Eingepackt: {name}. Steht auf der Packliste, für alle Fälle.', { name: s.garment?.name ?? s.extra?.label ?? '' }),
                });
              }}
              onSkip={(s) => skipReserve(trip, s.kind)}
            />
          </View>
        ) : null}

        {fullLength > TRIP_MAX_DAYS ? (
          <Notice
            tone="info"
            text={t('Wir planen die ersten {days} Tage, danach kombinierst du aus dem Koffer neu.', { days: TRIP_MAX_DAYS })}
            style={styles.block}
          />
        ) : null}

        {update ? (
          <Notice
            tone="warning"
            icon="partly-sunny-outline"
            text={t('{news}: {headline}. Koffer anpassen?', {
              news: update.news === 'changed' ? t('Die Vorhersage hat sich geändert') : t('Die Vorhersage ist da'),
              headline: forecastHeadline(changed),
            })}
            style={styles.block}
            action={
              <View style={styles.noticeActions}>
                <TextLink testID="trip-adapt" label={t('Anpassen')} onPress={adapt} />
                <TextLink testID="trip-keep" label={t('So lassen')} onPress={keep} color={colors.textMuted} />
              </View>
            }
          />
        ) : null}
        {message ? (
          <Notice
            tone={message.tone}
            icon={message.tone === 'success' ? 'checkmark-circle-outline' : 'information-circle-outline'}
            text={message.text}
            style={styles.block}
            action={<IconButton testID="trip-message-close" icon="close" size={16} label={t('Hinweis schließen')} onPress={() => setMessage(null)} />}
          />
        ) : null}

        <View style={styles.segments} accessibilityRole="tablist">
          {(
            [
              ['pack', t('Packliste')],
              ['outfits', t('Outfits')],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              testID={`trip-tab-${key}`}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: segment === key }}
              onPress={() => setSegment(key)}
              style={[styles.segment, segment === key && styles.segmentOn]}>
              <Txt variant="button" style={segment === key ? undefined : { color: colors.textMuted }}>
                {label}
              </Txt>
            </Pressable>
          ))}
        </View>

        {gaps.length ? (
          <Notice
            tone="info"
            icon="shirt-outline"
            text={
              gaps.length === 1
                ? t('Für {date} fehlt noch etwas Passendes.', {
                    date: shortDate(gaps[0].date),
                  })
                : t('Für {count} Tage fehlt noch etwas Passendes.', {
                    count: gaps.length,
                  })
            }
            style={styles.block}
            action={<TextLink testID="trip-gap-wardrobe" label={t('Zum Schrank')} onPress={() => router.navigate('/' as never)} />}
          />
        ) : null}

        {segment === 'pack' ? (
          <View style={styles.block}>
            <PackList
              trip={trip}
              garments={garments}
              wardrobeType={wardrobeType}
              onTogglePiece={(g) => togglePacked(trip.id, g)}
              onToggleExtra={(e) => toggleExtra(trip.id, e)}
              onAddExtra={(l) => addExtra(trip.id, l)}
              onRemoveExtra={(e) => removeExtra(trip.id, e)}
              onEditPiece={(garment) => setTarget({ kind: 'piece', garment })}
              onSwapPiece={(garment) => setTarget({ kind: 'piece', garment, pick: true })}
              onRemovePiece={removeByHand}
              onAddPiece={() => setTarget({ kind: 'add' })}
            />
            <ChildPackCards trip={trip} onAdd={(l) => addExtra(trip.id, l)} />
          </View>
        ) : (
          <View style={styles.days}>
            <Txt variant="small" muted testID="trip-outfits-hint">
              {t('Tippe auf ein Teil, um es auszutauschen. Der Koffer passt sich an.')}
            </Txt>
            {trip.days.map((d, i) => {
              const line = dayWeatherLine(d, tripLat(trip));
              const extra = dayAccessories(trip, d, garments);
              return (
                <PlannedCard
                  key={d.date}
                  testID={`trip-day-${d.date}`}
                  tone="neutral"
                  icon="calendar-outline"
                  title={t('Tag {day} · {date}', {
                    day: i + 1,
                    date: shortDate(d.date),
                  })}
                  subtitle={occasionLabel(d.occasion, customOccasions) || t('Casual')}
                  note={
                    <View style={styles.dayWeather}>
                      <Ionicons name={line.icon as IconName} size={14} color={colors.textMuted} />
                      <Txt variant="caption">{line.text}</Txt>
                    </View>
                  }
                  garments={resolve(d.garmentIds)}
                  onPressGarment={(garment) => setTarget({ kind: 'piece', garment, date: d.date })}
                  emptyText={t('Für diesen Tag fehlt noch etwas Passendes. Mit einem anderen Anlass klappt es vielleicht.')}
                  style={styles.dayCard}>
                  {extra.length ? (
                    <View style={styles.dayExtra} testID={`trip-day-extra-${d.date}`}>
                      <Txt variant="caption">{t('Dazu bei diesem Wetter')}</Txt>
                      <PieceStrip
                        garments={extra}
                        captions={false}
                        background={colors.bg}
                        onPressGarment={(garment) => setTarget({ kind: 'piece', garment })}
                      />
                    </View>
                  ) : null}
                  <View style={styles.dayActions}>
                    <TextLink testID={`trip-swap-${d.date}`} label={t('Anderes Outfit')} onPress={() => swap(d)} />
                    <TextLink
                      testID={`trip-occasion-${d.date}`}
                      label={occasionFor === d.date ? t('Fertig') : t('Anlass ändern')}
                      color={colors.textMuted}
                      onPress={() => setOccasionFor((x) => (x === d.date ? null : d.date))}
                    />
                  </View>
                  {exhausted === d.date ? (
                    <Txt variant="caption" testID={`trip-exhausted-${d.date}`}>
                      {t('Keine weiteren Outfits für diesen Tag. Nochmal tippen beginnt von vorn.')}
                    </Txt>
                  ) : null}
                  {occasionFor === d.date ? (
                    <View style={styles.occasionChips}>
                      {occasions.map((o) => (
                        <Chip
                          key={o.id}
                          testID={`trip-day-occasion-${d.date}-${o.id}`}
                          label={o.label}
                          icon={o.icon as IconName}
                          selected={o.id === d.occasion}
                          style={o.id === d.occasion ? undefined : styles.chipOnCard}
                          onPress={() => {
                            if (o.id !== d.occasion) swap(d, o.id);
                            setOccasionFor(null);
                          }}
                        />
                      ))}
                    </View>
                  ) : null}
                </PlannedCard>
              );
            })}
            <CombosSection trip={trip} garments={garments} prefs={prefs} bagMode={wardrobeType === 'men' ? 'optional' : 'preferred'} />
            <Button
              testID="trip-adopt"
              label={adoptedNow || trip.adoptedAt ? t('Im Kalender') : t('Outfits in den Kalender übernehmen')}
              icon={adoptedNow || trip.adoptedAt ? 'checkmark-circle-outline' : 'calendar-outline'}
              variant="secondary"
              onPress={() => void adopt()}
            />
            <Txt variant="caption" center testID="trip-adopt-hint">
              {trip.adoptedAt
                ? t('Steht im Tagebuch und morgens unter „Heute“. Änderungen hier übernimmt der Kalender automatisch.')
                : t('Dann stehen sie im Tagebuch und morgens unter „Heute“.')}
            </Txt>
          </View>
        )}
      </ScrollView>
      {edit ? (
        <View style={styles.snackWrap} pointerEvents="box-none">
          <View style={styles.snack} testID="trip-edit-message" accessibilityLiveRegion="polite">
            <Txt variant="small" style={styles.snackText}>
              {edit.text}
            </Txt>
            <TextLink
              testID="trip-edit-undo"
              label={t('Rückgängig')}
              color={colors.onAccent}
              onPress={() => {
                undoTripEdit(edit.before);
                setEdit(null);
              }}
            />
          </View>
        </View>
      ) : null}
      <PieceSheet
        trip={trip}
        target={target}
        onClose={() => setTarget(null)}
        onSwap={(old, next, date) => {
          // Zweimal dieselbe Art („Pullover statt Pullover“): dann doch die vollen Namen.
          const same = shortName(old) === shortName(next);
          const lead = t('{next} statt {old}.', { next: same ? next.name : shortName(next), old: same ? old.name : shortName(old) });
          reportEdit(swapTripPiece(trip, old.id, next.id, date), lead, [old.id, next.id]);
        }}
        onRemove={removeByHand}
        onPlan={(g, date) => reportEdit(planTripPiece(trip, g.id, date), t('{name} ist eingeplant.', { name: shortName(g) }), [g.id])}
        onAdd={(g) => {
          const { trip: after, date } = addTripPiece(trip, g.id);
          const name = shortName(g);
          reportEdit(after, date ? t('{name} ist eingepackt und eingeplant.', { name }) : t('{name} ist eingepackt.', { name }), [g.id]);
        }}
        onOpenGarment={(g) => {
          setTarget(null);
          router.push(`/garment/${g.id}` as never);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: {
    paddingBottom: spacing.xxl * 2,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  head: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  weather: { marginTop: spacing.lg, gap: spacing.sm },
  strip: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  stripDay: {
    alignItems: 'center',
    gap: spacing.xs,
    minWidth: 56,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  stripLabel: { color: colors.textMuted },
  stripTemp: { fontWeight: '600' },
  stripSeason: { color: colors.textMuted },
  stripPlace: { color: colors.textMuted, maxWidth: 88 },
  source: { paddingHorizontal: spacing.lg },
  block: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  noticeActions: { gap: spacing.sm, alignItems: 'flex-end' },
  segments: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    padding: spacing.xxs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
  },
  segmentOn: { backgroundColor: colors.bg, ...shadow.sm },
  days: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    gap: spacing.md,
  },
  combos: { gap: spacing.sm, paddingTop: spacing.md },
  combosHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dayCard: {},
  dayExtra: { gap: spacing.xs },
  snackWrap: { position: 'absolute', left: 0, right: 0, bottom: spacing.xl, paddingHorizontal: spacing.lg, alignItems: 'center' },
  snack: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    width: '100%',
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.accent,
    ...shadow.md,
  },
  snackText: { flex: 1, color: colors.onAccent },
  dayWeather: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dayActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  occasionChips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chipOnCard: { backgroundColor: colors.bg },
  menuBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 10,
  },
  menu: {
    position: 'absolute',
    top: 52,
    right: spacing.md,
    zIndex: 11,
    minWidth: 200,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    ...shadow.md,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
  },
  menuPressed: { backgroundColor: colors.surface },
});
