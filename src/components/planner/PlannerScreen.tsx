import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { useRecapOffer } from '@/components/recap/RecapTeaser';
import { monthName } from '@/components/recap/recapText';
import { Chevron, PieceRow, ToneCard, ToneHead } from '@/components/tone';
import { capitalize } from '@/components/text';
import { formatRange, weekdayShort } from '@/components/trip/format';
import { Button, Header, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { isoDate } from '@/domain/catalog';
import { wearStreak } from '@/domain/habit';
import { recapTier } from '@/domain/monthRecap';
import { validPlanFor } from '@/domain/planning';
import { previewPair, timeline, type TimelineDay } from '@/domain/timeline';
import { needsNavHint } from '@/domain/tour';
import { packProgress, sortTrips, tripPieces } from '@/domain/trip';
import { tripTitle } from '@/domain/tripStops';
import type { Garment, Trip } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useTrackSeen } from '@/services/metrics';
import { useTrips } from '@/store/trips';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, sizes, spacing, stroke, tones } from '@/theme';

const openDiary = (day?: string) => router.push((day ? `/diary?day=${day}` : '/diary') as never);
const openWeek = () => router.push('/week' as never);
const newTrip = () => router.push('/trip/new' as never);

/** Reiter „Planer“: eine Zeitleiste (getragen | heute | geplant), Koffer und Serie. Der Monatskalender liegt unter „Tagebuch“. */
export function PlannerScreen() {
  useTrackSeen('planner_open');
  const hydrated = useWardrobe((s) => s.hydrated);
  const tripsHydrated = useTrips((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const planned = useWardrobe((s) => s.planned);
  const navHintSeen = useWardrobe((s) => s.profile.navHintSeen);
  const setProfile = useWardrobe((s) => s.setProfile);
  const trips = useTrips((s) => s.trips);

  if (!hydrated || !tripsHydrated) {
    return (
      <Screen>
        <Header title={t('Planer')} />
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  const today = isoDate();
  const days = timeline(wearLog, planned, garments, today);
  const fresh = wearLog.length === 0 && days.every((d) => d.state === 'open');
  const next = sortTrips(trips, today).upcoming[0];

  return (
    <Screen>
      <Header
        title={t('Planer')}
        subtitle={t('Woche, Koffer, Tagebuch')}
        right={fresh ? undefined : <Button testID="planner-diary" small variant="secondary" icon="calendar-outline" label={t('Tagebuch')} onPress={() => openDiary()} />}
      />
      <ScrollView contentContainerStyle={styles.list} testID="planner-scroll">
        {needsNavHint(garments, navHintSeen) ? (
          <Notice
            tone="info"
            icon="information-circle-outline"
            text={t('Neu sortiert: Dein Tagebuch öffnest du jetzt oben rechts. Gespeicherte Outfits und deine Zahlen liegen im Schrank.')}
            style={styles.flush}
            action={<TextLink testID="nav-hint-ok" label={t('Verstanden')} onPress={() => setProfile({ navHintSeen: true })} />}
          />
        ) : null}
        {fresh ? (
          <ToneCard tone="plan" testID="planner-week-intro">
            <ToneHead tone="plan" colored icon="calendar" title={t('Woche planen')} text={t('Sieben Outfits, passend zu Wetter und Terminen')} />
            <Button testID="planner-week" label={t('Woche planen')} onPress={openWeek} />
          </ToneCard>
        ) : (
          <Timeline days={days} today={today} />
        )}
        {next ? <TripCard trip={next} more={trips.length > 1} /> : <TripIntro past={trips.length > 0} />}
        <StreakCard today={today} />
      </ScrollView>
    </Screen>
  );
}

function Timeline({ days, today }: { days: TimelineDay[]; today: string }) {
  const garments = useWardrobe((s) => s.garments);
  const planned = useWardrobe((s) => s.planned);
  const logWear = useWardrobe((s) => s.logWear);
  const removePlan = useWardrobe((s) => s.removePlan);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const now = days.find((d) => d.when === 'today')!;
  const plan = now.state === 'planned' ? validPlanFor(planned, today, garments) : undefined;

  const wearPlan = () => {
    if (!plan) return;
    logWear({ garmentIds: plan.garmentIds, occasion: plan.occasion, date: today });
    removePlan(plan.id);
  };

  return (
    <ToneCard testID="planner-timeline" style={styles.timeline}>
      <View style={styles.between}>
        <Txt variant="title">{t('Deine Woche')}</Txt>
        <View style={styles.legend}>
          <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.text} />
          <Txt variant="caption">{t('getragen')}</Txt>
          <Ionicons name="time-outline" size={iconSize.sm} color={colors.textMuted} style={styles.legendGap} />
          <Txt variant="caption">{t('geplant')}</Txt>
        </View>
      </View>
      <View style={styles.days}>
        {days.map((d) => (
          <Day key={d.date} day={d} pieces={previewPair(d.garmentIds.flatMap((id) => byId.get(id) ?? []))} />
        ))}
      </View>
      <View style={styles.actions}>
        {now.state === 'worn' ? null : plan ? (
          <Button testID="planner-wear" label={t('Heute tragen')} onPress={wearPlan} style={styles.action} />
        ) : (
          <Button testID="planner-today" label={t('Outfit für heute')} onPress={() => router.navigate('/(tabs)/today' as never)} style={styles.action} />
        )}
        <Button testID="planner-week" variant="outline" label={t('Woche planen')} onPress={openWeek} style={[styles.action, styles.whiteButton]} />
      </View>
    </ToneCard>
  );
}

function Day({ day, pieces }: { day: TimelineDay; pieces: Garment[] }) {
  const isToday = day.when === 'today';
  const status = day.state === 'worn' ? t('getragen') : day.state === 'planned' ? t('geplant') : day.when === 'past' ? t('nichts eingetragen, nachtragen') : t('noch frei, planen');
  return (
    <Pressable
      testID={`planner-day-${day.date}`}
      accessibilityRole="button"
      accessibilityLabel={`${formatLongDate(parseIsoDate(day.date))}, ${status}`}
      onPress={() => openDiary(day.date)}
      style={({ pressed }) => [styles.day, isToday && styles.dayToday, pressed && { opacity: opacity.pressed }]}>
      <View style={[styles.dayHead, isToday && styles.dayHeadToday]}>
        <Txt variant="caption" numberOfLines={1} adjustsFontSizeToFit style={isToday && styles.onAccent}>
          {/* „Aujourd'hui“ passt nicht in die Spalte: dann steht der Wochentag da, die schwarze Marke zeigt den Tag. */}
          {isToday && t('Heute').length <= 7 ? t('Heute') : weekdayShort(day.date)}
        </Txt>
        <Txt variant="button" style={isToday && styles.onAccent}>
          {Number(day.date.slice(8))}
        </Txt>
      </View>
      {day.state === 'open' ? (
        <View style={[styles.slot, styles.slotOpen]}>
          <Ionicons name="add" size={iconSize.sm} color={colors.textMuted} />
        </View>
      ) : (
        <View style={[styles.slot, isToday && styles.slotToday]}>
          {pieces.map((g) => (
            <GarmentImage key={g.id} garment={g} aspect={null} background="transparent" padding={0} style={styles.slotPiece} />
          ))}
        </View>
      )}
      <View style={styles.mark}>
        {day.state === 'worn' ? (
          <Ionicons name="checkmark-circle" size={iconSize.sm} color={colors.text} />
        ) : day.state === 'planned' ? (
          <Ionicons name="time-outline" size={iconSize.sm} color={colors.textMuted} />
        ) : null}
      </View>
    </Pressable>
  );
}

function TripCard({ trip, more }: { trip: Trip; more: boolean }) {
  const garments = useWardrobe((s) => s.garments);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const pieces = tripPieces(trip).flatMap((id) => byId.get(id) ?? []);
  const p = packProgress(trip);
  const share = p.total ? p.done / p.total : 0;
  const packed = p.total ? t('{done} von {total} eingepackt', { done: p.done, total: p.total }) : '';
  const range = formatRange(trip.start, trip.end);
  return (
    <ToneCard tone="plan" testID="planner-trip">
      <Pressable
        testID="planner-trip-open"
        accessibilityRole="button"
        accessibilityLabel={[t('Koffer packen'), tripTitle(trip), range, packed].filter(Boolean).join(', ')}
        onPress={() => router.push(`/trip/${trip.id}` as never)}
        style={({ pressed }) => [styles.tripBody, pressed && { opacity: opacity.pressed }]}>
        <ToneHead tone="plan" colored icon="briefcase" eyebrow={t('Koffer packen')} title={tripTitle(trip)} text={range} right={<Chevron />} />
        {pieces.length ? <PieceRow garments={pieces} max={5} tall /> : null}
        {p.total ? (
          <View style={styles.packRow}>
            <View style={styles.bar}>
              <View style={[styles.barFill, { width: `${Math.round(share * 100)}%` }]} />
            </View>
            <Txt variant="small" style={styles.packText}>
              {packed}
            </Txt>
          </View>
        ) : null}
      </Pressable>
      <View style={styles.tripFooter}>
        <Pressable testID="planner-trip-new" accessibilityRole="button" accessibilityLabel={t('Neue Reise')} onPress={newTrip} style={({ pressed }) => [styles.footerLink, pressed && { opacity: opacity.pressed }]}>
          <Ionicons name="add" size={iconSize.sm} color={colors.text} />
          <Txt variant="button">{t('Neue Reise')}</Txt>
        </Pressable>
        {more ? (
          <Pressable testID="planner-trips" accessibilityRole="button" accessibilityLabel={t('Alle Reisen')} onPress={() => router.push('/trip' as never)} style={({ pressed }) => [styles.footerLink, pressed && { opacity: opacity.pressed }]}>
            <Txt variant="button">{t('Alle Reisen')}</Txt>
            <Chevron />
          </Pressable>
        ) : null}
      </View>
    </ToneCard>
  );
}

function TripIntro({ past }: { past: boolean }) {
  return (
    <ToneCard tone="plan" testID="planner-trip-intro">
      <ToneHead tone="plan" colored icon="briefcase" title={t('Koffer packen')} text={t('Ziel und Tage eingeben, Outfits und Packliste kommen von Tuckly')} />
      <Button testID="planner-trip-new" variant="outline" label={t('Reise anlegen')} onPress={newTrip} style={styles.whiteButton} />
      {past ? (
        <View style={styles.centerLink}>
          <TextLink testID="planner-trips" label={t('Alle Reisen')} color={tones.plan.ink} onPress={() => router.push('/trip' as never)} />
        </View>
      ) : null}
    </ToneCard>
  );
}

function StreakCard({ today }: { today: string }) {
  const wearLog = useWardrobe((s) => s.wearLog);
  const offer = useRecapOffer();
  const streak = wearStreak(wearLog, today);
  const month = today.slice(0, 7);
  const outfits = wearLog.filter((w) => w.date.startsWith(month)).length;

  if (wearLog.length === 0) {
    return (
      <ToneCard testID="planner-streak-intro">
        <ToneHead tone="today" icon="flame" title={t('Starte deine Serie')} text={t('Einmal tippen am Tag. Danach siehst du, was du wirklich trägst.')} />
        <Button testID="planner-streak-start" variant="outline" label={t('Heute eintragen')} onPress={() => router.navigate('/(tabs)/today' as never)} style={styles.whiteButton} />
      </ToneCard>
    );
  }
  // Rückblick: erst der frisch beendete Monat, sonst der laufende, sobald er etwas hergibt.
  const recap = offer ?? (recapTier(wearLog.filter((w) => w.date.startsWith(month)), month, today) === 'full' ? month : undefined);
  const title = streak.current > 0 ? tp(streak.current, '1 Tag in Folge', '{count} Tage in Folge') : t('Starte deine Serie');
  const text = capitalize(
    outfits
      ? tp(outfits, 'Im {month} ein Outfit getragen', 'Im {month} {count} Outfits getragen', { month: monthName(month) })
      : t('Im {month} noch nichts eingetragen', { month: monthName(month) }),
  );
  return (
    <ToneCard
      tone="today"
      testID="planner-streak"
      label={recap ? `${title}. ${text}. ${t('Rückblick ansehen')}` : `${title}. ${text}. ${t('Tagebuch öffnen')}`}
      onPress={() => (recap ? router.push(`/recap/${recap}` as never) : openDiary())}>
      <ToneHead
        tone="today"
        colored
        icon="flame"
        title={title}
        text={text}
        right={
          <View style={styles.streakRight}>
            {recap ? <Txt variant="button">{t('Rückblick')}</Txt> : null}
            <Chevron />
          </View>
        }
      />
    </ToneCard>
  );
}

const SLOT_HEIGHT = 92;

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  legendGap: { marginLeft: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  flush: { marginHorizontal: 0 },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  timeline: { paddingHorizontal: spacing.md },
  days: { flexDirection: 'row', gap: spacing.xs },
  day: { flex: 1, gap: spacing.xs, minWidth: 0 },
  dayToday: { flex: 1.2 },
  dayHead: { alignItems: 'center', paddingVertical: spacing.xs, borderRadius: radius.md },
  dayHeadToday: { backgroundColor: colors.accent },
  onAccent: { color: colors.onAccent },
  slot: { height: SLOT_HEIGHT, padding: spacing.xs, gap: spacing.xxs, borderRadius: radius.md, borderWidth: stroke.thin, borderColor: colors.bg, backgroundColor: colors.bg },
  slotToday: { borderColor: colors.accent },
  slotOpen: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'transparent', borderStyle: 'dashed', borderColor: colors.textFaint },
  slotPiece: { flex: 1 },
  mark: { height: iconSize.sm, alignItems: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1, paddingHorizontal: spacing.sm },
  whiteButton: { borderColor: colors.bg },
  tripBody: { gap: spacing.md },
  packRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bar: { flex: 1, height: sizes.bar, borderRadius: radius.pill, backgroundColor: colors.bg, overflow: 'hidden' },
  barFill: { height: sizes.bar, borderRadius: radius.pill, backgroundColor: tones.plan.mid },
  packText: { fontWeight: '600', color: tones.plan.ink },
  tripFooter: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tones.plan.mid, marginBottom: -spacing.sm },
  footerLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: sizes.icon },
  centerLink: { alignItems: 'center' },
  streakRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
