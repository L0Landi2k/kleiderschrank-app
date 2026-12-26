import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';

import { localToday } from '@/components/family/shared';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { Button, EmptyState, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { ageLabel } from '@/domain/children';
import { leftText, namesText, openForMe, tally, type Ask, type Friend, type FriendsOverview } from '@/domain/friends';
import { t, tp } from '@/i18n';
import { useChildren, useFamilyInfo } from '@/services/family';
import { answerRequest, dropOutbox, errorText, joinGroup, leaveGroup, refreshFriends, removeFriend, blockPerson, unblockPerson, useFreshFriends } from '@/services/friends';
import { useTrackSeen } from '@/services/metrics';
import { useHousehold, useHouseholdAvailable } from '@/services/household';
import { useFriendsStore, type OutboxAsk } from '@/store/friends';
import { useWardrobe } from '@/store/wardrobe';
import { colors, opacity, radius, sizes, spacing, tones } from '@/theme';

import { openAskFriends } from './looks';
import { useNameGate } from './NameSheet';
import { AskLook, BottomSheet, Dot, FriendsBar, Group, GroupCircles, pageContent, Person, quoted, Row, Segments, TallyBadges, ToneIcon } from './shared';

type Tab = 'asks' | 'people';

const openAsk = (router: ReturnType<typeof useRouter>, id: string) => router.push({ pathname: '/friends/ask/[id]', params: { id } } as never);

/** „Freunde & Familie“: Fragen und Personen an einem Ort. */
export function FriendsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const o = useFreshFriends();
  const loading = useFriendsStore((s) => s.loading);
  const outbox = useFriendsStore((s) => s.outbox);
  const [tab, setTab] = useState<Tab>(params.tab === 'people' ? 'people' : 'asks');
  useEffect(() => {
    if (params.tab === 'people') setTab('people');
  }, [params.tab]);
  const { gate, sheet } = useNameGate();
  useTrackSeen('friends_open', undefined, o.enabled);

  if (!o.enabled) {
    return (
      <Screen background={colors.canvas}>
        <FriendsBar title={t('Freunde & Familie')} testID="friends" fallback="/profile" />
        <EmptyState icon="people-outline" title={t('Noch nicht verfügbar')} text={t('Outfits an Freunde schicken kommt bald.')} />
      </Screen>
    );
  }

  const alone = !o.friends.length && !o.groups.length && !o.requests.length;
  const nothing = !o.asks.length && !outbox.length;
  const invite = () => router.push('/friends/invite' as never);
  return (
    <Screen background={colors.canvas}>
      <FriendsBar title={t('Freunde & Familie')} testID="friends" fallback="/profile" right={<IconButton testID="friends-add" icon="person-add-outline" label={t('Einladen')} onPress={invite} />} />
      <KeyboardScroll testID="friends-scroll" contentContainerStyle={pageContent} refreshControl={<RefreshControl refreshing={loading && !!o.profile} onRefresh={() => void refreshFriends()} />}>
        {alone && nothing ? (
          <>
            <Welcome onInvite={invite} />
            <Family />
          </>
        ) : (
          <>
            <Segments
              testID="friends-tab"
              value={tab}
              onChange={setTab}
              items={[
                { id: 'asks', label: t('Fragen') },
                { id: 'people', label: t('Personen') },
              ]}
            />
            {tab === 'asks' ? <Asks o={o} outbox={outbox} /> : <People o={o} gate={gate} onInvite={invite} />}
          </>
        )}
      </KeyboardScroll>
      {sheet}
    </Screen>
  );
}

