import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { TopBar } from '@/components/market/parts';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { shareText } from '@/components/share/shareText';
import { Badge, Button, EmptyState, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { isoDate } from '@/domain/catalog';
import { outfitKey } from '@/domain/outfitEngine';
import { OPTION_LETTERS, pollResults, pollShareText, pollTimeLeft, votesLabel } from '@/domain/polls';
import { addDays } from '@/domain/rotation';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { deletePoll, errorText, fetchPoll, type Poll } from '@/services/polls';
import { useWardrobe } from '@/store/wardrobe';
import { colors, fontWeight, MAX_CONTENT_WIDTH, radius, sizes, spacing, TILE_ASPECT } from '@/theme';

/** Ergebnis einer Abstimmung: Balken je Outfit, Favorit anziehen oder planen, Link teilen, löschen. */
export function PollResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const garments = useWardrobe((s) => s.garments);
  const logWear = useWardrobe((s) => s.logWear);
  const planOutfit = useWardrobe((s) => s.planOutfit);
  const wearLog = useWardrobe((s) => s.wearLog);
  const planned = useWardrobe((s) => s.planned);
  const [poll, setPoll] = useState<Poll | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [shared, setShared] = useState<'shared' | 'copied' | null>(null);

  const load = async () => {
    if (typeof id !== 'string') return;
    setLoading(true);
    setError(undefined);
    try {
      setPoll(await fetchPoll(id));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [id]);

  const byId = new Map(garments.map((g) => [g.id, g]));
  const resolve = (ids: string[]) => ids.map((g) => byId.get(g)).filter((g): g is Garment => !!g);

  if (!poll) {
    return (
      <Screen>
        <TopBar title={t('Abstimmung')} testID="poll" fallback="/poll" />
        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.textMuted} />
          </View>
        ) : (
          <EmptyState icon="people-outline" title={t('Nicht mehr da')} text={error ?? t('Diese Abstimmung wurde gelöscht.')} />
        )}
      </Screen>
    );
  }

  const r = pollResults(poll.options.map((o) => o.votes));
  // Favorit: eindeutig vorn. Bei Gleichstand entscheidet die Nutzerin selbst.
  const winner = r.leaders.length === 1 ? poll.options[r.leaders[0]] : null;
  const winnerItems = winner ? resolve(winner.garmentIds) : [];
  const winnerComplete = !!winner && winnerItems.length === winner.garmentIds.length && winnerItems.length > 0;
  // Schon eingetragen/geplant? Aus Tagebuch und Plänen gelesen, damit nichts doppelt landet (auch nach Neustart).
  const today = isoDate();
  const tomorrow = addDays(today, 1);
  const winnerKey = winner ? outfitKey(winner.garmentIds) : '';
  const wornToday = !!winner && wearLog.some((w) => w.date === today && outfitKey(w.garmentIds) === winnerKey);
  const plannedTomorrow = !!winner && planned.some((p) => p.date === tomorrow && outfitKey(p.garmentIds) === winnerKey);

  const remove = async () => {
    if (!(await confirmAction(t('Abstimmung löschen?'), t('Der Link funktioniert danach nicht mehr. Bilder und Stimmen werden sofort gelöscht.'), t('Löschen')))) return;
    try {
      await deletePoll(poll.id);
      if (router.canGoBack()) router.back();
      else router.replace('/poll' as never);
    } catch (e) {
      setError(errorText(e));
    }
  };

  // Nur Frage und Link – den Einladungscode hängt die Nutzerin nur beim ersten Teilen bewusst an.
  const share = async () => setShared(await shareText(pollShareText({ question: poll.question, url: poll.url })));

  return (
    <Screen>
      <TopBar title={t('Abstimmung')} testID="poll" fallback="/poll" />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />} testID="poll-scroll">
        <View style={styles.head}>
          <Txt variant="label" style={styles.kicker}>
            {poll.closed ? t('Beendet') : t('Läuft {timeLeft}', { timeLeft: pollTimeLeft(poll.expiresAt) })}
          </Txt>
          <Txt variant="headline">{poll.question}</Txt>
          <Txt variant="caption" testID="poll-total">
            {votesLabel(r.total)}
          </Txt>
        </View>

        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
        {r.total === 0 && !poll.closed ? (
          <Notice icon="paper-plane-outline" tone="info" text={t('Noch keine Stimmen. Teile den Link mit deinen Freundinnen – abstimmen geht ohne App.')} style={styles.flush} />
        ) : null}

        <View style={styles.list}>
          {poll.options.map((o, i) => {
            const items = resolve(o.garmentIds);
            const lead = r.total > 0 && r.leaders.includes(i);
            return (
              <View key={i} style={styles.row} testID={`poll-option-${i}`}>
                <View style={styles.thumb}>
                  {items.length ? <OutfitCollage garments={items} aspect={TILE_ASPECT} style={styles.collage} /> : <View style={[styles.collage, styles.placeholder]} />}
                  <View style={styles.letter}>
                    <Txt variant="caption" style={styles.letterText}>
                      {OPTION_LETTERS[i]}
                    </Txt>
                  </View>
                </View>
                <View style={styles.rowBody}>
                  <View style={styles.titleRow}>
                    <Txt variant="button" numberOfLines={2} style={styles.title}>
                      {o.title}
                    </Txt>
                    {lead ? <Badge label={r.leaders.length > 1 ? t('Gleichstand') : t('Favorit')} tone={r.leaders.length > 1 ? 'highlight' : 'success'} icon="heart" /> : null}
                  </View>
                  <View
                    style={styles.bar}
                    accessible
                    accessibilityRole="progressbar"
                    accessibilityLabel={t('{title}: {percent} Prozent, {votes}', { title: o.title, percent: r.percents[i], votes: votesLabel(r.counts[i]) })}>
                    <View style={[styles.barFill, lead && styles.barLead, { width: `${r.percents[i]}%` }]} />
                  </View>
                  <View style={styles.nums}>
                    <Txt variant="title">{t('{percent} %', { percent: r.percents[i] })}</Txt>
                    <Txt variant="caption">{votesLabel(r.counts[i])}</Txt>
                  </View>
                </View>
              </View>
            );
          })}
        </View>

        {winnerComplete && winner ? (
          <View style={styles.winner}>
            <Txt variant="label">{t('Favorit: {title}', { title: winner.title })}</Txt>
            {wornToday ? (
              <Notice tone="success" icon="checkmark-circle-outline" text={t('Für heute im Tagebuch eingetragen.')} style={styles.flush} />
            ) : null}
            {plannedTomorrow ? (
              <Notice tone="success" icon="calendar-outline" text={t('Für morgen eingeplant.')} style={styles.flush} />
            ) : null}
            {!wornToday || !plannedTomorrow ? (
              <View style={styles.actions}>
                {!wornToday ? (
                  <Button
                    testID="poll-wear"
                    label={t('Heute anziehen')}
                    icon="checkmark"
                    style={styles.action}
                    onPress={() => logWear({ garmentIds: winner.garmentIds })}
                  />
                ) : null}
                {!plannedTomorrow ? (
                  <Button
                    testID="poll-plan"
                    label={t('Für morgen planen')}
                    icon="calendar-outline"
                    variant="secondary"
                    style={styles.action}
                    onPress={() => planOutfit({ date: tomorrow, garmentIds: winner.garmentIds })}
                  />
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.footer}>
          {!poll.closed ? (
            <Button
              testID="poll-reshare"
              label={shared === 'copied' ? t('Link kopiert') : shared === 'shared' ? t('Geteilt') : t('Link noch einmal teilen')}
              icon={shared ? 'checkmark' : 'share-outline'}
              variant="outline"
              onPress={() => void share()}
            />
          ) : (
            <Txt variant="caption" center>
              {t('Bilder und Stimmen sind gelöscht. Das Ergebnis bleibt noch einige Wochen hier sichtbar.')}
            </Txt>
          )}
          <View style={styles.links}>
            <TextLink testID="poll-refresh" label={t('Aktualisieren')} onPress={() => void load()} />
            <TextLink testID="poll-delete" label={t('Abstimmung löschen')} color={colors.dislike} onPress={() => void remove()} />
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.xl, paddingBottom: spacing.xxl * 2, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  head: { gap: spacing.xs },
  kicker: { color: colors.highlight },
  list: { gap: spacing.lg },
  row: { flexDirection: 'row', gap: spacing.lg, alignItems: 'center' },
  thumb: { width: sizes.thumb },
  collage: { borderRadius: radius.sm },
  placeholder: { aspectRatio: TILE_ASPECT, backgroundColor: colors.tile },
  letter: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    width: sizes.badgeSmall,
    height: sizes.badgeSmall,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.bg,
  },
  letterText: { color: colors.text, fontWeight: fontWeight.semibold },
  rowBody: { flex: 1, gap: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  title: { flexShrink: 1 },
  bar: { height: sizes.bar, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  barFill: { height: sizes.bar, borderRadius: radius.pill, backgroundColor: colors.textFaint },
  barLead: { backgroundColor: colors.accent },
  nums: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  winner: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexGrow: 1 },
  footer: { gap: spacing.lg },
  links: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.md },
  flush: { marginHorizontal: 0 },
});
