import { openAskFriends } from '@/components/friends/looks';
import { FriendsTeaser, useFriendsHint } from '@/components/friends/Today';
import { PartnerTeaser } from '@/components/household/PartnerTeaser';
import { useFriendsEnabled } from '@/services/friends';
import { useHousehold } from '@/services/household';
import { useHouseholdStore } from '@/store/household';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';

import { MoreWithPlus } from '@/components/account/MoreWithPlus';
import { useYearlyOfferDue, YearlyOfferCard } from '@/components/account/OfferCards';
import { useTaster } from '@/components/account/useTaster';
import { TASTER_SUGGESTIONS } from '@/domain/tasters';
import { SignedOutNotice } from '@/components/backup/SignedOutNotice';
import { CalendarLine, CalendarOffer, useCalendarOfferDue, useCalendarToday } from '@/components/outfit/CalendarHint';
import { type DayView } from '@/components/outfit/DaySwitch';
import { defaultOccasion, formatLongDate, parseIsoDate } from '@/components/outfit/dates';
import { PlannedCard } from '@/components/outfit/PlannedCard';
import { ReminderOffer, useReminderOfferDue } from '@/components/outfit/ReminderOffer';
import { RecapTeaser, useRecapOffer } from '@/components/recap/RecapTeaser';
import { ConnectionNotice } from '@/components/network/ConnectionNotice';
import { SuggestionCard } from '@/components/outfit/SuggestionCard';
import { StyleQuizTeaser, useStyleQuizDue } from '@/components/style/StyleQuizTeaser';
import { openPollCreator } from '@/components/poll/PollCreateScreen';
import { OutfitShareSheet } from '@/components/share/OutfitShareSheet';
import { TodayHead } from '@/components/outfit/TodayHead';
import { TripTeaser, useTeaserTrip } from '@/components/trip/TripTeaser';
import { Button, Chip, EmptyState, Notice, Screen, TextLink, type IconName } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { wearStreak } from '@/domain/habit';
import { laundryOn, wornOrPlanned } from '@/domain/laundry';
import { missingForOutfits, outfitKey, suggestOutfits } from '@/domain/outfitEngine';
import { occasionLabel, resolveOccasion } from '@/domain/occasions';
import { planFor, validPlanFor } from '@/domain/planning';
import { addDays, staleGarments } from '@/domain/rotation';
import { feltTemperature, weatherAdvice } from '@/domain/weather';
import { OCCASIONS, type DislikeReason, type Garment, type OccasionId, type OutfitSuggestion } from '@/domain/types';
import { t, tp } from '@/i18n';
import { isBackendMode } from '@/services/backend/api';
import { useFeature } from '@/store/account';
import { useBackup } from '@/store/backup';
import { checkTripForecast } from '@/services/trip';
import { fitSoon } from '@/services/studio/fit';
import { useReminders } from '@/store/reminders';
import { useTrips } from '@/store/trips';
import { useActiveGarments, useOccasions, useWardrobe } from '@/store/wardrobe';
import { useDayWeather, useWeather } from '@/store/weather';
import { colors, spacing } from '@/theme';

interface Batch {
  sig: string;
  list: OutfitSuggestion[];
}

