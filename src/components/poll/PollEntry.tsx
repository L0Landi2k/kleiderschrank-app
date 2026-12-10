import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { TextLink, Txt } from '@/components/ui';
import { pollResults, votesLabel } from '@/domain/polls';
import { t, tp } from '@/i18n';
import { fetchPolls, usePolls, usePollsEnabled } from '@/services/polls';
import { colors, iconSize, radius, sizes, spacing } from '@/theme';

import { openPollCreator } from './PollCreateScreen';

/** „Freundinnen fragen“ neben „Gespeicherte Outfits“ – nur, wenn die Funktion an ist und es zwei Outfits gibt. */
export function AskFriendsLink({ outfitCount }: { outfitCount: number }) {
  if (!usePollsEnabled() || outfitCount < 2) return null;
  return <TextLink testID="diary-ask-friends" label={t('Freundinnen fragen')} accessibilityLabel={t('Freundinnen fragen, welches Outfit')} onPress={() => openPollCreator()} />;
}

/** Zeile „Abstimmungen“ im Tagebuch – nur, wenn an und schon eine Abstimmung existiert. */
export function PollsRow() {
  const enabled = usePollsEnabled();
  const polls = usePolls((s) => s.polls);
  useEffect(() => {
    if (enabled) void fetchPolls().catch(() => undefined);
  }, [enabled]);
  if (!enabled || !polls?.length) return null;
  const running = polls.filter((p) => !p.closed);
  const votes = running.reduce((n, p) => n + pollResults(p.options.map((o) => o.votes)).total, 0);
  const value = running.length ? tp(running.length, '{count} läuft · {votes}', '{count} laufen · {votes}', { votes: votesLabel(votes) }) : t('{count} beendet', { count: polls.length });
  return (
    <Pressable
      testID="diary-polls"
      accessibilityRole="button"
      accessibilityLabel={t('Abstimmungen, {value}', { value })}
      onPress={() => router.push('/poll' as never)}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
      <View style={styles.icon}>
        <Ionicons name="people-outline" size={iconSize.sm} color={colors.text} />
      </View>
      <View style={styles.body}>
        <Txt variant="button">{t('Abstimmungen')}</Txt>
        <Txt variant="caption" numberOfLines={1}>
          {value}
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.listRow,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  icon: { width: sizes.iconCircle, height: sizes.iconCircle, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  body: { flex: 1 },
});
