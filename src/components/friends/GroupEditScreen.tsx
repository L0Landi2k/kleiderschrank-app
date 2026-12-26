import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button, Card, Chip, Notice, Screen, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { cleanGroupName, FRIENDS, QUICK_GROUPS } from '@/domain/friends';
import { hasOffensiveWords } from '@/domain/wordFilter';
import { t } from '@/i18n';
import { createGroup, errorText, updateGroup, useFreshFriends } from '@/services/friends';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { useNameGate } from './NameSheet';
import { FriendsBar, Group, pageContent, Person, Row, SafeNote, ToneIcon } from './shared';

/** Gruppe anlegen oder (als Gründerin, `?id=`) ändern. Eingeladene müssen selbst zustimmen. */
export function GroupEditScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { friends, groups } = useFreshFriends();
  const group = id ? groups.find((g) => g.id === id && g.owner) : undefined;
  const { gate, sheet } = useNameGate();
  const [name, setName] = useState(group?.name ?? '');
  const before = group?.members.filter((m) => !m.me).map((m) => m.userId) ?? [];
  const [members, setMembers] = useState<string[]>(before);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const clean = cleanGroupName(name);
  const rude = !!clean && hasOffensiveWords(clean);
  // Freunde und, beim Ändern, auch Mitglieder, mit denen man selbst nicht (mehr) verbunden ist.
  const people = friends.map((f) => ({ userId: f.userId, name: f.name, hint: f.partner ? t('Partner') : t('Verbunden') }));
  for (const m of group?.members ?? []) if (!m.me && !people.some((p) => p.userId === m.userId)) people.push({ userId: m.userId, name: m.name, hint: t('In der Gruppe') });
  const picked = people.filter((p) => members.includes(p.userId));
  const full = picked.length >= FRIENDS.maxGroupMembers - 1;

  const save = () =>
    gate(() => {
      void (async () => {
        setBusy(true);
        setError(undefined);
        try {
          if (group) {
            const chosen = picked.map((p) => p.userId);
            await updateGroup(group.id, { name: clean!, add: chosen.filter((x) => !before.includes(x)), remove: before.filter((x) => !chosen.includes(x)) });
          } else await createGroup(clean!, picked.map((p) => p.userId));
          if (router.canGoBack()) router.back();
          else router.replace('/friends?tab=people' as never);
        } catch (e) {
          setError(errorText(e));
          setBusy(false);
        }
      })();
    });

  return (
    <Screen background={colors.canvas} edges={['top', 'left', 'right', 'bottom']}>
      <FriendsBar title={group ? t('Gruppe ändern') : t('Neue Gruppe')} testID="friends-group-edit" fallback="/friends?tab=people" />
      <KeyboardScroll
        contentContainerStyle={pageContent}
        footer={
          <View style={styles.footer}>
            {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
            <Button
              testID="friends-group-save"
              disabled={!clean || rude || !picked.length}
              loading={busy}
              label={group ? t('Speichern') : !clean ? t('Gib der Gruppe einen Namen') : !picked.length ? t('Wähle, wer dabei ist') : t('Gruppe anlegen')}
              onPress={save}
            />
          </View>
        }>
        <Card style={styles.card}>
          <Txt variant="label">{t('Name der Gruppe')}</Txt>
          <TextField testID="friends-group-name" accessibilityLabel={t('Name der Gruppe')} value={name} onChangeText={setName} maxLength={FRIENDS.groupNameMax} placeholder={t('Zum Beispiel Mädelsabend')} />
          {group ? null : (
            <View style={styles.chips}>
              {QUICK_GROUPS.map((q, i) => (
                <Chip key={q} testID={`friends-group-quick-${i}`} label={q} selected={name === q} onPress={() => setName(q)} />
              ))}
            </View>
          )}
          {rude ? <Txt variant="small" style={{ color: colors.dislike }}>{t('Bitte formuliere das freundlicher.')}</Txt> : null}
        </Card>
        <Group title={picked.length ? t('Wer ist dabei? {count} gewählt', { count: picked.length }) : t('Wer ist dabei?')}>
          {people.map((p, i) => {
            const on = members.includes(p.userId);
            return (
              <Row
                key={p.userId}
                first={i === 0}
                testID={`friends-group-member-${i}`}
                lead={<Person id={p.userId} name={p.name} />}
                title={p.name}
                text={p.hint}
                checked={on}
                onPress={() => (on || !full) && setMembers((l) => (on ? l.filter((x) => x !== p.userId) : [...l, p.userId]))}
              />
            );
          })}
          <Row first={!people.length} testID="friends-group-invite" lead={<ToneIcon icon="person-add-outline" />} title={people.length ? t('Jemand anderen einladen') : t('Erst jemanden einladen')} text={t('Per Link oder QR-Code')} onPress={() => router.push('/friends/invite' as never)} />
        </Group>
        <SafeNote>{t('Alle in der Gruppe sehen alle Outfits und Antworten darin. Den Schrank sieht niemand.')}</SafeNote>
      </KeyboardScroll>
      {sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: spacing.lg, gap: spacing.sm, borderRadius: radius.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  footer: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  flush: { marginHorizontal: 0 },
});