export default function TodayScreen() {
  // Schrank und Reisen geladen: erst dann steht das Statusband fest (nichts springt nachträglich hinein).
  const wardrobeHydrated = useWardrobe((s) => s.hydrated);
  const tripsHydrated = useTrips((s) => s.hydrated);
  const hydrated = wardrobeHydrated && tripsHydrated;
  const garments = useActiveGarments();
  const allGarments = useWardrobe((s) => s.garments);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const occasions = useOccasions();
  const lastSuggested = useWardrobe((s) => s.lastSuggested);
  const staleDays = useReminders((s) => s.staleDays);
  const prefs = useWardrobe((s) => s.prefs);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const wearLog = useWardrobe((s) => s.wearLog);
  const outfits = useWardrobe((s) => s.outfits);
  const recordFeedback = useWardrobe((s) => s.recordFeedback);
  const lessOf = useWardrobe((s) => s.lessOf);
  const logWear = useWardrobe((s) => s.logWear);
  const saveOutfit = useWardrobe((s) => s.saveOutfit);
  const removeOutfit = useWardrobe((s) => s.removeOutfit);
  const planned = useWardrobe((s) => s.planned);
  const planOutfit = useWardrobe((s) => s.planOutfit);
  const removePlan = useWardrobe((s) => s.removePlan);
  const recapMonth = useRecapOffer();
  // Monatskundinnen nach Monat 1 und 3: Wechsel aufs Jahresabo (nur, wenn der Store das Angebot hat).
  const yearlyOffer = useYearlyOfferDue();
  const quizDue = useStyleQuizDue();
  // Erinnerungs-Angebot (einmalig, nach dem ersten gespeicherten oder getragenen Outfit) steht an der Stelle der Serie.
  const reminderDue = useReminderOfferDue(wearLog.length > 0 || outfits.length > 0);
  const signedOut = useBackup((s) => s.signedOut) && isBackendMode();
  // Kostenlose Stufe: ein Vorschlag je Anlass, nach Jahreszeit statt nach dem Wetter von heute.
  const liveWeather = useFeature('liveWeather');
  const moreSuggestions = useFeature('moreSuggestions');
  const chatIncluded = useFeature('styleChat');
  const weekIncluded = useFeature('weekPlan');
  // Kostproben der kostenlosen Stufe (je einmal): ein Tag mit allen Vorschlägen, eine Woche planen.
  const moreTaster = useTaster('moreSuggestions');
  const weekTaster = useTaster('weekPlan').state;
  const showAll = moreSuggestions || moreTaster.state === 'active';

  const now = new Date();
  const today = isoDate(now);
  const tomorrow = addDays(today, 1);

  // Abends (ab 17 Uhr) oder aus der Abend-Erinnerung: Umschalter „Heute | Morgen“ zum Planen des nächsten Tages.
  const params = useLocalSearchParams<{ anchor?: string; day?: string; occasion?: string }>();
  const [view, setView] = useState<DayView>(() => (params.day === 'tomorrow' ? 'tomorrow' : 'today'));
  useEffect(() => {
    if (params.day === 'tomorrow') setView('tomorrow');
  }, [params.day]);
  const evening = now.getHours() >= 17;
  const planning = view === 'tomorrow';
  const target = planning ? tomorrow : today;
  const calendarPick = useCalendarToday(planning ? 1 : 0);

  // Wetter: nur mit festgelegtem Ort; Abruf höchstens alle drei Stunden, nie blockierend.
  const city = useWeather((s) => s.city);
  const weatherStatus = useWeather((s) => s.status);
  const homeWeather = useDayWeather(today, view);
  // Unterwegs: Wetter und Vorschläge für den Reiseort (aus der Reise-Vorhersage), sonst für zu Hause.
  const teaserTrip = useTeaserTrip();
  const tripDay = teaserTrip && teaserTrip.start <= target ? teaserTrip.days.find((d) => d.date === target && d.weather) : undefined;
  const travelling = tripDay && teaserTrip ? teaserTrip : undefined;
  // Ohne Live-Wetter rechnet die Engine mit der Jahreszeit des Kalenders (kein Ort, keine Abfrage).
  const todayWeather = liveWeather ? (tripDay?.weather ?? homeWeather) : undefined;
  const weatherCity = travelling ? travelling.city : city;
  // Kalender: höchstens eine schmale Zeile unter den Anlässen. Das einmalige Angebot wartet, solange das
  // Erinnerungs-Angebot steht.
  const calendarOfferDue = useCalendarOfferDue(reminderDue);
  const advice = todayWeather ? weatherAdvice(todayWeather) : undefined;
  const feltTemp = todayWeather ? feltTemperature(todayWeather) : undefined;
  const cityKey = city ? `${city.lat},${city.lon}` : '';
  const runningTripId = teaserTrip && teaserTrip.start <= today ? teaserTrip.id : '';
  useFocusEffect(() => {
    if (cityKey && liveWeather) void useWeather.getState().refreshWeather();
    // Laufende Reise: Vorhersage am Reiseort still auffrischen (höchstens alle drei Stunden).
    const running = runningTripId ? useTrips.getState().trips.find((t) => t.id === runningTripId) : undefined;
    if (running) void checkTripForecast(running);
  });
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Obere Kante jeder Karte, für „nächster Vorschlag“. */
  const cardTop = useRef<number[]>([]);
  // Neuer Outfit-Vorschlag vom Partner: geht Reise, Rückblick und Serie vor (persönlich und selten).
  const household = useHousehold();
  const partnerNews = useHouseholdStore((s) => s.incoming.filter((x) => x.status === 'new').length);

  // Freunde: offene Frage oder neue Antworten. Tagsüber im Kopf statt der Serie, abends als Karte vor allem anderen.
  const friendsHint = useFriendsHint();
  const friendsOn = useFriendsEnabled();

  const [occasion, setOccasion] = useState<OccasionId>(() => defaultOccasion(now));
  const rule = resolveOccasion(occasion, customOccasions);
  // Anlass aus dem Profil oder gerade angelegt: gleich auswählen, die Vorschläge dazu stehen schon da.
  const chipsRef = useRef<ScrollViewInstance>(null);
  const newOccasion = params.occasion;
  useEffect(() => {
    if (!newOccasion || !(OCCASIONS as readonly string[]).concat(customOccasions.map((c) => c.id)).includes(newOccasion)) return;
    setOccasion(newOccasion as OccasionId);
    chipsRef.current?.scrollTo({ x: 0, animated: false });
    router.setParams({ occasion: undefined });
  }, [newOccasion, customOccasions, router]);

  // „Outfit mit diesem Teil“: aus dem Teil-Detail, der Ladenhüter-Liste oder einer Benachrichtigung.
  const anchor = typeof params.anchor === 'string' ? garments.find((g) => g.id === params.anchor) : undefined;
  const clearAnchor = () => router.setParams({ anchor: undefined });
  const [seed, setSeed] = useState(1);
  /** Schlüssel früherer Runden – bei „Neue Vorschläge“ ausgeschlossen. */
  const [shownBefore, setShownBefore] = useState<string[]>([]);
  const [disliked, setDisliked] = useState<string[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [dislikeOpen, setDislikeOpen] = useState<string | null>(null);
  const [whyOpen, setWhyOpen] = useState<string | null>(null);
  const [batch, setBatch] = useState<Batch>({ sig: '', list: [] });
  const [shareFor, setShareFor] = useState<OutfitSuggestion | null>(null);

  // Vorschläge bleiben im gewählten Schranktyp; im Schrank selbst liegt weiterhin alles.
  // Eingelagertes (Saisonwechsel) bleibt draußen, außer es wurde ausdrücklich als Anker gewählt.
  const pool = forWardrobe(garments, wardrobeType).filter((g) => !g.storedAt || g.id === anchor?.id);
  const missing = missingForOutfits(pool);
  // Gestern Getragenes ist in der Wäsche; was sie heute anzieht, fehlt erst in der Ansicht „Morgen“.
  const laundryDays = useWardrobe((s) => s.profile.laundryDays);
  const laundry = laundryOn(pool, wornOrPlanned(wearLog, planned, today), target, laundryDays);
  const laundryTomorrow = laundryOn(pool, wearLog, tomorrow, laundryDays);
  const markLaundry = useWardrobe((s) => s.markLaundry);
  // Neu berechnen nur bei Anlass-/Seed-Wechsel oder geändertem Bestand – nicht nach
  // jeder Bewertung, damit Karten nicht unter dem Finger umsortiert werden.
  const stale = staleGarments(pool, { today, staleDays, lastSuggested });
  const ruleSig = rule.custom ? JSON.stringify(rule) : rule.id;
  const weatherSig = advice ? `${advice.season}/${advice.outer}/${advice.rain ? 1 : 0}` : '';
  const sig = `${view}|${ruleSig}|${seed}|${wardrobeType ?? ''}|${anchor?.id ?? ''}|${weatherSig}|${target}|${[...laundry.keys()].join(',')}|${pool.map((g) => g.id).join(',')}`;
  if (hydrated && !missing && batch.sig !== sig) {
    const base = {
      occasion: rule,
      seed,
      today: target,
      anchorGarmentId: anchor?.id,
      // Damen und Individuell: Tasche gehört zum Outfit. Herren: nur, wenn sie zum Anlass getaggt ist.
      bagMode: wardrobeType === 'men' ? ('optional' as const) : ('preferred' as const),
      lastSuggested,
      unavailableIds: new Set(laundry.keys()),
      rescueIds: anchor ? [] : stale.slice(0, 12).map((s) => s.garment.id),
      weather: advice && { season: advice.season, outer: advice.outer, rain: advice.rain, temp: feltTemp },
    };
    let list = suggestOutfits(pool, prefs, { ...base, excludeKeys: [...shownBefore, ...disliked] });
    if (list.length < 3 && shownBefore.length) {
      // Alles schon gezeigt: wieder von vorn, nur Abgelehntes bleibt ausgeschlossen.
      list = suggestOutfits(pool, prefs, { ...base, excludeKeys: disliked });
    }
    setBatch({ sig, list });
  }

  // Merken, was heute gezeigt wurde – Grundlage für „lange nicht vorgeschlagen“.
  const markSuggested = useWardrobe((s) => s.markSuggested);
  useEffect(() => {
    const ids = [...new Set(batch.list.flatMap((s) => s.garmentIds))];
    if (ids.length) markSuggested(ids, today);
    // Ebenen dieser Vorschläge jetzt anpassen (selten getragene Teile werden sonst erst bei Bedarf angepasst).
    fitSoon(ids);
  }, [batch, markSuggested, today]);

  const byId = new Map(allGarments.map((g) => [g.id, g]));
  const allVisible = batch.list.filter((s) => !disliked.includes(s.key) && s.garmentIds.every((id) => byId.has(id)));
  // Kostenlos: der beste Vorschlag. Lehnt sie ihn ab, rückt der nächste nach (kein totes Ende).
  const visible = moreSuggestions ? allVisible : showAll ? allVisible.slice(0, TASTER_SUGGESTIONS) : allVisible.slice(0, 1);
  /** Dieses Outfit ist gewählt, die anderen Vorschläge stehen als weitere Auswahl bereit. */
  const askFriends = (first: OutfitSuggestion) => openAskFriends([first, ...visible.filter((s) => s.key !== first.key)].map((s) => ({ ids: s.garmentIds, title: s.title })));
  const wornToday = new Set(wearLog.filter((w) => w.date === today).map((w) => outfitKey(w.garmentIds)));
  const savedByKey = new Map(outfits.map((o) => [outfitKey(o.garmentIds), o.id]));
  // Geplant: heute (nur gültige Pläne) und morgen (für den Kalender-Knopf auf den Karten).
  const todayPlan = validPlanFor(planned, today, allGarments);
  const todayPlanItems = todayPlan ? todayPlan.garmentIds.map((id) => byId.get(id)!) : [];
  const tomorrowPlan = planFor(planned, tomorrow);
  const tomorrowKey = tomorrowPlan ? outfitKey(tomorrowPlan.garmentIds) : '';

  const switchView = (v: DayView) => {
    if (v === view) return;
    setView(v);
    if (params.day) router.setParams({ day: undefined });
    // Anlass passend zum Wochentag des gezeigten Tages; schon Gezeigtes gilt für den neuen Tag nicht.
    setOccasion(defaultOccasion(parseIsoDate(v === 'tomorrow' ? tomorrow : today)));
    setShownBefore([]);
    setDislikeOpen(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const chooseOccasion = (o: OccasionId) => {
    setOccasion(o);
    setShownBefore([]);
    setDislikeOpen(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  };

  const reshuffle = () => {
    setShownBefore((prev) => [...prev, ...batch.list.map((s) => s.key)]);
    setSeed((s) => s + 1);
    setDislikeOpen(null);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const openGarment = (g: Garment) => router.push(`/garment/${g.id}` as never);

  const like = (s: OutfitSuggestion) => {
    if (liked.includes(s.key)) return;
    recordFeedback({ garmentIds: s.garmentIds, verdict: 'like', occasion });
    setLiked((l) => [...l, s.key]);
  };

  const dislike = (s: OutfitSuggestion, reason: DislikeReason) => {
    recordFeedback({ garmentIds: s.garmentIds, verdict: 'dislike', reason, occasion });
    setDisliked((d) => [...d, s.key]);
    setDislikeOpen(null);
  };

  const wear = (s: OutfitSuggestion) => {
    if (wornToday.has(s.key)) return;
    logWear({ garmentIds: s.garmentIds, occasion, temp: planning ? undefined : feltTemp });
  };

  const wearPlan = () => {
    if (!todayPlan) return;
    if (!wornToday.has(outfitKey(todayPlan.garmentIds))) {
      logWear({ garmentIds: todayPlan.garmentIds, occasion: todayPlan.occasion, temp: planning ? undefined : feltTemp });
    }
    removePlan(todayPlan.id);
  };

  const togglePlan = (s: OutfitSuggestion) => {
    if (tomorrowPlan && tomorrowKey === s.key) removePlan(tomorrowPlan.id);
    else planOutfit({ date: tomorrow, garmentIds: s.garmentIds, occasion });
  };

  const toggleSave = (s: OutfitSuggestion) => {
    const existing = savedByKey.get(s.key);
    if (existing) removeOutfit(existing);
    else saveOutfit({ garmentIds: s.garmentIds, occasion, source: 'suggestion', name: s.title });
  };

  const openStudio = (s: OutfitSuggestion) =>
    router.push({ pathname: '/(tabs)/studio', params: { garments: s.garmentIds.join(',') } } as never);

  const occasionChips = (
    <ScrollView
      ref={chipsRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      style={styles.chipsScroll}>
      {occasions.map((o) => (
        <Chip
          key={o.id}
          testID={`occasion-chip-${o.id}`}
          label={o.label}
          icon={o.icon as IconName}
          selected={o.id === occasion}
          onPress={() => chooseOccasion(o.id)}
        />
      ))}
      <Chip
        testID="occasion-add"
        label={t('Eigener Anlass')}
        icon="add"
        onPress={() => router.push('/occasion/new?from=today' as never)}
      />
    </ScrollView>
  );

  const ready = hydrated && !missing;
  const head = (
    <TodayHead
      title={planning ? t('Morgen') : t('Heute')}
      date={formatLongDate(parseIsoDate(target))}
      weather={
        liveWeather
          ? { city: weatherCity, day: todayWeather, status: travelling ? 'idle' : weatherStatus, onOpen: () => router.push((travelling ? `/trip/${travelling.id}` : '/weather') as never) }
          : undefined
      }
      streak={ready ? wearStreak(wearLog, today) : undefined}
      friends={ready && !signedOut ? friendsHint : undefined}
      daySwitch={ready && (evening || planning) ? { value: view, onChange: switchView } : undefined}
      chat={ready && chatIncluded}
    />
  );

  let content;
  if (!hydrated) {
    content = (
      <>
        {head}
        <View style={styles.center}>
          <ActivityIndicator color={colors.text} />
        </View>
      </>
    );
  } else if (missing) {
    content = (
      <>
      {head}
      <EmptyState
        icon="shirt-outline"
        title={t('Noch keine Outfits möglich')}
        text={missing}
        action={
          <Button
            testID="go-wardrobe"
            label={t('Zum Kleiderschrank')}
            icon="arrow-forward"
            onPress={() => router.navigate('/' as never)}
          />
        }
      />
      </>
    );
  } else {
    content = (
      <ScrollView ref={scrollRef} contentContainerStyle={styles.list} testID="suggestion-list">
        {head}
        {occasionChips}
        {calendarOfferDue ? (
          <CalendarOffer style={styles.calendar} />
        ) : (
          <CalendarLine pick={calendarPick} current={occasion} onApply={chooseOccasion} style={styles.calendar} />
        )}
        {rule.custom ? (
          <View style={styles.editLink}>
            <TextLink testID="occasion-edit" label={t('Anlass bearbeiten')} color={colors.textMuted} onPress={() => router.push(`/occasion/${rule.id}` as never)} />
          </View>
        ) : null}
        {/* Höchstens eine Karte vor dem ersten Vorschlag: Reise vor Rückblick vor einmaligen Angeboten und dem Stil-Quiz;
            ein abgemeldetes Handy (Konto umgezogen) geht allem vor. Wetter, Serie und Stylistin stehen im Kopf. */}
        <View style={styles.status}>
          <ConnectionNotice testID="today-connection" />
          {planning ? null : signedOut ? (
            <SignedOutNotice flat />
          ) : friendsHint && evening ? (
            <FriendsTeaser hint={friendsHint} />
          ) : partnerNews && household?.partner ? (
            <PartnerTeaser name={household.partner.name} count={partnerNews} />
          ) : teaserTrip ? (
            <TripTeaser trip={teaserTrip} />
          ) : recapMonth ? (
            <RecapTeaser month={recapMonth} testID="recap-teaser-today" />
          ) : yearlyOffer ? (
            <YearlyOfferCard stage={yearlyOffer.stage} special={yearlyOffer.special} />
          ) : reminderDue ? (
            <ReminderOffer show />
          ) : calendarOfferDue ? null : quizDue ? (
            <StyleQuizTeaser />
          ) : null}
        </View>
        {planning && tomorrowPlan ? (
          <PlannedCard
            testID="planned-tomorrow"
            title={t('Für morgen geplant')}
            subtitle={occasionLabel(tomorrowPlan.occasion, customOccasions) || undefined}
            garments={tomorrowPlan.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g)}
            onPressGarment={openGarment}
            secondary={{ testID: 'planned-tomorrow-drop', label: t('Doch etwas anderes'), onPress: () => removePlan(tomorrowPlan.id) }}
            style={styles.planned}
          />
        ) : null}
        {planning && (weekIncluded || weekTaster === 'available' || weekTaster === 'active') ? (
          <View style={styles.weekLink}>
            <TextLink testID="open-week" label={weekIncluded || weekTaster === 'active' ? t('Ganze Woche planen') : t('Ganze Woche planen (einmal gratis)')} onPress={() => router.push('/week' as never)} />
          </View>
        ) : null}
        {!planning && todayPlan ? (
          <PlannedCard
            testID="planned-today"
            title={t('Für heute geplant')}
            subtitle={occasionLabel(todayPlan.occasion, customOccasions) || undefined}
            garments={todayPlanItems}
            onPressGarment={openGarment}
            primary={{ testID: 'planned-wear', label: t('Heute tragen'), onPress: wearPlan }}
            secondary={{ testID: 'planned-drop', label: t('Doch etwas anderes'), onPress: () => removePlan(todayPlan.id) }}
            style={styles.planned}
          />
        ) : null}
        {anchor ? (
          <Notice
            tone="info"
            icon="shirt-outline"
            text={t('Outfits mit: {name}', { name: anchor.name })}
            style={styles.notice}
            action={<TextLink testID="anchor-clear" label={t('Alle zeigen')} onPress={clearAnchor} />}
          />
        ) : null}
        {visible.length === 0 ? (
          <EmptyState
            icon="sparkles-outline"
            title={t('Keine Vorschläge mehr')}
            text={
              anchor
                ? t('Für dieses Teil findet sich bei diesem Anlass gerade keine Kombination. Probiere einen anderen Anlass.')
                : t('Für diesen Anlass gibt es gerade keine weiteren Kombinationen. Hol dir neue Vorschläge oder wähle einen anderen Anlass.')
            }
          />
        ) : (
          visible.map((s, i) => (
            <View
              key={s.key}
              onLayout={(e) => {
                cardTop.current[i] = e.nativeEvent.layout.y;
              }}>
            <SuggestionCard
              index={i}
              onNext={i + 1 < visible.length ? () => scrollRef.current?.scrollTo({ y: cardTop.current[i + 1] ?? 0, animated: true }) : undefined}
              total={visible.length}
              onNew={i === 0 && moreSuggestions ? reshuffle : undefined}
              suggestion={s}
              garments={s.garmentIds.map((id) => byId.get(id)!)}
              liked={liked.includes(s.key)}
              worn={wornToday.has(s.key)}
              saved={savedByKey.has(s.key)}
              planned={tomorrowKey === s.key}
              mode={planning ? 'plan' : 'today'}
              dislikeOpen={dislikeOpen === s.key}
              whyOpen={whyOpen === s.key}
              onToggleWhy={() => setWhyOpen((k) => (k === s.key ? null : s.key))}
              onLess={(x) => lessOf(x)}
              tryOnHint={i === 0}
              onPressGarment={openGarment}
              onLike={() => like(s)}
              onToggleDislike={() => setDislikeOpen((k) => (k === s.key ? null : s.key))}
              onDislike={(r) => dislike(s, r)}
              washNext={s.garmentIds.flatMap((id) => (laundryTomorrow.has(id) && !laundry.has(id) ? [{ id, wears: laundryTomorrow.get(id)!.wears }] : []))}
              laundry={s.garmentIds.filter((id) => laundry.has(id))}
              onLaundry={(g) => {
                markLaundry([g.id]);
                setDislikeOpen(null);
              }}
              onWorn={() => wear(s)}
              onSave={() => toggleSave(s)}
              onPlan={() => togglePlan(s)}
              onStudio={() => openStudio(s)}
              onShare={() => setShareFor(s)}
              onAskFriends={friendsOn ? () => askFriends(s) : undefined}
            />
            </View>
          ))
        )}
        <View style={styles.footer}>
          {moreSuggestions ? (
            <Button testID="reshuffle" label={t('Neue Vorschläge')} icon="shuffle" variant="secondary" onPress={reshuffle} />
          ) : (
            <MoreWithPlus
              more={Math.max(0, allVisible.length - visible.length)}
              tasting={moreTaster.state === 'active'}
              onTaster={moreTaster.state === 'available' && allVisible.length > 1 ? moreTaster.start : undefined}
            />
          )}
          {laundry.size ? (
            <View style={styles.laundryLink}>
              <TextLink
                testID="open-laundry"
                label={tp(laundry.size, '{count} Teil ist gerade in der Wäsche', '{count} Teile sind gerade in der Wäsche')}
                color={colors.textMuted}
                onPress={() => router.push('/shelf?tab=laundry' as never)}
              />
            </View>
          ) : null}
        </View>
      </ScrollView>
    );
  }

  return (
    <Screen>
      {content}
      <OutfitShareSheet
        visible={!!shareFor}
        onClose={() => setShareFor(null)}
        garments={shareFor ? shareFor.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g) : []}
        title={shareFor?.title ?? ''}
        occasion={rule.label}
        onAskFriends={() => {
          if (!shareFor) return;
          // Dieses Outfit vorgewählt, die übrigen Vorschläge von heute zur Auswahl.
          const others = visible.filter((s) => s.key !== shareFor.key);
          setShareFor(null);
          if (friendsOn) return askFriends(shareFor);
          openPollCreator([shareFor, ...others].map((s) => ({ ids: s.garmentIds, title: s.title })));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  calendar: { paddingHorizontal: spacing.lg, marginTop: -spacing.sm, marginBottom: spacing.xs },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: spacing.xxl * 2 },
  editLink: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, alignItems: 'flex-start' },
  footer: { paddingHorizontal: spacing.lg },
  laundryLink: { alignItems: 'center', paddingTop: spacing.md },
  status: { paddingHorizontal: spacing.lg, gap: spacing.sm, marginBottom: spacing.md },
  planned: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
  weekLink: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, alignItems: 'flex-start' },
  notice: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
});
