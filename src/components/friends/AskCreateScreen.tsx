import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { shareText } from '@/components/share/shareText';
import { LayerStack } from '@/components/studio/LayerStack';
import { Button, Card, Chip, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { TextField } from '@/components/wardrobe/fields';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { agoText, askShareText, DEFAULT_CHOICE_QUESTION, DEFAULT_QUESTION, FRIENDS, namesText, QUICK_QUESTIONS, type AskView } from '@/domain/friends';
import { hasOffensiveWords } from '@/domain/wordFilter';
import { t, tp } from '@/i18n';
import { errorText, sendAsk, useFreshFriends } from '@/services/friends';
import { ASK_ASPECT, modelView, type Look } from '@/services/friends/build';
import { studioBase } from '@/services/studio/fit';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, opacity, radius, spacing, stroke, tones } from '@/theme';

import { parseLooks, resolveCandidates, type Candidate } from './looks';
import { useNameGate } from './NameSheet';
import { BottomSheet, FriendsBar, Group, GroupCircles, Letter, pageContent, Person, Row, SafeNote, Segments, ToneIcon } from './shared';

const flip = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

/**
 * „Freunde fragen“: Outfit (oder 2–4 zur Wahl), Frage, Personen. Nichts verlässt das Handy vor „schicken“,
 * und vor dem Senden steht da, wer es sieht.
 */