/** Noch niemand da: Nutzen in einem Satz, zwei klare Wege. */
function Welcome({ onInvite }: { onInvite: () => void }) {
  const router = useRouter();
  return (
    <View style={styles.welcome} testID="friends-welcome">
      <View style={styles.welcomeIcon}>
        <Ionicons name="people-outline" size={44} color={tones.style.ink} />
      </View>
      <Txt variant="headline" center>
        {t('Vier Augen sehen mehr')}
      </Txt>
      <Txt muted center>
        {t('Frag Freunde, bevor du dich entscheidest. Sie sehen nur, was du ihnen schickst.')}
      </Txt>
      <Button testID="friends-first-ask" icon="paper-plane-outline" label={t('Outfit per Link schicken')} onPress={() => openAskFriends()} style={styles.wide} />
      <Button testID="friends-first-invite" variant="outline" icon="person-add-outline" label={t('Freunde einladen')} onPress={onInvite} style={styles.wide} />
      <Button testID="friends-have-code" variant="ghost" icon="keypad-outline" label={t('Ich habe einen Einladungscode')} onPress={() => router.push('/friends/join' as never)} />
    </View>
  );
}

// ── Fragen ──────────────────────────────────────────────────────────────────────

function Asks({ o, outbox }: { o: FriendsOverview; outbox: OutboxAsk[] }) {
  const router = useRouter();
  const open = openForMe(o.asks);
  const mine = o.asks.filter((a) => a.mine);
  const done = o.asks.filter((a) => !a.mine && !open.includes(a));
  const groupName = (a: Ask) => o.groups.find((g) => a.groupIds.includes(g.id))?.name;
  const thumb = (a: Ask) => <AskLook ask={a} style={styles.thumb} />;
  const from = (a: Ask) => {
    const group = groupName(a);
    return group ? t('{name} in {group}', { name: a.from.name, group }) : t('{name}, {left}', { name: a.from.name, left: leftText(a.expiresAt) });
  };
  const askedText = (a: Ask) => {
    if (a.unread) return tp(a.unread, 'Eine neue Antwort', '{count} neue Antworten');
    if (a.answers.length) return leftText(a.expiresAt);
    return a.to.length || a.groupIds.length ? t('Noch keine Antwort') : t('Per Link, noch keine Antwort');
  };
  const title = (question: string) => (
    <Txt variant="button" numberOfLines={2}>
      {quoted(question)}
    </Txt>
  );
  return (
    <>
      {open.length ? (
        <Group title={t('Wartet auf deine Antwort')} testID="friends-open">
          {open.map((a, i) => (
            <Row key={a.id} first={i === 0} testID={`ask-open-${i}`} lead={thumb(a)} title={title(a.question)} text={from(a)} label={t('{name} fragt: {question}. Antworten', { name: a.from.name, question: a.question })} right={<View style={styles.pill}><Txt variant="small" style={styles.pillText}>{t('Antworten')}</Txt></View>} onPress={() => openAsk(router, a.id)} />
          ))}
        </Group>
      ) : null}
      {outbox.length ? <Outbox items={outbox} /> : null}
      {mine.length ? (
        <Group title={t('Von dir gefragt')} testID="friends-mine">
          {mine.map((a, i) => (
            <Row key={a.id} first={i === 0} testID={`ask-mine-${i}`} lead={thumb(a)} title={title(a.question)} text={askedText(a)} right={<View style={styles.right}>{a.answers.length ? <TallyBadges sum={tally(a.answers, a.options.length)} plain /> : <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />}{a.unread ? <Dot /> : null}</View>} onPress={() => openAsk(router, a.id)} />
          ))}
        </Group>
      ) : null}
      {done.length ? (
        <Group title={t('Beantwortet')}>
          {done.map((a, i) => (
            <Row key={a.id} first={i === 0} testID={`ask-done-${i}`} lead={thumb(a)} title={title(a.question)} text={a.worn ? (a.worn === 'changed' ? t('{name} trägt es mit einem Tipp von euch.', { name: a.from.name }) : t('{name} trägt dieses Outfit.', { name: a.from.name })) : from(a)} onPress={() => openAsk(router, a.id)} />
          ))}
        </Group>
      ) : null}
      {!open.length && !mine.length && !done.length && !outbox.length ? (
        <EmptyState icon="chatbubble-ellipses-outline" title={t('Gerade keine Fragen')} text={t('Schick ein Outfit an deine Freunde und sieh, was sie sagen.')} />
      ) : null}
      <Button testID="friends-ask" icon="paper-plane-outline" label={t('Outfit schicken')} variant={open.length ? 'outline' : 'primary'} onPress={() => openAskFriends()} />
      <Txt variant="caption" center>
        {t('Fragen und Antworten sind nach 7 Tagen gelöscht.')}
      </Txt>
    </>
  );
}

