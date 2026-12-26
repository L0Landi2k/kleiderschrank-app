import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { GarmentImage } from '@/components/GarmentImage';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { PlannedCard } from '@/components/outfit/PlannedCard';
import { RecapTeaser, useRecapOffer } from '@/components/recap/RecapTeaser';
import { TripTopBar } from '@/components/trip/TripTopBar';
import { MONTHS_DE, WEEKDAYS_SHORT_MON, formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { Button, EmptyState, IconButton, Screen, SectionTitle, TextLink, Txt } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { recentCombos } from '@/domain/habit';
import { occasionLabel } from '@/domain/occasions';
import { recapTier } from '@/domain/monthRecap';
import { isPlanValid } from '@/domain/planning';
import { mainGarment } from '@/domain/timeline';
import type { Garment, PlannedOutfit, WearEntry } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing, tones } from '@/theme';

/** Tagebuch: Monatskalender mit Getragenem und Geplantem, Nachtragen und Zahlen des Monats. Einstieg über den Planer. */
export function DiaryScreen() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const outfits = useWardrobe((s) => s.outfits);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const removeWear = useWardrobe((s) => s.removeWear);
  const logWear = useWardrobe((s) => s.logWear);
  const planned = useWardrobe((s) => s.planned);
  const planOutfit = useWardrobe((s) => s.planOutfit);
  const removePlan = useWardrobe((s) => s.removePlan);
  const recapMonth = useRecapOffer();

  const params = useLocalSearchParams<{ day?: string }>();
  const today = isoDate();
  const [selected, setSelected] = useState(() => (params.day && /^\d{4}-\d{2}-\d{2}$/.test(params.day) ? params.day : today));
  const [month, setMonth] = useState(() => ({ y: Number(selected.slice(0, 4)), m: Number(selected.slice(5, 7)) - 1 }));

  const byId = new Map(garments.map((g) => [g.id, g]));
  const resolve = (ids: string[]) => ids.map((id) => byId.get(id)).filter((g): g is Garment => !!g);

  const entriesByDate = new Map<string, WearEntry[]>();
  for (const w of wearLog) {
    const list = entriesByDate.get(w.date);
    if (list) list.push(w);
    else entriesByDate.set(w.date, [w]);
  }

  // ── Kalender ──────────────────────────────────────────────────────────
  const monthPrefix = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;
  const firstWeekday = (new Date(month.y, month.m, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(month.y, month.m + 1, 0).getDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(`${monthPrefix}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);

  const shiftMonth = (delta: number) =>
    setMonth(({ y, m }) => {
      const d = new Date(y, m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  const monthEntries = wearLog.filter((w) => w.date.startsWith(monthPrefix));
  // Rückblick für den angezeigten Monat, sobald dort etwas eingetragen ist.
  // Laufender Monat: erst ab vollem Rückblick und nicht, solange der Hinweis auf den Vormonat steht –
  // sonst konkurrieren in der ersten Woche zwei Rückblick-Einstiege.
  const running = monthPrefix === today.slice(0, 7);
  const tier = monthPrefix <= today.slice(0, 7) ? recapTier(monthEntries, monthPrefix, today) : 'empty';
  const showRecapLink = running ? tier === 'full' && !recapMonth : tier !== 'empty';
  const selectedEntries = entriesByDate.get(selected) ?? [];

  // Geplante Outfits: nur heute und künftig, nur gültige (alle Teile da, nichts aussortiert).
  const plansByDate = new Map<string, PlannedOutfit>();
  for (const p of planned) if (p.date >= today && isPlanValid(p, garments)) plansByDate.set(p.date, p);
  const selectedPlan = selectedEntries.length === 0 ? plansByDate.get(selected) : undefined;

  // Nachtragen: gespeicherte Outfits und zuletzt Getragenes zur Auswahl für einen vergessenen Tag.
  const combos: { key: string; items: Garment[]; occasion?: WearEntry['occasion']; outfitId?: string }[] = [];
  for (const c of [...outfits.map((o) => ({ garmentIds: o.garmentIds, occasion: o.occasion, outfitId: o.id })), ...recentCombos(wearLog).map((c) => ({ ...c, outfitId: undefined }))]) {
    const items = resolve(c.garmentIds).filter((g) => !g.archivedAt);
    const key = items.map((g) => g.id).sort().join('|');
    if (items.length < 2 || combos.some((x) => x.key === key)) continue;
    combos.push({ key, items, occasion: c.occasion, outfitId: c.outfitId });
  }
  const canBackfill = selected <= today && selectedEntries.length === 0 && combos.length > 0;
  const canPlan = selected > today && !selectedPlan && combos.length > 0;

  const wearPlan = (p: PlannedOutfit) => {
    logWear({ garmentIds: p.garmentIds, occasion: p.occasion, date: p.date });
    removePlan(p.id);
  };

  const openGarment = (g: Garment) => router.push(`/garment/${g.id}` as never);

  if (!hydrated) {
    return (
      <Screen>
        <DiaryTopBar />
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  // Leerer Schrank und noch nichts eingetragen: nur ein Zustand statt Kalender, Einladung und Leerhinweis.
  if (garments.length === 0 && wearLog.length === 0 && outfits.length === 0) {
    return (
      <Screen>
        <DiaryTopBar />
        <EmptyState
          icon="calendar-outline"
          title={t('Dein Tagebuch ist leer')}
          text={t('Füge zuerst Teile zu deinem Kleiderschrank hinzu. Danach trägst du hier ein, was du anhast.')}
          action={<Button testID="diary-go-wardrobe" label={t('Zum Kleiderschrank')} icon="arrow-forward" onPress={() => router.navigate('/' as never)} />}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <DiaryTopBar />
      <ScrollView contentContainerStyle={styles.scroll} testID="diary-scroll">
        {recapMonth ? (
          <View style={styles.recapTeaser}>
            <RecapTeaser month={recapMonth} testID="recap-teaser-diary" />
          </View>
        ) : null}
        {/* Monatskalender */}
        <View style={styles.monthBar}>
          <IconButton testID="month-prev" icon="chevron-back" size={18} label={t('Vorheriger Monat')} onPress={() => shiftMonth(-1)} />
          <Txt variant="label" testID="month-title">
            {MONTHS_DE[month.m]} {month.y}
          </Txt>
          <IconButton testID="month-next" icon="chevron-forward" size={18} label={t('Nächster Monat')} onPress={() => shiftMonth(1)} />
        </View>
        {showRecapLink ? (
          <View style={styles.recapLink}>
            <TextLink
              testID="month-recap"
              label={t('Rückblick {month}', { month: MONTHS_DE[month.m] })}
              accessibilityLabel={t('Monatsrückblick {month} {year} öffnen', { month: MONTHS_DE[month.m], year: month.y })}
              color={colors.highlight}
              onPress={() => router.push(`/recap/${monthPrefix}` as never)}
            />
          </View>
        ) : null}
        <View style={styles.calendar}>
          {WEEKDAYS_SHORT_MON.map((d) => (
            <View key={d} style={styles.weekday}>
              <Txt variant="caption" style={styles.weekdayText}>
                {d}
              </Txt>
            </View>
          ))}
          {cells.map((date, i) => {
            if (!date) return <View key={`e${i}`} style={styles.cell} />;
            const entries = entriesByDate.get(date);
            const thumb = entries ? mainGarment(resolve(entries[0].garmentIds)) : undefined;
            const plan = entries ? undefined : plansByDate.get(date);
            const isSel = date === selected;
            const isToday = date === today;
            const day = Number(date.slice(8));
            return (
              <Pressable
                key={date}
                testID={`day-${date}`}
                accessibilityRole="button"
                accessibilityLabel={`${formatLongDate(parseIsoDate(date))}${entries ? t(', {count} Einträge', { count: entries.length }) : plan ? t(', Outfit geplant') : ''}`}
                accessibilityState={{ selected: isSel }}
                onPress={() => setSelected(date)}
                style={styles.cell}>
                {thumb ? (
                  // Getragen: das Hauptteil füllt die Zelle, die Zahl sitzt klein oben links.
                  <View style={[styles.cellInner, styles.cellWorn, isSel && styles.cellWornSelected]}>
                    <GarmentImage garment={thumb} aspect={null} background="transparent" padding={0} style={styles.thumb} />
                    <Txt variant="caption" style={[styles.cellCorner, isToday && styles.todayText]}>
                      {day}
                    </Txt>
                  </View>
                ) : (
                  <View style={[styles.cellInner, isSel && styles.cellSelected]}>
                    <Txt variant="small" style={[isToday && styles.todayText, isSel && { color: colors.onAccent }]}>
                      {day}
                    </Txt>
                    {entries ? (
                      <View style={[styles.dot, isSel && { backgroundColor: colors.onAccent }]} />
                    ) : plan ? (
                      <View testID={`day-plan-${date}`} style={[styles.planMarker, isSel && { borderColor: colors.onAccent }]} />
                    ) : isToday && !isSel ? (
                      <View style={styles.todayBar} />
                    ) : null}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>

        {[...plansByDate.keys()].some((d) => d.startsWith(monthPrefix) && !entriesByDate.has(d)) ? (
          <View style={styles.legend}>
            <View style={styles.legendMark} />
            <Txt variant="caption">{t('geplant')}</Txt>
          </View>
        ) : null}

        {/* Einträge des gewählten Tages */}
        <SectionTitle>{formatLongDate(parseIsoDate(selected))}</SectionTitle>
        {selectedPlan ? (
          <PlannedCard
            testID="diary-plan"
            title={selected === today ? t('Für heute geplant') : t('Geplant')}
            subtitle={occasionLabel(selectedPlan.occasion, customOccasions) || undefined}
            garments={resolve(selectedPlan.garmentIds)}
            onPressGarment={openGarment}
            primary={
              selected === today ? { testID: 'diary-plan-wear', label: t('Getragen'), onPress: () => wearPlan(selectedPlan) } : undefined
            }
            secondary={{ testID: 'diary-plan-remove', label: t('Plan entfernen'), onPress: () => removePlan(selectedPlan.id) }}
            style={styles.dayCard}
          />
        ) : selectedEntries.length === 0 ? (
          <Hint>
            {selected === today
              ? t('Heute noch nichts eingetragen. Tippe unter „Heute“ bei einem Vorschlag auf „Heute tragen“.')
              : selected > today
                ? combos.length
                  ? t('Dieser Tag liegt noch vor dir.')
                  : t('Dieser Tag liegt noch vor dir. Sobald du Outfits speicherst oder trägst, kannst du hier eines einplanen.')
                : t('An diesem Tag ist nichts eingetragen.')}
          </Hint>
        ) : (
          selectedEntries.map((w) => (
            <PlannedCard
              key={w.id}
              testID={`wear-entry-${w.id}`}
              tone="neutral"
              icon="checkmark-circle"
              title={t('Getragen')}
              subtitle={occasionLabel(w.occasion, customOccasions) || t('Outfit')}
              garments={resolve(w.garmentIds)}
              onPressGarment={openGarment}
              emptyText={t('Teile wurden gelöscht')}
              headerAction={
                <IconButton
                  testID={`wear-delete-${w.id}`}
                  icon="trash-outline"
                  size={18}
                  color={colors.textMuted}
                  label={t('Eintrag löschen')}
                  onPress={() => removeWear(w.id)}
                  style={styles.cardAction}
                />
              }
              style={styles.dayCard}
            />
          ))
        )}

        {canBackfill ? (
          <>
            <Hint style={styles.pickHint}>
              {selected === today ? t('Oder direkt hier eintragen:') : t('Vergessen? Tippe auf das Outfit, das du getragen hast:')}
            </Hint>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
              {combos.slice(0, 10).map((c, i) => (
                <Pressable
                  key={c.key}
                  testID={`backfill-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('Als getragen eintragen: {items}', { items: c.items.map((g) => g.name).join(', ') })}
                  onPress={() => logWear({ garmentIds: c.items.map((g) => g.id), occasion: c.occasion, outfitId: c.outfitId, date: selected })}
                  style={({ pressed }) => [styles.pickTile, pressed && { opacity: 0.8 }]}>
                  <OutfitCollage garments={c.items} aspect={3 / 4} style={styles.savedCollage} />
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {canPlan ? (
          <>
            <Hint style={styles.pickHint}>{t('Outfit für diesen Tag planen:')}</Hint>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
              {combos.slice(0, 10).map((c, i) => (
                <Pressable
                  key={c.key}
                  testID={`plan-pick-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('Für diesen Tag planen: {items}', { items: c.items.map((g) => g.name).join(', ') })}
                  onPress={() => planOutfit({ date: selected, garmentIds: c.items.map((g) => g.id), occasion: c.occasion })}
                  style={({ pressed }) => [styles.pickTile, pressed && { opacity: 0.8 }]}>
                  <OutfitCollage garments={c.items} aspect={3 / 4} style={styles.savedCollage} />
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {selected > today ? (
          <View style={styles.weekLink}>
            <Button testID="diary-week" small variant="secondary" icon="calendar-outline" label={t('Ganze Woche planen')} onPress={() => router.push('/week' as never)} />
          </View>
        ) : null}

        {monthEntries.length ? (
          <View style={styles.numbers}>
            <Txt variant="label" muted>
              {t('Im {month}', { month: MONTHS_DE[month.m] })}
            </Txt>
            <View style={styles.statRow}>
              <Stat value={monthEntries.length} label={tp(monthEntries.length, 'Outfit', 'Outfits')} />
              <Stat value={new Set(monthEntries.flatMap((w) => w.garmentIds)).size} label={t('Teile im Einsatz')} />
              <Stat value={new Set(monthEntries.map((w) => w.date)).size} label={t('Tage erfasst')} />
            </View>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** Leiser Hinweistext unter einer Abschnittsüberschrift (leere Zustände, Auswahlhinweise). */
function Hint({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  return (
    <Txt variant="small" muted style={[styles.hint, style]}>
      {children}
    </Txt>
  );
}

function DiaryTopBar() {
  return <TripTopBar title={t('Tagebuch')} />;
}

/** Kennzahl: Serifen-Zahl, darunter eine kurze Beschriftung in einer Zeile. */
function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="headline" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="caption" numberOfLines={1}>
        {label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: spacing.xxl * 2 },
  hint: { paddingHorizontal: spacing.lg },
  pickHint: { paddingTop: spacing.md, paddingBottom: spacing.sm },
  recapTeaser: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  recapLink: { alignItems: 'center', paddingBottom: spacing.sm },

  // Kalender
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs,
  },
  calendar: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.md },
  weekday: { width: `${100 / 7}%`, alignItems: 'center', paddingBottom: spacing.xs },
  weekdayText: { color: colors.textFaint },
  // Feste Zeilenhöhe: auf dem Telefon fast quadratisch, auf Tablets keine riesigen Zellen.
  cell: { width: `${100 / 7}%`, height: 54, padding: 2 },
  cellInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  cellSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  /** Getragen: Kachelgrund mit Miniatur. */
  cellWorn: { backgroundColor: colors.tile, overflow: 'hidden' },
  cellWornSelected: { borderColor: colors.accent },
  cellCorner: { position: 'absolute', top: 1, left: 4, fontSize: 10, lineHeight: 13, color: colors.text },
  thumb: { position: 'absolute', top: 12, bottom: 3, left: 5, right: 5, width: 'auto' },
  todayText: { fontWeight: '700' },
  todayBar: { position: 'absolute', bottom: 5, width: 12, height: 2, borderRadius: 1, backgroundColor: colors.text },
  dot: { position: 'absolute', bottom: 5, width: 5, height: 5, borderRadius: 3, backgroundColor: tones.plan.mid },
  /** Geplant (noch nicht getragen): Ring statt gefülltem Punkt. */
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingTop: spacing.sm },
  legendMark: { width: 7, height: 7, borderRadius: radius.pill, borderWidth: 1.5, borderColor: tones.plan.mid },
  planMarker: { position: 'absolute', bottom: 4, width: 7, height: 7, borderRadius: radius.pill, borderWidth: 1.5, borderColor: tones.plan.mid },

  // Tag
  dayCard: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  cardAction: { marginTop: -spacing.md, marginRight: -spacing.md },

  numbers: { marginHorizontal: spacing.lg, marginTop: spacing.xl, padding: spacing.lg, gap: spacing.md, borderRadius: radius.xl, backgroundColor: colors.surface },
  weekLink: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingTop: spacing.md },
  statRow: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, minWidth: 0 },

  // Listen
  tileRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs, gap: spacing.md },
  pickTile: { width: 104 },
  savedCollage: { borderRadius: radius.sm },
});