export function AskCreateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ looks?: string; userId?: string; groupId?: string }>();
  const o = useFreshFriends();
  const garments = useActiveGarments();
  const saved = useWardrobe((s) => s.outfits);
  const planned = useWardrobe((s) => s.planned);
  const { gate, sheet } = useNameGate();

  const passed = parseLooks(params.looks);
  const candidates = resolveCandidates([...passed, ...planned.map((p) => ({ ids: p.garmentIds })), ...saved.map((s) => ({ ids: s.garmentIds, title: s.name }))], garments);
  const [keys, setKeys] = useState<string[]>(() => (passed.length ? resolveCandidates(passed.slice(0, 1), garments).map((c) => c.key) : []));
  const [question, setQuestion] = useState('');
  const [view, setView] = useState<AskView>('collage');
  const [to, setTo] = useState<string[]>(params.userId ? [params.userId] : []);
  const [groups, setGroups] = useState<string[]>(params.groupId ? [params.groupId] : []);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState<'friends' | 'link' | null>(null);
  const [error, setError] = useState<string | undefined>();

  const looks = keys.flatMap((k) => candidates.find((c) => c.key === k) ?? []);
  const joined = o.groups.filter((g) => !g.invited);
  const friends = o.friends.filter((f) => to.includes(f.userId));
  const chosenGroups = joined.filter((g) => groups.includes(g.id));
  const count = friends.length + chosenGroups.length;
  const rude = hasOffensiveWords(question);
  const onModel = looks.length === 1 ? modelView(looks[0].garments) : null;
  const actualView = onModel && view === onModel ? view : 'collage';
  const text = question.trim() || (looks.length > 1 ? DEFAULT_CHOICE_QUESTION : DEFAULT_QUESTION);

  const submit = (link: boolean) =>
    gate(() => {
      void (async () => {
        setBusy(link ? 'link' : 'friends');
        setError(undefined);
        try {
          const res = await sendAsk({ question: text, view: actualView, looks: looks.map(({ title, garments: g }): Look => ({ title, garments: g })), to: link ? [] : friends.map((f) => f.userId), groups: link ? [] : chosenGroups.map((g) => g.id), link });
          if (res.url) await shareText(askShareText(text, res.url));
          if (res.queued) router.replace('/friends' as never);
          else router.replace({ pathname: '/friends/ask/[id]', params: { id: res.id, sent: link ? 'link' : 'friends' } } as never);
        } catch (e) {
          setError(errorText(e));
          setBusy(null);
        }
      })();
    });

  if (!o.enabled) {
    return (
      <Screen background={colors.canvas}>
        <FriendsBar title={t('Freunde fragen')} testID="ask-new" fallback="/" />
        <EmptyState icon="people-outline" title={t('Noch nicht verfügbar')} text={t('Outfits an Freunde schicken kommt bald.')} />
      </Screen>
    );
  }

  if (!looks.length) {
    return (
      <Screen background={colors.canvas}>
        <FriendsBar title={t('Freunde fragen')} testID="ask-new" />
        <KeyboardScroll contentContainerStyle={pageContent} testID="ask-new-pick">
          {candidates.length ? (
            <>
              <Txt variant="headline">{t('Welches Outfit möchtest du zeigen?')}</Txt>
              <LookGrid items={candidates} onPick={(k) => setKeys([k])} />
            </>
          ) : (
            <EmptyState
              icon="shirt-outline"
              title={t('Erst ein Outfit aussuchen')}
              text={t('Tippe auf „Heute“ bei einem Outfit auf „Freunde fragen“.')}
              action={<Button testID="ask-new-today" label={t('Zu „Heute“')} onPress={() => router.dismissTo('/(tabs)/today' as never)} />}
            />
          )}
        </KeyboardScroll>
      </Screen>
    );
  }

  const others = candidates.filter((c) => !keys.includes(c.key));
  const nobody = !o.friends.length && !joined.length;
  const linkRow = (
    <Row
      first
      testID="ask-link"
      lead={<ToneIcon icon="link-outline" tone="closet" />}
      title={busy === 'link' ? t('Link wird erstellt …') : t('Link verschicken')}
      text={t('Zum Beispiel per WhatsApp, antworten geht ohne App')}
      onPress={busy ? undefined : () => submit(true)}
    />
  );
  const seers = [...friends.map((f) => f.name), ...chosenGroups.map((g) => g.name)];
  const who = chosenGroups.length ? t('Alle in {names} sehen das Outfit. Nach 7 Tagen ist es überall gelöscht.', { names: namesText(seers) }) : t('{names} sehen das Outfit, sonst niemand. Nach 7 Tagen ist es überall gelöscht.', { names: namesText(seers) });

  return (
    <Screen background={colors.canvas} edges={['top', 'left', 'right', 'bottom']}>
      <FriendsBar title={t('Freunde fragen')} testID="ask-new" fallback="/" />
      <KeyboardScroll
        contentContainerStyle={pageContent}
        testID="ask-new-scroll"
        footer={
          nobody ? undefined : (
            <View style={styles.footer}>
              {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
              <Button
                testID="ask-send"
                icon="paper-plane-outline"
                disabled={!count || rude || busy === 'link'}
                loading={busy === 'friends'}
                label={
                  !count
                    ? t('Wähle, wen du fragst')
                    : chosenGroups.length || friends.length > 3
                      ? tp(count, 'Abschicken', 'An {count} schicken')
                      : t('An {names} schicken', { names: namesText(friends.map((f) => f.name)) })
                }
                onPress={() => submit(false)}
              />
            </View>
          )
        }>
        <Card style={styles.lookCard}>
          {looks.length === 1 ? (
            <View style={styles.single} testID="ask-look">
              {actualView === 'collage' ? (
                <OutfitCollage garments={looks[0].garments} aspect={null} layoutAspect={ASK_ASPECT} style={[styles.collage, { aspectRatio: ASK_ASPECT }]} />
              ) : (
                <LayerStack base={studioBase()} garments={looks[0].garments} background="transparent" />
              )}
            </View>
          ) : (
            <View style={styles.tiles}>
              {looks.map((l, i) => (
                <View key={l.key} style={styles.tile}>
                  <OutfitCollage garments={l.garments} aspect={ASK_ASPECT} style={styles.tileLook} />
                  <Letter n={i} style={styles.tileLetter} />
                  <IconButton testID={`ask-look-remove-${i}`} icon="close" size={16} floating label={t('Outfit entfernen')} onPress={() => setKeys((k) => k.filter((x) => x !== l.key))} style={styles.tileClose} />
                </View>
              ))}
            </View>
          )}
          {onModel ? (
            <Segments
              testID="ask-view"
              value={actualView}
              onChange={setView}
              items={[
                { id: 'collage' as AskView, label: t('Nur die Teile') },
                { id: onModel as AskView, label: onModel === 'own' ? t('Mein Modell') : t('Studio-Modell') },
              ]}
            />
          ) : null}
          {actualView === 'own' ? (
            <Txt variant="small" muted testID="ask-own-hint">
              {t('Dein Modell ist nach deinem Foto entstanden und sieht dir ähnlich. Es wird mitgeschickt.')}
            </Txt>
          ) : null}
          {others.length && looks.length < FRIENDS.maxOptions ? (
            <View style={styles.center}>
              <TextLink testID="ask-add-look" label={looks.length === 1 ? t('Zweites Outfit zur Wahl stellen') : t('Noch ein Outfit dazu')} onPress={() => setPicking(true)} />
            </View>
          ) : null}
        </Card>

        <Card style={styles.questionCard}>
          <Txt variant="label">{t('Deine Frage')}</Txt>
          <TextField testID="ask-question" accessibilityLabel={t('Deine Frage')} value={question} onChangeText={setQuestion} placeholder={looks.length > 1 ? DEFAULT_CHOICE_QUESTION : DEFAULT_QUESTION} maxLength={FRIENDS.maxQuestion} />
          {looks.length > 1 ? null : (
            <View style={styles.chips}>
              {QUICK_QUESTIONS.map((q, i) => (
                <Chip key={q} testID={`ask-quick-${i}`} label={q} selected={question === q} onPress={() => setQuestion(question === q ? '' : q)} />
              ))}
            </View>
          )}
          {rude ? <Txt variant="small" style={{ color: colors.dislike }}>{t('Bitte formuliere das freundlicher.')}</Txt> : null}
        </Card>

        {nobody ? (
          <Group title={t('An wen?')}>
            {linkRow}
            <Row testID="ask-invite" lead={<ToneIcon icon="person-add-outline" />} title={t('Freundin oder Freund einladen')} text={t('Per Link oder QR-Code')} onPress={() => router.push('/friends/invite' as never)} />
          </Group>
        ) : (
          <>
            {o.friends.length ? (
              <Group title={t('Freunde')}>
                {o.friends.map((f, i) => (
                  <Row
                    key={f.userId}
                    first={i === 0}
                    testID={`ask-to-${i}`}
                    lead={<Person id={f.userId} name={f.name} />}
                    title={f.name}
                    text={f.lastAskedAt ? t('Zuletzt {when} gefragt', { when: agoText(f.lastAskedAt) }) : f.partner ? t('Partner') : t('Verbunden')}
                    checked={to.includes(f.userId)}
                    onPress={() => setTo((l) => flip(l, f.userId))}
                  />
                ))}
              </Group>
            ) : null}
            {joined.length ? (
              <Group title={t('Gruppen')}>
                {joined.map((g, i) => (
                  <Row
                    key={g.id}
                    first={i === 0}
                    testID={`ask-group-${i}`}
                    lead={<GroupCircles members={g.members} />}
                    title={g.name}
                    text={tp(g.members.filter((m) => !m.pending).length, '{count} Person', '{count} Personen')}
                    checked={groups.includes(g.id)}
                    onPress={() => setGroups((l) => flip(l, g.id))}
                  />
                ))}
              </Group>
            ) : null}
            <Group title={t('Ohne App')}>{linkRow}</Group>
          </>
        )}
        {error && nobody ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
        <SafeNote testID="ask-who">{count ? who : t('Wer den Link hat, sieht dieses Outfit. Nach 7 Tagen ist es überall gelöscht.')}</SafeNote>
      </KeyboardScroll>
      {sheet}
      <BottomSheet visible={picking} onClose={() => setPicking(false)} testID="ask-picker">
        <Txt variant="headline">{t('Welches kommt dazu?')}</Txt>
        <LookGrid
          items={others}
          onPick={(k) => {
            setKeys((l) => [...l, k]);
            setPicking(false);
          }}
        />
      </BottomSheet>
    </Screen>
  );
}

function LookGrid({ items, onPick }: { items: Candidate[]; onPick: (key: string) => void }) {
  return (
    <View style={styles.tiles}>
      {items.slice(0, 24).map((c, i) => (
        <Pressable
          key={c.key}
          testID={`ask-candidate-${i}`}
          accessibilityRole="button"
          accessibilityLabel={c.title || c.garments.map((g) => g.name).join(', ')}
          onPress={() => onPick(c.key)}
          style={({ pressed }) => [styles.tile, pressed && { opacity: opacity.pressed }]}>
          <OutfitCollage garments={c.garments} aspect={ASK_ASPECT} style={styles.tileLook} />
          <View style={styles.plus}>
            <Ionicons name="add" size={18} color={colors.text} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  lookCard: { padding: spacing.md, gap: spacing.md, borderRadius: radius.xl },
  single: { height: 260, borderRadius: radius.lg, backgroundColor: tones.today.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  collage: { height: '100%', width: 'auto', backgroundColor: 'transparent' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { width: '48%' },
  tileLook: { borderRadius: radius.lg, backgroundColor: tones.today.bg },
  tileLetter: { position: 'absolute', top: spacing.sm, left: spacing.sm },
  tileClose: { position: 'absolute', top: 0, right: 0 },
  plus: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, width: 28, height: 28, borderRadius: radius.pill, backgroundColor: colors.bg, borderWidth: stroke.thin, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center' },
  questionCard: { padding: spacing.lg, gap: spacing.sm, borderRadius: radius.xl },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  footer: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  flush: { marginHorizontal: 0 },
});