/** Ohne Internet Verschicktes: geht von selbst raus, lässt sich aber verwerfen. */
function Outbox({ items }: { items: OutboxAsk[] }) {
  const garments = useWardrobe((s) => s.garments);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const drop = async (id: string) => {
    if (await confirmAction(t('Frage verwerfen?'), t('Sie wurde noch nicht verschickt.'), t('Verwerfen'))) dropOutbox(id);
  };
  return (
    <Group title={t('Noch nicht verschickt')} testID="friends-outbox">
      {items.map((o, i) => (
        <Row
          key={o.id}
          first={i === 0}
          lead={<OutfitCollage garments={(o.looks[0]?.garmentIds ?? []).flatMap((id) => byId.get(id) ?? [])} aspect={null} layoutAspect={0.8} style={styles.thumb} />}
          title={quoted(o.question)}
          text={o.error ?? t('Wartet auf Internet')}
          right={<IconButton testID={`outbox-drop-${i}`} icon="close" size={20} label={t('Verwerfen')} onPress={() => void drop(o.id)} />}
        />
      ))}
    </Group>
  );
}

// ── Personen ────────────────────────────────────────────────────────────────────

function People({ o, gate, onInvite }: { o: FriendsOverview; gate: (next: () => void) => void; onInvite: () => void }) {
  const router = useRouter();
  const { sheet, edit } = useNameGate();
  const household = useHousehold();
  const kids = useChildren();
  const [person, setPerson] = useState<Friend | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | undefined>();
  const run = (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setError(undefined);
    void fn()
      .catch((e) => setError(errorText(e)))
      .finally(() => setBusy(null));
  };
  const invited = o.groups.filter((g) => g.invited);
  const joined = o.groups.filter((g) => !g.invited);
  const friends = o.friends.filter((f) => !f.partner);
  const news = (groupId: string) => openForMe(o.asks).find((a) => a.groupIds.includes(groupId));
  // Text über die ganze Breite, Knöpfe darunter: Bei Gruppen steht hier, wer später was sieht.
  const answer = (key: string, text: string, accept: () => Promise<unknown>, decline: () => Promise<unknown>) => (
    <View style={styles.request}>
      <Txt variant="small" muted>
        {text}
      </Txt>
      <View style={styles.decide}>
        <Button testID={`${key}-accept`} small label={t('Annehmen')} loading={busy === key} onPress={() => gate(() => run(key, accept))} />
        <Button testID={`${key}-decline`} small variant="secondary" label={t('Ablehnen')} disabled={busy === key} onPress={() => run(key, decline)} />
      </View>
    </View>
  );
  const family = !!household?.partner || kids.length > 0;
  return (
    <>
      {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
      {o.requests.length || invited.length ? (
        <Group testID="friends-requests">
          {o.requests.map((r, i) => (
            <Row key={r.userId} first={i === 0} lead={<Person id={r.userId} name={r.name} />} title={r.name} text={answer(`request-${i}`, t('möchte sich verbinden'), () => answerRequest(r.userId, true), () => answerRequest(r.userId, false))} />
          ))}
          {invited.map((g, i) => (
            <Row
              key={g.id}
              first={i === 0 && !o.requests.length}
              lead={<GroupCircles members={g.members} />}
              title={g.name}
              text={answer(`group-invite-${i}`, g.invitedBy ? t('{name} lädt dich in die Gruppe ein. Alle sehen dort alle Outfits.', { name: g.invitedBy }) : t('Einladung in eine Gruppe'), () => joinGroup(g.id), () => leaveGroup(g.id))}
            />
          ))}
        </Group>
      ) : null}
      {family ? <Family /> : null}
      <Group title={t('Freunde')}>
        {friends.length || o.openInvites ? (
          <View style={styles.bubbles}>
            {friends.map((f, i) => (
              <Pressable key={f.userId} testID={`friend-${i}`} accessibilityRole="button" accessibilityLabel={f.name} onPress={() => setPerson(f)} style={({ pressed }) => [styles.bubble, pressed && { opacity: opacity.pressed }]}>
                <Person id={f.userId} name={f.name} size={60} />
                <Txt variant="small" numberOfLines={1}>
                  {f.name}
                </Txt>
              </Pressable>
            ))}
            {o.openInvites ? (
              <Pressable testID="friends-pending" accessibilityRole="button" onPress={onInvite} style={({ pressed }) => [styles.bubble, pressed && { opacity: opacity.pressed }]}>
                <View style={styles.pendingCircle}>
                  <Ionicons name="time-outline" size={24} color={colors.textMuted} />
                </View>
                <Txt variant="small" muted numberOfLines={1}>
                  {o.openInvites > 1 ? t('{count} eingeladen', { count: o.openInvites }) : t('Eingeladen')}
                </Txt>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <Row first={!friends.length && !o.openInvites} testID="friends-invite" lead={<ToneIcon icon="person-add-outline" />} title={t('Einladen')} text={t('Per Link oder QR-Code')} onPress={onInvite} />
        <Row testID="friends-code" lead={<ToneIcon icon="keypad-outline" />} title={t('Code eingeben')} text={t('Du wurdest eingeladen')} onPress={() => router.push('/friends/join' as never)} />
      </Group>
      <Group title={t('Gruppen')}>
        {joined.map((g, i) => {
          const fresh = news(g.id);
          return (
            <Row
              key={g.id}
              first={i === 0}
              testID={`group-${i}`}
              lead={<GroupCircles members={g.members} />}
              title={g.name}
              text={fresh ? t('{name} hat ein Outfit geschickt', { name: fresh.from.name }) : namesText(g.members.filter((m) => !m.me).map((m) => m.name))}
              right={fresh ? <Dot /> : undefined}
              onPress={() => router.push({ pathname: '/friends/group/[id]', params: { id: g.id } } as never)}
            />
          );
        })}
        <Row first={!joined.length} testID="friends-group-new" lead={<ToneIcon icon="add" />} title={t('Neue Gruppe')} text={t('Zum Beispiel für Familie oder Büro')} onPress={() => router.push('/friends/group/edit' as never)} />
      </Group>
      {family ? null : <Family />}
      {o.blocked.length ? (
        <Group title={t('Blockiert')}>
          {o.blocked.map((b, i) => (
            <Row key={b.userId} first={i === 0} lead={<Person id={b.userId} name={b.name} faded />} title={b.name} right={<TextLink testID={`unblock-${i}`} label={t('Aufheben')} disabled={busy === b.userId} onPress={() => run(b.userId, () => unblockPerson(b.userId))} />} />
          ))}
        </Group>
      ) : null}
      {o.profile ? (
        <Group>
          <Row first testID="friends-me" lead={<Person id="me" name={o.profile.name} />} title={t('Du bist „{name}“', { name: o.profile.name })} text={t('So sehen dich deine Freunde')} onPress={edit} />
        </Group>
      ) : null}
      {sheet}
      <PersonSheet person={person} onClose={() => setPerson(null)} />
    </>
  );
}

function PersonSheet({ person, onClose }: { person: Friend | null; onClose: () => void }) {
  const [step, setStep] = useState<'menu' | 'remove' | 'block'>('menu');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const close = () => {
    setStep('menu');
    setError(undefined);
    onClose();
  };
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      close();
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };
  return (
    <BottomSheet visible={!!person} onClose={close} testID="friends-person">
      {person ? (
        <>
          <View style={styles.sheetHead}>
            <Person id={person.userId} name={person.name} size={56} />
            <Txt variant="headline" style={{ flex: 1 }}>
              {step === 'remove' ? t('{name} entfernen?', { name: person.name }) : step === 'block' ? t('{name} blockieren?', { name: person.name }) : person.name}
            </Txt>
          </View>
          {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
          {step === 'menu' ? (
            <View>
              <Row
                first
                testID="person-ask"
                lead={<ToneIcon icon="paper-plane-outline" tone="closet" />}
                title={t('Outfit schicken')}
                onPress={() => {
                  close();
                  openAskFriends([], { userId: person.userId });
                }}
              />
              <Row testID="person-remove" lead={<ToneIcon icon="person-remove-outline" />} title={t('Entfernen')} text={t('Ihr könnt euch jederzeit wieder verbinden')} onPress={() => setStep('remove')} />
              <Row testID="person-block" lead={<ToneIcon icon="hand-left-outline" tone="style" />} title={t('Blockieren')} text={t('Ihr seht nichts mehr voneinander')} onPress={() => setStep('block')} />
            </View>
          ) : (
            <>
              <Txt muted>
                {step === 'remove'
                  ? t('Was ihr euch direkt geschickt habt, verschwindet bei beiden. {name} bekommt keine Nachricht.', { name: person.name })
                  : t('Ihr seht nichts mehr voneinander. {name} erfährt nichts davon. Aufheben kannst du es unter „Personen“.', { name: person.name })}
              </Txt>
              <Button testID="person-confirm" variant="danger" loading={busy} label={step === 'remove' ? t('Entfernen') : t('Blockieren')} onPress={() => void run(() => (step === 'remove' ? removeFriend(person.userId) : blockPerson(person.userId)))} />
              <Button variant="ghost" label={t('Abbrechen')} onPress={close} />
            </>
          )}
        </>
      ) : null}
    </BottomSheet>
  );
}

/** Partner und Kinder: führen auf die bestehende Seite „Partner & Familie“. */
function Family() {
  const router = useRouter();
  const available = useHouseholdAvailable();
  const household = useHousehold();
  const kids = useChildren();
  const info = useFamilyInfo();
  if (!available) return null;
  const open = () => router.push('/household' as never);
  const partner = household?.partner;
  const today = localToday();
  return (
    <Group title={t('Familie')} testID="friends-family">
      <Row
        first
        testID="friends-partner"
        lead={partner ? <Person id={partner.userId} name={partner.name} /> : <ToneIcon icon="heart-outline" tone="style" />}
        title={partner ? partner.name : household ? t('Einladung offen') : t('Partner verbinden')}
        text={partner ? (household.newSuggestions ? tp(household.newSuggestions, '{count} neuer Vorschlag', '{count} neue Vorschläge') : t('Partner, Schränke verbunden')) : t('Schränke teilen, Looks abstimmen')}
        right={household?.newSuggestions ? <Dot /> : undefined}
        onPress={open}
      />
      {info ? (
        <Row
          testID="friends-kids"
          lead={<ToneIcon icon="happy-outline" />}
          title={t('Kinder')}
          text={kids.length ? kids.map((k) => `${k.name}, ${ageLabel(k.birth, today)}`).join(' · ') : t('Größen und Teile im Blick')}
          onPress={() => (kids.length === 1 ? router.push({ pathname: '/household/child/[id]', params: { id: kids[0].id } } as never) : open())}
        />
      ) : null}
    </Group>
  );
}

const styles = StyleSheet.create({
  welcome: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl },
  welcomeIcon: { width: 104, height: 104, borderRadius: radius.pill, backgroundColor: tones.style.bg, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  wide: { alignSelf: 'stretch' },
  thumb: { width: 60, height: 68, borderRadius: radius.md, padding: spacing.xs, flexGrow: 0 },
  pill: { minHeight: sizes.controlSmall, borderRadius: radius.pill, backgroundColor: colors.accent, justifyContent: 'center', paddingHorizontal: spacing.md },
  pillText: { color: colors.onAccent, fontWeight: '600' },
  right: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  request: { gap: spacing.sm, paddingTop: 2 },
  decide: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bubbles: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md, paddingVertical: spacing.md },
  bubble: { width: '25%', alignItems: 'center', gap: spacing.xs },
  pendingCircle: { width: 60, height: 60, borderRadius: radius.pill, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flush: { marginHorizontal: 0 },
});
