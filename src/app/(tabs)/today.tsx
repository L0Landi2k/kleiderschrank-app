import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { defaultOccasion, formatLongDate } from '@/components/outfit/dates';
import { HabitCard } from '@/components/outfit/HabitCard';
import { ReminderOffer } from '@/components/outfit/ReminderOffer';
import { SuggestionCard } from '@/components/outfit/SuggestionCard';
import { Button, Chip, EmptyState, Header, Notice, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { isoDate } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { wearStreak } from '@/domain/habit';
import { missingForOutfits, outfitKey, suggestOutfits } from '@/domain/outfitEngine';
import { resolveOccasion } from '@/domain/occasions';
import { staleGarments } from '@/domain/rotation';
import type { DislikeReason, Garment, OccasionId, OutfitSuggestion } from '@/domain/types';
import { useReminders } from '@/store/reminders';
import { useActiveGarments, useOccasions, useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

interface Batch {
  sig: string;
  list: OutfitSuggestion[];
}

export default function TodayScreen() {
  const hydrated = useWardrobe((s) => s.hydrated);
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
  const logWear = useWardrobe((s) => s.logWear);
  const saveOutfit = useWardrobe((s) => s.saveOutfit);
  const removeOutfit = useWardrobe((s) => s.removeOutfit);

  const now = new Date();
  const today = isoDate(now);
  const scrollRef = useRef<ScrollViewInstance>(null);

  const [occasion, setOccasion] = useState<OccasionId>(() => defaultOccasion(now));
  const rule = resolveOccasion(occasion, customOccasions);

  // „Outfit mit diesem Teil“: aus dem Teil-Detail, der Ladenhüter-Liste oder einer Benachrichtigung.
  const params = useLocalSearchParams<{ anchor?: string }>();
  const anchor = typeof params.anchor === 'string' ? garments.find((g) => g.id === params.anchor) : undefined;
  const clearAnchor = () => router.setParams({ anchor: undefined });
  const [seed, setSeed] = useState(1);
  /** Schlüssel früherer Runden – bei „Neue Vorschläge“ ausgeschlossen. */
  const [shownBefore, setShownBefore] = useState<string[]>([]);
  const [disliked, setDisliked] = useState<string[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [dislikeOpen, setDislikeOpen] = useState<string | null>(null);
  const [batch, setBatch] = useState<Batch>({ sig: '', list: [] });

  // Vorschläge bleiben im gewählten Schranktyp; im Schrank selbst liegt weiterhin alles.
  const pool = forWardrobe(garments, wardrobeType);
  const missing = missingForOutfits(pool);
  // Neu berechnen nur bei Anlass-/Seed-Wechsel oder geändertem Bestand – nicht nach
  // jeder Bewertung, damit Karten nicht unter dem Finger umsortiert werden.
  const stale = staleGarments(pool, { today, staleDays, lastSuggested });
  const ruleSig = rule.custom ? JSON.stringify(rule) : rule.id;
  const sig = `${ruleSig}|${seed}|${wardrobeType ?? ''}|${anchor?.id ?? ''}|${pool.map((g) => g.id).join(',')}`;
  if (hydrated && !missing && batch.sig !== sig) {
    const base = {
      occasion: rule,
      seed,
      today,
      anchorGarmentId: anchor?.id,
      // Damen und Individuell: Tasche gehört zum Outfit. Herren: nur, wenn sie zum Anlass getaggt ist.
      bagMode: wardrobeType === 'men' ? ('optional' as const) : ('preferred' as const),
      lastSuggested,
      rescueIds: anchor ? [] : stale.slice(0, 12).map((s) => s.garment.id),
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
  }, [batch, markSuggested, today]);

  const byId = new Map(allGarments.map((g) => [g.id, g]));
  const visible = batch.list.filter((s) => !disliked.includes(s.key) && s.garmentIds.every((id) => byId.has(id)));
  const wornToday = new Set(wearLog.filter((w) => w.date === today).map((w) => outfitKey(w.garmentIds)));
  const savedByKey = new Map(outfits.map((o) => [outfitKey(o.garmentIds), o.id]));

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
    logWear({ garmentIds: s.garmentIds, occasion });
    recordFeedback({ garmentIds: s.garmentIds, verdict: 'worn', occasion });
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
        label="Eigener Anlass"
        icon="add"
        onPress={() => router.push('/occasion/new' as never)}
      />
    </ScrollView>
  );

  let content;
  if (!hydrated) {
    content = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  } else if (missing) {
    content = (
      <EmptyState
        icon="shirt-outline"
        title="Noch keine Outfits möglich"
        text={missing}
        action={
          <Button
            testID="go-wardrobe"
            label="Zum Kleiderschrank"
            icon="arrow-forward"
            onPress={() => router.navigate('/' as never)}
          />
        }
      />
    );
  } else {
    content = (
      <ScrollView ref={scrollRef} contentContainerStyle={styles.list} testID="suggestion-list">
        <View style={styles.habit}>
          <HabitCard streak={wearStreak(wearLog, today)} onPress={() => router.navigate('/(tabs)/diary' as never)} />
          <ReminderOffer show={wearLog.length > 0} />
        </View>
        <View style={styles.intro}>
          <Txt variant="label">{visible.length === 1 ? '1 Vorschlag' : visible.length ? `${visible.length} Vorschläge` : 'Vorschläge'}</Txt>
          {rule.custom ? (
            <TextLink testID="occasion-edit" label="Anlass bearbeiten" onPress={() => router.push(`/occasion/${rule.id}` as never)} />
          ) : (
            <Txt variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
              {rule.hint}
            </Txt>
          )}
        </View>
        {anchor ? (
          <Notice
            tone="info"
            icon="shirt-outline"
            text={`Outfits mit: ${anchor.name}`}
            style={styles.notice}
            action={<TextLink testID="anchor-clear" label="Alle zeigen" onPress={clearAnchor} />}
          />
        ) : stale.length ? (
          <Notice
            tone="info"
            icon="time-outline"
            text={stale.length === 1 ? '1 Teil wartet schon lange auf seinen Einsatz.' : `${stale.length} Teile warten schon lange auf ihren Einsatz.`}
            style={styles.notice}
            action={<TextLink testID="open-shelf" label="Ansehen" onPress={() => router.push('/shelf' as never)} />}
          />
        ) : null}
        {visible.length === 0 ? (
          <EmptyState
            icon="sparkles-outline"
            title="Keine Vorschläge mehr"
            text={
              anchor
                ? 'Für dieses Teil findet sich bei diesem Anlass gerade keine Kombination. Probiere einen anderen Anlass.'
                : 'Für diesen Anlass gibt es gerade keine weiteren Kombinationen. Hol dir neue Vorschläge oder wähle einen anderen Anlass.'
            }
          />
        ) : (
          visible.map((s, i) => (
            <SuggestionCard
              key={s.key}
              index={i}
              suggestion={s}
              garments={s.garmentIds.map((id) => byId.get(id)!)}
              liked={liked.includes(s.key)}
              worn={wornToday.has(s.key)}
              saved={savedByKey.has(s.key)}
              dislikeOpen={dislikeOpen === s.key}
              onPressGarment={openGarment}
              onLike={() => like(s)}
              onToggleDislike={() => setDislikeOpen((k) => (k === s.key ? null : s.key))}
              onDislike={(r) => dislike(s, r)}
              onWorn={() => wear(s)}
              onSave={() => toggleSave(s)}
              onStudio={() => openStudio(s)}
            />
          ))
        )}
        <View style={styles.footer}>
          <Button testID="reshuffle" label="Neue Vorschläge" icon="shuffle" variant="secondary" onPress={reshuffle} />
        </View>
      </ScrollView>
    );
  }

  return (
    <Screen>
      <Header
        title="Heute"
        subtitle={formatLongDate(now)}
        right={
          hydrated && !missing ? (
            <Button testID="reshuffle-top" label="Neu" icon="shuffle" variant="secondary" small onPress={reshuffle} />
          ) : undefined
        }
      />
      {occasionChips}
      {content}
    </Screen>
  );
}

const styles = StyleSheet.create({
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md, gap: spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { paddingBottom: spacing.xxl * 2 },
  intro: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  footer: { paddingHorizontal: spacing.lg },
  habit: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  notice: { marginHorizontal: spacing.lg, marginBottom: spacing.lg },
});
