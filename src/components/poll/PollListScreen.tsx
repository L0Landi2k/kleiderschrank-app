import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { TopBar } from '@/components/market/parts';
import { Button, EmptyState, Notice, Screen, Txt } from '@/components/ui';
import { pollResults, pollTimeLeft, votesLabel } from '@/domain/polls';
import { t } from '@/i18n';
import { errorText, fetchPolls, usePolls, usePollsEnabled } from '@/services/polls';
import { colors, iconSize, MAX_CONTENT_WIDTH, radius, sizes, spacing } from '@/theme';

import { openPollCreator } from './PollCreateScreen';

/** Eigene Abstimmungen (laufend und beendet). */
export function PollListScreen() {
  const enabled = usePollsEnabled();
  const polls = usePolls((s) => s.polls);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const load = async () => {
    setLoading(true);
    setError(undefined);
    try {
      await fetchPolls();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (enabled) void load();
  }, [enabled]);

  return (
    <Screen>
      <TopBar title={t('Abstimmungen')} testID="polls" fallback="/?view=outfits" />
      <ScrollView contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />} testID="polls-scroll">
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
        {polls && polls.length === 0 ? (
          <EmptyState icon="people-outline" title={t('Noch keine Abstimmung')} text={t('Frag deine Freundinnen, welches Outfit es werden soll – sie stimmen per Link ab, ohne App.')} />
        ) : null}
        {(polls ?? []).map((p) => {
          const r = pollResults(p.options.map((o) => o.votes));
          const leader = r.leaders.length === 1 ? p.options[r.leaders[0]].title : null;
          return (
            <Pressable
              key={p.id}
              testID={`polls-row-${p.id}`}
              accessibilityRole="button"
              accessibilityLabel={`${p.question}, ${votesLabel(r.total)}`}
              onPress={() => router.push(`/poll/${p.id}` as never)}
              style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfacePressed }]}>
              <View style={styles.rowBody}>
                <Txt variant="button" numberOfLines={2}>
                  {p.question}
                </Txt>
                <Txt variant="caption" numberOfLines={1}>
                  {votesLabel(r.total)}
                  {leader ? t(' · vorn: {leader}', { leader }) : ''} · {p.closed ? t('beendet') : pollTimeLeft(p.expiresAt)}
                </Txt>
              </View>
              <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textFaint} />
            </Pressable>
          );
        })}
        {enabled ? <Button testID="polls-new" label={t('Neue Abstimmung')} icon="add" variant="secondary" onPress={() => openPollCreator()} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.listRowTall,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  rowBody: { flex: 1, gap: spacing.xxs },
  flush: { marginHorizontal: 0 },
});
