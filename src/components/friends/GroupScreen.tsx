import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { agoText, tally, type Ask, type FriendGroup } from '@/domain/friends';
import { t, tp } from '@/i18n';
import { askToConnect, errorText, leaveGroup, useFreshFriends } from '@/services/friends';
import { colors, MAX_CONTENT_WIDTH, opacity, radius, spacing } from '@/theme';

import { openAskFriends } from './looks';
import { MoreSheet, type MoreTarget } from './MoreSheet';
import { AskLooks, BottomSheet, Dot, FriendsBar, pageContent, Person, quoted, Row, TallyBadges } from './shared';

/** Gruppe: die laufenden Outfits statt eines Chatverlaufs. Alle sehen alles, das steht im Kopf. */
export function GroupScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { groups, asks } = useFreshFriends();
  const group = groups.find((g) => g.id === id && !g.invited);
  const [members, setMembers] = useState(false);
  const [more, setMore] = useState<MoreTarget | null>(null);
  if (!group) {
    return (
      <Screen background={colors.canvas}>
        <FriendsBar title={t('Gruppe')} testID="group" fallback="/friends?tab=people" />
        <EmptyState icon="people-outline" title={t('Diese Gruppe gibt es nicht mehr')} />
      </Screen>
    );
  }
  const joined = group.members.filter((m) => !m.pending).length;
  const list = asks.filter((a) => a.groupIds.includes(group.id));
  return (
    <Screen background={colors.canvas} edges={['top', 'left', 'right', 'bottom']}>
      <FriendsBar title={group.name} testID="group" fallback="/friends?tab=people" right={<IconButton testID="group-members" icon="people-outline" label={t('Mitglieder')} onPress={() => setMembers(true)} />} />
      <KeyboardScroll
        contentContainerStyle={pageContent}
        footer={
          <View style={styles.footer}>
            <Button testID="group-ask" icon="paper-plane-outline" label={t('Outfit schicken')} onPress={() => openAskFriends([], { groupId: group.id })} />
          </View>
        }>
        <Txt variant="small" muted style={styles.sub}>
          {joined > 1 ? t('Alle {count} sehen alle Outfits und Antworten', { count: joined }) : t('Noch hat niemand die Einladung angenommen')}
        </Txt>
        {list.length ? (
          list.map((a, i) => <AskCard key={a.id} ask={a} testID={`group-ask-${i}`} onOpen={() => router.push({ pathname: '/friends/ask/[id]', params: { id: a.id } } as never)} onMore={a.mine ? undefined : () => setMore({ ask: a })} />)
        ) : (
          <EmptyState icon="shirt-outline" title={t('Noch kein Outfit')} text={t('Schick das erste und frag, was die anderen meinen.')} />
        )}
      </KeyboardScroll>
      <Members group={group} visible={members} onClose={() => setMembers(false)} />
      <MoreSheet target={more} onClose={() => setMore(null)} />
    </Screen>
  );
}

function AskCard({ ask, onOpen, onMore, testID }: { ask: Ask; onOpen: () => void; onMore?: () => void; testID: string }) {
  const waiting = !ask.mine && !ask.myAnswer && !ask.worn;
  const sum = tally(ask.answers, ask.options.length);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <Person id={ask.mine ? 'me' : ask.from.userId} name={ask.from.name} />
        <View style={{ flex: 1 }}>
          <Txt variant="button">{ask.mine ? t('Du') : ask.from.name}</Txt>
          <Txt variant="small" muted>
            {agoText(ask.createdAt)}
          </Txt>
        </View>
        {(ask.mine ? ask.unread : waiting) ? <Dot /> : null}
        {onMore ? <IconButton icon="ellipsis-horizontal" size={20} color={colors.textMuted} label={t('Melden, blockieren, ausblenden')} testID={`${testID}-more`} onPress={onMore} /> : null}
      </View>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={ask.question} onPress={onOpen} style={({ pressed }) => [styles.open, pressed && { opacity: opacity.pressed }]}>
        <AskLooks ask={ask} height={220} />
        <Txt variant="headline">{quoted(ask.question)}</Txt>
        {ask.worn ? <Txt muted>{ask.mine ? t('Getragen') : t('{name} trägt dieses Outfit.', { name: ask.from.name })}</Txt> : null}
        {/* Erst antworten, dann das Ergebnis: So redet niemand den anderen nach. */}
        {waiting ? (
          <View style={styles.pill}>
            <Txt variant="button" style={{ color: colors.onAccent }}>
              {t('Antworten')}
            </Txt>
          </View>
        ) : sum.total ? (
          <TallyBadges sum={sum} />
        ) : (
          <Txt variant="small" muted>
            {t('Noch keine Antwort')}
          </Txt>
        )}
      </Pressable>
    </Card>
  );
}

function Members({ group, visible, onClose }: { group: FriendGroup; visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const [asked, setAsked] = useState<string[]>([]);
  const [error, setError] = useState<string | undefined>();
  const leave = async () => {
    const ok = group.owner
      ? await confirmAction(t('Gruppe auflösen?'), t('Sie verschwindet bei allen.'), t('Auflösen'))
      : await confirmAction(t('Gruppe verlassen?'), t('Deine Outfits verschwinden dort. Wieder dabei bist du nur mit einer neuen Einladung.'), t('Verlassen'));
    if (!ok) return;
    try {
      await leaveGroup(group.id);
      onClose();
      router.replace('/friends?tab=people' as never);
    } catch (e) {
      setError(errorText(e));
    }
  };
  const connect = async (userId: string) => {
    setAsked((l) => [...l, userId]);
    try {
      await askToConnect(userId);
    } catch (e) {
      setAsked((l) => l.filter((x) => x !== userId));
      setError(errorText(e));
    }
  };
  return (
    <BottomSheet visible={visible} onClose={onClose} testID="group-sheet">
      <Txt variant="headline">{group.name}</Txt>
      <Txt muted>{tp(group.members.length, '{count} Person', '{count} Personen')}</Txt>
      <View>
        {group.members.map((m, i) => (
          <Row
            key={m.userId}
            first={i === 0}
            lead={<Person id={m.me ? 'me' : m.userId} name={m.name} faded={m.pending} />}
            title={m.me ? t('{name} (du)', { name: m.name }) : m.name}
            text={m.pending ? t('Eingeladen') : m.me ? undefined : m.friend ? t('Mit dir verbunden') : undefined}
            right={m.me || m.friend || m.pending ? null : <TextLink testID={`group-connect-${i}`} label={asked.includes(m.userId) ? t('Angefragt') : t('Verbinden')} disabled={asked.includes(m.userId)} onPress={() => void connect(m.userId)} />}
          />
        ))}
      </View>
      {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
      {group.owner ? (
        <Button
          testID="group-edit"
          variant="secondary"
          icon="create-outline"
          label={t('Gruppe ändern')}
          onPress={() => {
            onClose();
            router.push({ pathname: '/friends/group/edit', params: { id: group.id } } as never);
          }}
        />
      ) : null}
      <Button testID="group-leave" variant="ghost" label={group.owner ? t('Gruppe auflösen') : t('Gruppe verlassen')} onPress={() => void leave()} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  sub: { paddingHorizontal: spacing.xs, marginBottom: -spacing.xs },
  card: { padding: spacing.md, gap: spacing.md, borderRadius: radius.xl },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  open: { gap: spacing.md },
  pill: { minHeight: 44, borderRadius: radius.pill, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  flush: { marginHorizontal: 0 },
});
