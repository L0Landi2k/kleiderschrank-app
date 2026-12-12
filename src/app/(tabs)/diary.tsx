import { Ionicons } from '@expo/vector-icons';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';
import { router } from 'expo-router';

import { GarmentImage } from '@/components/GarmentImage';
import { HabitCard } from '@/components/outfit/HabitCard';
import { GapsSection } from '@/components/wardrobe/GapsSection';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { AskFriendsLink, PollsRow } from '@/components/poll/PollEntry';
import { PlannedCard } from '@/components/outfit/PlannedCard';
import { RecapTeaser, useRecapOffer } from '@/components/recap/RecapTeaser';
import { openTripPlanner, TripEntry } from '@/components/trip/TripEntry';
import { MONTHS_DE, WEEKDAYS_SHORT_MON, daysBetweenIso, formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { Button, Divider, EmptyState, Header, IconButton, Screen, SectionTitle, TextLink, Txt, type IconName } from '@/components/ui';
import { formatPrice, isoDate } from '@/domain/catalog';
import { USAGE_DAYS, recentCombos, wardrobeInsights, wearStreak } from '@/domain/habit';
import { occasionLabel } from '@/domain/occasions';
import { recapTier } from '@/domain/monthRecap';
import { isPlanValid } from '@/domain/planning';
import { staleGarments } from '@/domain/rotation';
import type { Garment, Outfit, PlannedOutfit, WearEntry } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useReminders } from '@/store/reminders';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing } from '@/theme';

