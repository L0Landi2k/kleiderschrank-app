import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { defaultOccasion, formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { PieceStrip } from '@/components/outfit/PieceStrip';
import { TripTopBar } from '@/components/trip/TripTopBar';
import { Button, EmptyState, IconButton, Screen, Txt, type IconName } from '@/components/ui';
import { fixedTripOccasions } from '@/domain/calendarOccasion';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { wornOrPlanned } from '@/domain/laundry';
import { occasionLabel } from '@/domain/occasions';
import { missingForOutfits, outfitKey } from '@/domain/outfitEngine';
import { validPlanFor } from '@/domain/planning';
import { addDays } from '@/domain/rotation';
import type { Garment, OccasionId } from '@/domain/types';
import { feltTemperature, weatherAdvice, weatherIcon, type DayWeather } from '@/domain/weather';
import { planWeek, swapDay, type WeekDayInput } from '@/domain/weekPlan';
import { wearableNow } from '@/domain/seasonSwap';
import { t, tp } from '@/i18n';
import { calendarAvailable, calendarPermission, eventsBetween } from '@/services/calendar';
import { useSettings } from '@/store/settings';
import { useActiveGarments, useCurrentCustoms, useWardrobe } from '@/store/wardrobe';
import { selectDay, useWeather } from '@/store/weather';
import { colors, radius, spacing } from '@/theme';

/** So viele Tage plant die Woche (ab morgen). */
const WEEK_DAYS = 7;

/**
 * Woche planen: für die nächsten sieben Tage je ein Outfit mit Wetter und Anlass des Tages
 * (Wochentag bzw. Kalender), möglichst ohne Wiederholungen. Tage lassen sich tauschen oder
 * auslassen; „Woche übernehmen“ legt die Pläne an (wie „Für morgen planen“, nur für alle Tage).
 */
export function WeekPlanScreen() {
  const garments = useActiveGarments();
  const allGarments = useWardrobe((s) => s.garments);
  const prefs = useWardrobe((s) => s.prefs);
  const planned = useWardrobe((s) => s.planned);
  const planOutfit = useWardrobe((s) => s.planOutfit);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const currentCustoms = useCurrentCustoms();
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const laundryDays = useWardrobe((s) => s.profile.laundryDays);
  const wearLog = useWardrobe((s) => s.wearLog);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const hydrated = useWardrobe((s) => s.hydrated);
  const weather = useWeather();
  const calendarOn = useSettings((s) => s.calendarHints);

  const today = isoDate();
  const dates = Array.from({ length: WEEK_DAYS }, (_, i) => addDays(today, i + 1));
  const pool = wearableNow(forWardrobe(garments, wardrobeType));
  const missing = missingForOutfits(pool);
  // Heute Geplantes ist morgen in der Wäsche; die übrigen Tage zählt `planWeek` selbst mit.
  const worn = wornOrPlanned(wearLog, planned.filter((p) => p.date === today), today);
  const bagMode = wardrobeType === 'men' ? ('optional' as const) : ('preferred' as const);

  // Termine aus dem Kalender (falls eingeschaltet) bestimmen den Anlass des Tages.
  const [calendar, setCalendar] = useState<Record<string, OccasionId> | null>(null);
  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!calendarOn || !calendarAvailable() || (await calendarPermission()) !== 'granted') {
        if (alive) setCalendar({});
        return;
      }
      const start = parseIsoDate(dates[0]);
      const end = parseIsoDate(addDays(dates[dates.length - 1], 1));
      const events = await eventsBetween(start, end).catch(() => []);
      if (alive) setCalendar(fixedTripOccasions(events, dates, currentCustoms, { wholeDayOnly: true }));
    })();
    return () => {
      alive = false;
    };
    // Einmal beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dayWeather = (date: string): DayWeather | undefined => selectDay(weather, date);
  const inputs: WeekDayInput[] = dates.map((date) => {
    const w = dayWeather(date);
    const advice = w ? weatherAdvice(w) : undefined;
    const plan = validPlanFor(planned, date, allGarments);
    return {
      date,
      occasion: plan?.occasion ?? calendar?.[date] ?? defaultOccasion(parseIsoDate(date)),
      weather: advice && { season: advice.season, outer: advice.outer, rain: advice.rain },
      keep: plan?.garmentIds,
    };
  });

  const [proposal, setProposal] = useState<Record<string, string[]> | null>(null);
  const [shown, setShown] = useState<Record<string, string[]>>({});
  const [skipped, setSkipped] = useState<Set<string>>(new Set());
  if (hydrated && calendar && !missing && !proposal) {
    setProposal(planWeek(pool, prefs, inputs, { customOccasions, bagMode, lastSuggested, worn, laundryDays }));
  }

  const byId = new Map(allGarments.map((g) => [g.id, g]));
  const resolve = (ids: string[]) => ids.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  const existing = (date: string) => validPlanFor(planned, date, allGarments);

  const swap = (day: WeekDayInput) => {
    if (!proposal) return;
    const current = proposal[day.date];
    const otherDays = Object.entries(proposal).filter(([d]) => d !== day.date && !skipped.has(d));
    const others = otherDays.map(([, ids]) => ids);
    const seen = [...(shown[day.date] ?? []), ...(current ? [outfitKey(current)] : [])];
    const next = swapDay(pool, prefs, { ...day, keep: undefined }, others, seen, {
      customOccasions,
      bagMode,
      lastSuggested,
      laundryDays,
      worn: [...worn, ...otherDays.map(([date, garmentIds]) => ({ date, garmentIds }))],
    });
    if (!next) return;
    setShown((s) => ({ ...s, [day.date]: seen }));
    setProposal((p) => ({ ...p, [day.date]: next }));
    setSkipped((s) => {
      const n = new Set(s);
      n.delete(day.date);
      return n;
    });
  };

  const toggleSkip = (date: string) =>
    setSkipped((s) => {
      const n = new Set(s);
      if (n.has(date)) n.delete(date);
      else n.add(date);
      return n;
    });

  const toSave = proposal
    ? inputs.filter((d) => {
        const ids = proposal[d.date];
        if (!ids || skipped.has(d.date)) return false;
        const plan = existing(d.date);
        return !plan || outfitKey(plan.garmentIds) !== outfitKey(ids);
      })
    : [];

  const save = () => {
    if (!proposal) return;
    for (const d of toSave) planOutfit({ date: d.date, garmentIds: proposal[d.date], occasion: typeof d.occasion === 'string' ? d.occasion : d.occasion.id });
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/today' as never);
  };

  return (
    <Screen>
      <TripTopBar title={t('Woche planen')} fallback="/(tabs)/today" />
      {missing ? (
        <EmptyState icon="shirt-outline" title={t('Noch keine Outfits möglich')} text={missing} />
      ) : !proposal ? null : (
        <>
          <ScrollView contentContainerStyle={styles.list} testID="week-list">
            <Txt muted style={styles.intro}>
              {t('Ein Outfit für jeden Tag, passend zu Wetter und Anlass, möglichst ohne Wiederholung. Tausche, was dir nicht gefällt.')}
            </Txt>
            {inputs.map((day) => {
              const ids = proposal[day.date];
              const off = skipped.has(day.date);
              const plan = existing(day.date);
              const isPlanned = !!plan && !!ids && outfitKey(plan.garmentIds) === outfitKey(ids);
              const w = dayWeather(day.date);
              const occasion = typeof day.occasion === 'string' ? day.occasion : day.occasion.id;
              return (
                <View key={day.date} style={[styles.day, off && styles.dayOff]} testID={`week-day-${day.date}`}>
                  <View style={styles.dayHead}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="title" numberOfLines={1}>
                        {formatLongDate(parseIsoDate(day.date))}
                      </Txt>
                      <View style={styles.meta}>
                        {w ? (
                          <>
                            <Ionicons name={weatherIcon(w.code) as IconName} size={14} color={colors.textMuted} />
                            <Txt variant="caption">{`${Math.round(feltTemperature(w))}°`}</Txt>
                            <Txt variant="caption">·</Txt>
                          </>
                        ) : null}
                        <Txt variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {occasionLabel(occasion, customOccasions)}
                          {isPlanned ? ` · ${t('geplant')}` : ''}
                        </Txt>
                      </View>
                    </View>
                    <IconButton
                      testID={`week-swap-${day.date}`}
                      icon="shuffle"
                      size={20}
                      filled
                      label={t('Anderes Outfit')}
                      onPress={() => swap(day)}
                    />
                    <IconButton
                      testID={`week-skip-${day.date}`}
                      icon={off ? 'add' : 'close'}
                      size={20}
                      filled
                      label={off ? t('Tag wieder planen') : t('Tag auslassen')}
                      onPress={() => toggleSkip(day.date)}
                    />
                  </View>
                  {off ? (
                    <Txt variant="caption">{t('Ausgelassen')}</Txt>
                  ) : ids ? (
                    <PieceStrip garments={resolve(ids)} onPressGarment={(g) => router.push(`/garment/${g.id}` as never)} testIDFor={(g) => `week-piece-${day.date}-${g.id}`} />
                  ) : (
                    <Txt variant="caption">{t('Für diesen Tag passt gerade nichts zusammen.')}</Txt>
                  )}
                </View>
              );
            })}
          </ScrollView>
          <View style={styles.footer}>
            <Button
              testID="week-save"
              label={toSave.length ? tp(toSave.length, '1 Tag übernehmen', '{count} Tage übernehmen') : t('Alles schon geplant')}
              icon="calendar-outline"
              disabled={!toSave.length}
              onPress={save}
            />
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md },
  intro: { marginBottom: spacing.xs },
  day: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.bg, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  dayOff: { opacity: 0.55 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  meta: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xxs },
  footer: { padding: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
