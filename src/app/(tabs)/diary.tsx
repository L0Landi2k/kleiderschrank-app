import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import { GarmentImage } from '@/components/GarmentImage';
import { HabitCard } from '@/components/outfit/HabitCard';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { PlannedCard } from '@/components/outfit/PlannedCard';
import { MONTHS_DE, WEEKDAYS_SHORT_MON, daysBetweenIso, formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { Button, Divider, EmptyState, Header, IconButton, Screen, SectionTitle, Txt, type IconName } from '@/components/ui';
import { formatPrice, isoDate } from '@/domain/catalog';
import { USAGE_DAYS, recentCombos, wardrobeInsights, wearStreak } from '@/domain/habit';
import { occasionLabel } from '@/domain/occasions';
import { isPlanValid } from '@/domain/planning';
import { staleGarments } from '@/domain/rotation';
import type { Garment, Outfit, PlannedOutfit, WearEntry } from '@/domain/types';
import { useReminders } from '@/store/reminders';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

const MAIN_ORDER = ['dresses', 'tops', 'outerwear', 'bottoms', 'shoes', 'bags', 'accessories'];

export default function DiaryScreen() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const outfits = useWardrobe((s) => s.outfits);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const removeWear = useWardrobe((s) => s.removeWear);
  const removeOutfit = useWardrobe((s) => s.removeOutfit);
  const logWear = useWardrobe((s) => s.logWear);
  const recordFeedback = useWardrobe((s) => s.recordFeedback);
  const planned = useWardrobe((s) => s.planned);
  const planOutfit = useWardrobe((s) => s.planOutfit);
  const removePlan = useWardrobe((s) => s.removePlan);
  const staleDays = useReminders((s) => s.staleDays);

  const now = new Date();
  const today = isoDate(now);
  const [month, setMonth] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [selected, setSelected] = useState(today);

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
  const selectedEntries = entriesByDate.get(selected) ?? [];

  // Geplante Outfits: nur heute und künftig, nur gültige (alle Teile da, nichts aussortiert).
  const plansByDate = new Map<string, PlannedOutfit>();
  for (const p of planned) if (p.date >= today && isPlanValid(p, garments)) plansByDate.set(p.date, p);
  const selectedPlan = selectedEntries.length === 0 ? plansByDate.get(selected) : undefined;

  // ── Statistik ─────────────────────────────────────────────────────────
  const topWorn = garments
    .filter((g) => g.wearCount > 0)
    .sort((a, b) => b.wearCount - a.wearCount)
    .slice(0, 5);
  const costPerWear = topWorn.filter((g) => g.price != null && g.price > 0);
  // Dieselbe Regel wie in der Ladenhüter-Liste (Jahreszeit, „Behalten“, eingestellte Frist).
  const longUnworn = staleGarments(garments, { today, staleDays });
  const streak = wearStreak(wearLog, today);
  const insights = wardrobeInsights(garments, wearLog, today);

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
    recordFeedback({ garmentIds: p.garmentIds, verdict: 'worn', occasion: p.occasion });
    removePlan(p.id);
  };

  const openGarment = (g: Garment) => router.push(`/garment/${g.id}` as never);
  const openOutfit = (o: Outfit) =>
    router.push({ pathname: '/(tabs)/studio', params: { garments: o.garmentIds.join(','), outfitId: o.id } } as never);

  if (!hydrated) {
    return (
      <Screen>
        <Header title="Tagebuch" />
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header title="Tagebuch" subtitle="Was du getragen hast" />
      <ScrollView contentContainerStyle={styles.scroll} testID="diary-scroll">
        {/* Monatskalender */}
        <View style={styles.monthBar}>
          <IconButton testID="month-prev" icon="chevron-back" size={18} filled label="Vorheriger Monat" onPress={() => shiftMonth(-1)} />
          <Txt variant="label" testID="month-title">
            {MONTHS_DE[month.m]} {month.y}
          </Txt>
          <IconButton testID="month-next" icon="chevron-forward" size={18} filled label="Nächster Monat" onPress={() => shiftMonth(1)} />
        </View>
        <View style={styles.calendar}>
          {WEEKDAYS_SHORT_MON.map((d) => (
            <View key={d} style={styles.weekday}>
              <Txt variant="caption">{d}</Txt>
            </View>
          ))}
          {cells.map((date, i) => {
            if (!date) return <View key={`e${i}`} style={styles.cell} />;
            const entries = entriesByDate.get(date);
            const thumb = entries ? mainGarment(resolve(entries[0].garmentIds)) : undefined;
            const plan = entries ? undefined : plansByDate.get(date);
            const isSel = date === selected;
            const isToday = date === today;
            return (
              <Pressable
                key={date}
                testID={`day-${date}`}
                accessibilityRole="button"
                accessibilityLabel={`${formatLongDate(parseIsoDate(date))}${entries ? `, ${entries.length} Einträge` : plan ? ', Outfit geplant' : ''}`}
                accessibilityState={{ selected: isSel }}
                onPress={() => setSelected(date)}
                style={styles.cell}>
                <View style={[styles.cellInner, isToday && !isSel && styles.cellToday, isSel && styles.cellSelected]}>
                  <Txt variant="small" style={[isToday && styles.todayText, isSel && { color: colors.onAccent }]}>
                    {Number(date.slice(8))}
                  </Txt>
                  {thumb ? (
                    <View style={styles.thumbWrap}>
                      <GarmentImage garment={thumb} aspect={null} background="transparent" padding={0} style={styles.thumb} />
                    </View>
                  ) : entries ? (
                    <View style={[styles.dot, isSel && { backgroundColor: colors.onAccent }]} />
                  ) : plan ? (
                    <View testID={`day-plan-${date}`} style={[styles.planMarker, isSel && { borderColor: colors.onAccent }]} />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>

        {/* Einträge des gewählten Tages */}
        <SectionTitle>{formatLongDate(parseIsoDate(selected))}</SectionTitle>
        {selectedPlan ? (
          <PlannedCard
            testID="diary-plan"
            title={selected === today ? 'Für heute geplant' : 'Geplant'}
            subtitle={occasionLabel(selectedPlan.occasion, customOccasions) || undefined}
            garments={resolve(selectedPlan.garmentIds)}
            onPressGarment={openGarment}
            primary={
              selected === today ? { testID: 'diary-plan-wear', label: 'Getragen', onPress: () => wearPlan(selectedPlan) } : undefined
            }
            secondary={{ testID: 'diary-plan-remove', label: 'Plan entfernen', onPress: () => removePlan(selectedPlan.id) }}
            style={styles.planCard}
          />
        ) : selectedEntries.length === 0 ? (
          <Txt muted style={styles.pad}>
            {selected === today
              ? 'Heute noch nichts eingetragen. Tippe unter „Heute“ bei einem Vorschlag auf „Heute getragen“.'
              : selected > today
                ? combos.length
                  ? 'Dieser Tag liegt noch vor dir.'
                  : 'Dieser Tag liegt noch vor dir. Sobald du Outfits speicherst oder trägst, kannst du hier eines einplanen.'
                : 'An diesem Tag ist nichts eingetragen.'}
          </Txt>
        ) : (
          selectedEntries.map((w) => {
            const items = resolve(w.garmentIds);
            return (
              <View key={w.id} style={styles.entry} testID={`wear-entry-${w.id}`}>
                <View style={styles.entryCollage}>
                  <OutfitCollage garments={items} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.entryHead}>
                    <Txt variant="label" style={{ flex: 1 }} numberOfLines={1}>
                      {occasionLabel(w.occasion, customOccasions) || 'Outfit'}
                    </Txt>
                    <IconButton
                      testID={`wear-delete-${w.id}`}
                      icon="trash-outline"
                      size={18}
                      label="Eintrag löschen"
                      onPress={() => removeWear(w.id)}
                    />
                  </View>
                  {items.length === 0 ? <Txt variant="caption">Teile wurden gelöscht</Txt> : null}
                  {items.map((g) => (
                    <Pressable
                      key={g.id}
                      accessibilityRole="button"
                      accessibilityLabel={`${g.name} öffnen`}
                      onPress={() => openGarment(g)}
                      style={styles.entryPiece}>
                      <Txt variant="small" numberOfLines={1}>
                        {g.name}
                      </Txt>
                    </Pressable>
                  ))}
                </View>
              </View>
            );
          })
        )}

        {canBackfill ? (
          <>
            <Txt variant="caption" style={[styles.pad, styles.backfillHint]}>
              {selected === today ? 'Oder direkt hier eintragen:' : 'Vergessen? Tippe auf das Outfit, das du getragen hast:'}
            </Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
              {combos.slice(0, 10).map((c, i) => (
                <Pressable
                  key={c.key}
                  testID={`backfill-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Als getragen eintragen: ${c.items.map((g) => g.name).join(', ')}`}
                  onPress={() => logWear({ garmentIds: c.items.map((g) => g.id), occasion: c.occasion, outfitId: c.outfitId, date: selected })}
                  style={({ pressed }) => [styles.tile, pressed && { opacity: 0.8 }]}>
                  <OutfitCollage garments={c.items} aspect={3 / 4} style={styles.savedCollage} />
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {canPlan ? (
          <>
            <Txt variant="caption" style={[styles.pad, styles.backfillHint]}>
              Outfit für diesen Tag planen:
            </Txt>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
              {combos.slice(0, 10).map((c, i) => (
                <Pressable
                  key={c.key}
                  testID={`plan-pick-${i}`}
                  accessibilityRole="button"
                  accessibilityLabel={`Für diesen Tag planen: ${c.items.map((g) => g.name).join(', ')}`}
                  onPress={() => planOutfit({ date: selected, garmentIds: c.items.map((g) => g.id), occasion: c.occasion })}
                  style={({ pressed }) => [styles.tile, pressed && { opacity: 0.8 }]}>
                  <OutfitCollage garments={c.items} aspect={3 / 4} style={styles.savedCollage} />
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        <Divider style={styles.divider} />

        {/* Serie und Auswertung */}
        <SectionTitle>Deine Serie</SectionTitle>
        <View style={styles.pad}>
          <HabitCard streak={streak} testID="diary-habit" />
        </View>

        {wearLog.length === 0 ? (
          <DiaryIntro onStart={() => router.navigate('/(tabs)/today' as never)} />
        ) : (
          <>
            <SectionTitle>Dein Schrank in Zahlen</SectionTitle>
            {insights.total > 0 ? (
              <View style={[styles.pad, styles.usage]} testID="usage-card">
                <View style={styles.usageHead}>
                  <Txt variant="headline">{Math.round(insights.usage * 100)} %</Txt>
                  <Txt variant="small" muted style={{ flex: 1 }}>
                    deines Schranks hast du in den letzten {USAGE_DAYS} Tagen getragen ({insights.usedRecently} von {insights.total} Teilen).
                  </Txt>
                </View>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { width: `${Math.round(insights.usage * 100)}%` }]} />
                </View>
                {insights.total < insights.sizeGoal ? (
                  <Txt variant="caption">
                    {insights.total} von {insights.sizeGoal} Teilen erfasst. Je vollständiger dein Schrank, desto treffender und abwechslungsreicher die Vorschläge.
                  </Txt>
                ) : null}
              </View>
            ) : null}
            <View style={styles.statRow}>
              <Stat value={streak.daysLogged} label="Tage eingetragen" />
              <Stat value={insights.neverWorn} label="Noch nie getragen" />
              {insights.costPerWear != null ? (
                <Stat value={formatPrice(insights.costPerWear)} label="Ø Kosten pro Tragen" />
              ) : insights.topColor ? (
                <Stat value={insights.topColor.label} label="Meistgetragene Farbe" />
              ) : (
                <Stat value={insights.wears} label="Einsätze gesamt" />
              )}
            </View>

            {/* Statistik */}
            <SectionTitle>{MONTHS_DE[month.m]}</SectionTitle>
            <View style={styles.statRow}>
              <Stat value={monthEntries.length} label={`Outfits im ${MONTHS_DE[month.m]}`} />
              <Stat value={new Set(monthEntries.flatMap((w) => w.garmentIds)).size} label="Verschiedene Teile" />
              <Stat value={longUnworn.length} label="Lange nicht getragen" />
            </View>

            <SectionTitle>Am häufigsten getragen</SectionTitle>
            {topWorn.length === 0 ? (
              <Txt muted style={styles.pad}>
                Noch keine Trage-Daten. Sobald du Outfits als getragen markierst, siehst du hier deine Lieblinge.
              </Txt>
            ) : (
              <TileRow garments={topWorn} caption={(g) => `${g.wearCount}× getragen`} onPress={openGarment} prefix="top" />
            )}

            {costPerWear.length ? (
              <>
                <SectionTitle>Kosten pro Tragen</SectionTitle>
                {costPerWear.map((g) => (
                  <Pressable
                    key={g.id}
                    testID={`cpw-${g.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${g.name}: ${formatPrice(g.price! / g.wearCount)} pro Tragen`}
                    onPress={() => openGarment(g)}
                    style={styles.cpwRow}>
                    <Txt variant="small" style={{ flex: 1 }} numberOfLines={1}>
                      {g.name}
                    </Txt>
                    <Txt variant="caption">
                      {formatPrice(g.price)} / {g.wearCount}×
                    </Txt>
                    <Txt variant="small" style={styles.cpwValue}>
                      {formatPrice(g.price! / g.wearCount)}
                    </Txt>
                  </Pressable>
                ))}
          </>
        ) : null}

        <SectionTitle>Lange nicht getragen</SectionTitle>
        {longUnworn.length === 0 ? (
          <Txt muted style={styles.pad}>
            Alles im Einsatz – kein Teil liegt länger als {staleDays} Tage im Schrank.
          </Txt>
        ) : (
          <TileRow
            garments={longUnworn.slice(0, 12).map((s) => s.garment)}
            caption={(g) => (g.lastWornAt ? `Vor ${daysBetweenIso(g.lastWornAt, today)} Tagen` : 'Noch nie getragen')}
            onPress={openGarment}
            prefix="unworn"
          />
        )}
          </>
        )}

        <Divider style={styles.divider} />

        {/* Gespeicherte Outfits */}
        <SectionTitle>Gespeicherte Outfits</SectionTitle>
        {outfits.length === 0 ? (
          <Txt muted style={styles.pad}>
            Noch keine Outfits gespeichert. Merke dir Vorschläge mit dem Lesezeichen oder stelle eigene im Studio zusammen.
          </Txt>
        ) : (
          <View style={styles.grid}>
            {outfits.map((o) => {
              const items = resolve(o.garmentIds);
              return (
                <View key={o.id} style={styles.gridItem}>
                  <Pressable
                    testID={`saved-outfit-${o.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${o.name ?? 'Outfit'} im Studio öffnen`}
                    onPress={() => openOutfit(o)}
                    style={({ pressed }) => pressed && { opacity: 0.8 }}>
                    <OutfitCollage garments={items} aspect={3 / 4} style={styles.savedCollage} />
                  </Pressable>
                  <View style={styles.savedMeta}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="small" numberOfLines={1}>
                        {o.name ?? 'Outfit'}
                      </Txt>
                      <Txt variant="caption" numberOfLines={1}>
                        {occasionLabel(o.occasion, customOccasions) || `${items.length} Teile`}
                      </Txt>
                    </View>
                    <IconButton
                      testID={`saved-outfit-delete-${o.id}`}
                      icon="trash-outline"
                      size={18}
                      label="Outfit löschen"
                      onPress={() => removeOutfit(o.id)}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {garments.length === 0 ? (
          <EmptyState icon="calendar-outline" title="Dein Tagebuch ist leer" text="Füge zuerst Teile zu deinem Kleiderschrank hinzu." />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const INTRO_POINTS: { icon: IconName; text: string }[] = [
  { icon: 'heart-outline', text: 'Deine Lieblingsteile und was ein Teil pro Tragen kostet' },
  { icon: 'pie-chart-outline', text: 'Wie viel von deinem Schrank wirklich im Einsatz ist' },
  { icon: 'time-outline', text: 'Teile, die schon lange auf ihren Auftritt warten' },
];

/** Statt einer Wand aus Nullen: was hier erscheint, sobald das erste Outfit eingetragen ist. */
function DiaryIntro({ onStart }: { onStart: () => void }) {
  return (
    <View style={styles.intro} testID="diary-intro">
      <Txt variant="headline">Dein Schrank in Zahlen</Txt>
      <Txt variant="small" muted>
        Trag ein, was du anhast – schon ab dem ersten Outfit füllt sich diese Seite:
      </Txt>
      <View style={styles.introPoints}>
        {INTRO_POINTS.map((p) => (
          <View key={p.icon} style={styles.introPoint}>
            <View style={styles.introIcon}>
              <Ionicons name={p.icon} size={16} color={colors.highlight} />
            </View>
            <Txt variant="small" style={{ flex: 1 }}>
              {p.text}
            </Txt>
          </View>
        ))}
      </View>
      <Button testID="diary-start" label="Zum heutigen Vorschlag" icon="arrow-forward" onPress={onStart} style={styles.introButton} />
    </View>
  );
}

function mainGarment(items: Garment[]): Garment | undefined {
  return [...items].sort((a, b) => MAIN_ORDER.indexOf(a.category) - MAIN_ORDER.indexOf(b.category))[0];
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <View style={styles.stat}>
      <Txt variant="headline" numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Txt>
      <Txt variant="caption" numberOfLines={2}>
        {label}
      </Txt>
    </View>
  );
}

function TileRow({
  garments,
  caption,
  onPress,
  prefix,
}: {
  garments: Garment[];
  caption: (g: Garment) => string;
  onPress: (g: Garment) => void;
  prefix: string;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tileRow}>
      {garments.map((g) => (
        <Pressable
          key={g.id}
          testID={`${prefix}-${g.id}`}
          accessibilityRole="button"
          accessibilityLabel={g.name}
          onPress={() => onPress(g)}
          style={({ pressed }) => [styles.tile, pressed && { opacity: 0.8 }]}>
          <GarmentImage garment={g} style={styles.tileImage} />
          <Txt variant="small" numberOfLines={1} style={{ marginTop: spacing.sm }}>
            {g.name}
          </Txt>
          <Txt variant="caption" numberOfLines={1}>
            {caption(g)}
          </Txt>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scroll: { paddingBottom: spacing.xxl * 2 },
  pad: { paddingHorizontal: spacing.lg },
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.xs,
  },
  calendar: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.md },
  weekday: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: spacing.xs },
  cell: { width: `${100 / 7}%`, aspectRatio: 0.95, padding: 2 },
  cellInner: {
    flex: 1,
    alignItems: 'center',
    paddingTop: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  cellToday: { borderColor: colors.text },
  cellSelected: { backgroundColor: colors.accent, borderColor: colors.accent },
  todayText: { fontWeight: '700' },
  thumbWrap: { flex: 1, width: '78%', marginTop: 2, marginBottom: 3, backgroundColor: colors.tile, borderRadius: radius.xs },
  thumb: { flex: 1, width: '100%', padding: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.highlight, marginTop: spacing.xs },
  /** Geplant (noch nicht getragen): Ring statt gefülltem Punkt. */
  planMarker: { width: 8, height: 8, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.highlight, marginTop: spacing.xs },
  planCard: { marginHorizontal: spacing.lg, marginBottom: spacing.md },
  intro: {
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  introPoints: { gap: spacing.sm },
  introPoint: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  introIcon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.highlightBg },
  introButton: { marginTop: spacing.xs },
  divider: { marginTop: spacing.lg, marginHorizontal: spacing.lg },
  entry: {
    flexDirection: 'row',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  entryCollage: { width: 112, borderRadius: radius.sm, overflow: 'hidden' },
  entryHead: { flexDirection: 'row', alignItems: 'center' },
  entryPiece: { minHeight: 26, justifyContent: 'center' },
  statRow: { flexDirection: 'row', paddingHorizontal: spacing.lg, gap: spacing.sm },
  stat: { flex: 1, gap: 2, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.md },
  backfillHint: { paddingTop: spacing.sm, paddingBottom: spacing.sm },
  usage: { gap: spacing.sm, paddingBottom: spacing.md },
  usageHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bar: { height: 6, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barFill: { height: 6, borderRadius: radius.pill, backgroundColor: colors.highlight },
  tileRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl, gap: spacing.md },
  tile: { width: 112 },
  tileImage: { borderRadius: radius.xs },
  cpwRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    marginHorizontal: spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cpwValue: { fontWeight: '600', minWidth: 64, textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.lg, gap: spacing.md },
  gridItem: { width: '47%', flexGrow: 1, maxWidth: '50%', marginBottom: spacing.md },
  savedCollage: { borderRadius: radius.sm },
  savedMeta: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.xs },
});