const MAIN_ORDER = ['dresses', 'tops', 'outerwear', 'bottoms', 'shoes', 'bags', 'jewelry', 'accessories'];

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
  const recapMonth = useRecapOffer();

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
        <Header title={t('Tagebuch')} />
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
        <Header title={t('Tagebuch')} subtitle={t('Was du getragen hast')} />
        <EmptyState
          icon="calendar-outline"
          title={t('Dein Tagebuch ist leer')}
          text={t('Füge zuerst Teile zu deinem Kleiderschrank hinzu. Danach trägst du hier ein, was du anhast.')}
          action={<Button testID="diary-go-wardrobe" label={t('Zum Kleiderschrank')} icon="arrow-forward" onPress={() => router.navigate('/' as never)} />}
        />
      </Screen>
    );
  }

  const usagePct = Math.round(insights.usage * 100);

  return (
    <Screen>
      <Header
        title={t('Tagebuch')}
        subtitle={t('Was du getragen hast')}
        right={
          <View style={styles.headerActions}>
            <IconButton testID="diary-week" icon="calendar-outline" label={t('Woche planen')} onPress={() => router.push('/week' as never)} />
            <IconButton testID="diary-trips" icon="briefcase-outline" label={t('Koffer packen')} onPress={openTripPlanner} />
          </View>
        }
      />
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
              label={monthPrefix === today.slice(0, 7) ? t('Zwischenstand ansehen') : t('Monatsrückblick ansehen')}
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
              ? t('Heute noch nichts eingetragen. Tippe unter „Heute“ bei einem Vorschlag auf „Heute getragen“.')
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

        {/* Koffer packen: fester Einstieg unter dem Tag */}
        <TripEntry />

        <Divider style={styles.divider} />

        {/* Serie und Auswertung */}
        <SectionTitle>{t('Deine Serie')}</SectionTitle>
        <View style={styles.pad}>
          <HabitCard streak={streak} testID="diary-habit" />
        </View>

        {wearLog.length === 0 ? (
          <DiaryIntro onStart={() => router.navigate('/(tabs)/today' as never)} />
        ) : (
          <>
            <SectionTitle>{t('Dein Schrank in Zahlen')}</SectionTitle>
            {/* Ein Block: Nutzung oben, darunter Gesamt- und Monatszahlen im selben Raster. */}
            <View style={styles.numbers}>
              {insights.total > 0 ? (
                <View style={styles.usage} testID="usage-card">
                  <View style={styles.usageHead}>
                    <Txt variant="display">{usagePct} %</Txt>
                    <Txt variant="small" muted style={{ flex: 1 }}>
                      {t('deines Schranks in den letzten {days} Tagen getragen – {used} von {total} Teilen', {
                        days: USAGE_DAYS,
                        used: insights.usedRecently,
                        total: insights.total,
                      })}
                    </Txt>
                  </View>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${usagePct}%` }]} />
                  </View>
                  {insights.total < insights.sizeGoal ? (
                    <Txt variant="caption">
                      {t('{total} von {goal} Teilen erfasst. Je vollständiger dein Schrank, desto treffender die Vorschläge.', {
                        total: insights.total,
                        goal: insights.sizeGoal,
                      })}
                    </Txt>
                  ) : null}
                </View>
              ) : null}
              <View style={styles.statGroup}>
                <Txt variant="label" muted>
                  {t('Insgesamt')}
                </Txt>
                <View style={styles.statRow}>
                  <Stat value={streak.daysLogged} label={t('Tage erfasst')} />
                  <Stat value={insights.neverWorn} label={t('Nie getragen')} />
                  {insights.costPerWear != null ? (
                    <Stat value={formatPrice(insights.costPerWear)} label={t('Ø pro Tragen')} />
                  ) : insights.topColor ? (
                    <Stat value={insights.topColor.label} label={t('Lieblingsfarbe')} />
                  ) : (
                    <Stat value={insights.wears} label={t('Einsätze')} />
                  )}
                </View>
              </View>
              <View style={styles.statGroup}>
                <Txt variant="label" muted>
                  {t('Im {month}', { month: MONTHS_DE[month.m] })}
                </Txt>
                <View style={styles.statRow}>
                  <Stat value={monthEntries.length} label={tp(monthEntries.length, 'Outfit', 'Outfits')} />
                  <Stat value={new Set(monthEntries.flatMap((w) => w.garmentIds)).size} label={t('Teile im Einsatz')} />
                  <Stat value={longUnworn.length} label={t('Ladenhüter')} />
                </View>
              </View>
            </View>

            <SectionTitle>{t('Am häufigsten getragen')}</SectionTitle>
            {topWorn.length === 0 ? (
              <Hint>{t('Noch keine Trage-Daten. Sobald du Outfits als getragen markierst, siehst du hier deine Lieblinge.')}</Hint>
            ) : (
              <TileRow garments={topWorn} caption={(g) => t('{count}× getragen', { count: g.wearCount })} onPress={openGarment} prefix="top" />
            )}

            {costPerWear.length ? (
              <>
                <SectionTitle>{t('Kosten pro Tragen')}</SectionTitle>
                <View style={styles.cpwList}>
                  {costPerWear.map((g) => (
                    <Pressable
                      key={g.id}
                      testID={`cpw-${g.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('{name}: {price} pro Tragen', { name: g.name, price: formatPrice(g.price! / g.wearCount) })}
                      onPress={() => openGarment(g)}
                      style={({ pressed }) => [styles.cpwRow, pressed && { opacity: 0.6 }]}>
                      <View style={styles.cpwThumb}>
                        <GarmentImage garment={g} aspect={1} padding="10%" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Txt variant="small" numberOfLines={1}>
                          {g.name}
                        </Txt>
                        <Txt variant="caption">
                          {t('{price} · {count}× getragen', { price: formatPrice(g.price), count: g.wearCount })}
                        </Txt>
                      </View>
                      <Txt variant="small" style={styles.cpwValue}>
                        {formatPrice(g.price! / g.wearCount)}
                      </Txt>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : null}

            <SectionTitle>{t('Lange nicht getragen')}</SectionTitle>
            {longUnworn.length === 0 ? (
              <Hint>{t('Alles im Einsatz – kein Teil liegt länger als {days} Tage im Schrank.', { days: staleDays })}</Hint>
            ) : (
              <TileRow
                garments={longUnworn.slice(0, 12).map((s) => s.garment)}
                caption={(g) => (g.lastWornAt ? t('Vor {days} Tagen', { days: daysBetweenIso(g.lastWornAt, today) }) : t('Noch nie getragen'))}
                onPress={openGarment}
                prefix="unworn"
              />
            )}
          </>
        )}

        {/* Was dir fehlt: ruhig unter den Zahlen, erscheint erst ab genug Teilen */}
        <GapsSection garments={garments} />

        <Divider style={styles.divider} />

        {/* Gespeicherte Outfits */}
        <SectionTitle right={<AskFriendsLink outfitCount={outfits.length} />}>{t('Gespeicherte Outfits')}</SectionTitle>
        <PollsRow />
        {outfits.length === 0 ? (
          <Hint>{t('Noch keine Outfits gespeichert. Merke dir Vorschläge mit dem Lesezeichen oder stelle eigene im Studio zusammen.')}</Hint>
        ) : (
          <View style={styles.grid}>
            {outfits.map((o) => {
              const items = resolve(o.garmentIds);
              return (
                <View key={o.id} style={styles.gridItem}>
                  <Pressable
                    testID={`saved-outfit-${o.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('{name} im Studio öffnen', { name: o.name ?? t('Outfit') })}
                    onPress={() => openOutfit(o)}
                    style={({ pressed }) => pressed && { opacity: 0.8 }}>
                    <OutfitCollage garments={items} aspect={3 / 4} style={styles.savedCollage} />
                  </Pressable>
                  <View style={styles.savedMeta}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="small" numberOfLines={1} style={styles.savedName}>
                        {o.name ?? t('Outfit')}
                      </Txt>
                      <Txt variant="caption" numberOfLines={1}>
                        {occasionLabel(o.occasion, customOccasions) || t('{count} Teile', { count: items.length })}
                      </Txt>
                    </View>
                    <IconButton
                      testID={`saved-outfit-delete-${o.id}`}
                      icon="trash-outline"
                      size={18}
                      color={colors.textMuted}
                      label={t('Outfit löschen')}
                      onPress={() => removeOutfit(o.id)}
                    />
                  </View>
                </View>
              );
            })}
          </View>
        )}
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

const INTRO_POINTS: { icon: IconName; text: string }[] = [
  { icon: 'heart-outline', text: t('Deine Lieblingsteile und was ein Teil pro Tragen kostet') },
  { icon: 'pie-chart-outline', text: t('Wie viel von deinem Schrank wirklich im Einsatz ist') },
  { icon: 'time-outline', text: t('Teile, die schon lange auf ihren Auftritt warten') },
];

/** Statt einer Wand aus Nullen: was hier erscheint, sobald das erste Outfit eingetragen ist. */
function DiaryIntro({ onStart }: { onStart: () => void }) {
  return (
    <View style={styles.intro} testID="diary-intro">
      <Txt variant="headline">{t('Dein Schrank in Zahlen')}</Txt>
      <Txt variant="small" muted>
        {t('Trag ein, was du anhast – schon ab dem ersten Outfit füllt sich diese Seite:')}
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
      <Button testID="diary-start" label={t('Zum heutigen Vorschlag')} icon="arrow-forward" onPress={onStart} style={styles.introButton} />
    </View>
  );
}

function mainGarment(items: Garment[]): Garment | undefined {
  return [...items].sort((a, b) => MAIN_ORDER.indexOf(a.category) - MAIN_ORDER.indexOf(b.category))[0];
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
          <Txt variant="small" numberOfLines={1} style={styles.tileName}>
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
  headerActions: { flexDirection: 'row', gap: spacing.xs },
  pad: { paddingHorizontal: spacing.lg },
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
  dot: { position: 'absolute', bottom: 5, width: 5, height: 5, borderRadius: 3, backgroundColor: colors.highlight },
  /** Geplant (noch nicht getragen): Ring statt gefülltem Punkt. */
  planMarker: { position: 'absolute', bottom: 4, width: 7, height: 7, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.highlight },

  // Tag
  dayCard: { marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  cardAction: { marginTop: -spacing.md, marginRight: -spacing.md },

  // Einladung ohne Einträge
  intro: {
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  introPoints: { gap: spacing.sm },
  introPoint: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  introIcon: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  introButton: { marginTop: spacing.xs },
  divider: { marginTop: spacing.xl, marginHorizontal: spacing.lg },

  // Schrank in Zahlen
  numbers: { marginHorizontal: spacing.lg, padding: spacing.lg, gap: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  usage: { gap: spacing.sm },
  usageHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bar: { height: 4, borderRadius: radius.pill, backgroundColor: colors.bg, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: radius.pill, backgroundColor: colors.highlight },
  statGroup: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  statRow: { flexDirection: 'row', gap: spacing.md },
  stat: { flex: 1, minWidth: 0 },

  // Listen
  tileRow: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xs, gap: spacing.md },
  tile: { width: 112 },
  tileImage: { borderRadius: radius.sm },
  tileName: { marginTop: spacing.sm },
  pickTile: { width: 104 },
  cpwList: { marginHorizontal: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  cpwRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  cpwThumb: { width: 44, height: 44, borderRadius: radius.sm, overflow: 'hidden' },
  cpwValue: { fontWeight: '600', minWidth: 64, textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.lg, gap: spacing.md },
  gridItem: { width: '47%', flexGrow: 1, maxWidth: '50%', marginBottom: spacing.sm },
  savedCollage: { borderRadius: radius.sm },
  savedMeta: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.xs },
  savedName: { fontWeight: '600' },
});
