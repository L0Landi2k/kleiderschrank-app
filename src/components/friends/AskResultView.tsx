import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { localToday } from '@/components/family/shared';
import { shareText } from '@/components/share/shareText';
import { Button, Card, IconButton, Notice, Screen, TextLink, ToggleRow, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { askShareText, leftText, tally, tipText, type Ask, type AskAnswer, type Wish, type WornState } from '@/domain/friends';
import { outfitKey } from '@/domain/outfitEngine';
import { OPTION_LETTERS } from '@/domain/polls';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { askLink, enablePush, errorText, markSeen, tellWorn, useFriends, withdrawAsk } from '@/services/friends';
import { remindersAvailable } from '@/services/reminders';
import { useFriendsStore } from '@/store/friends';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing, tones } from '@/theme';

import { MoreSheet, type MoreTarget } from './MoreSheet';
import { AskLooks, FriendsBar, Group, pageContent, Person, quoted, Row, TallyBadges } from './shared';
import { SwapSheet, type SwapTarget } from './SwapSheet';

/** Eigene Frage: wer hat was geantwortet, Tipps gleich umsetzen, „Heute tragen“. */
export function AskResultView({ ask, sent }: { ask: Ask; sent?: string }) {
  const router = useRouter();
  const { groups, push } = useFriends();
  const allGarments = useWardrobe((s) => s.garments);
  const wearLog = useWardrobe((s) => s.wearLog);
  const logWear = useWardrobe((s) => s.logWear);
  const pushAsked = useFriendsStore((s) => s.pushAsked);
  const tell = useFriendsStore((s) => s.tellFriends);
  const [swap, setSwap] = useState<SwapTarget | null>(null);
  const [more, setMore] = useState<MoreTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [copied, setCopied] = useState(false);

  useEffect(() => markSeen(ask), [ask]);

  const sum = tally(ask.answers, ask.options.length);
  const multi = ask.options.length > 1;
  // Bei mehreren Outfits zählt der Favorit; bei Gleichstand das erste.
  const best = multi ? sum.picks.indexOf(Math.max(...sum.picks)) : 0;
  const byId = new Map(allGarments.map((g) => [g.id, g]));
  const outfit = ask.options[best].parts.map((p) => (p.garmentId ? byId.get(p.garmentId) : undefined));
  const complete = outfit.every((g): g is Garment => !!g && !g.archivedAt);
  const today = localToday();
  const ids = outfit.flatMap((g) => g?.id ?? []);
  const worn = !!ask.worn || wearLog.some((w) => w.date === today && outfitKey(w.garmentIds) === outfitKey(ids));

  // Alle, die gefragt sind (direkt und über Gruppen, jede Person einmal), ohne die, die schon geantwortet haben.
  const asked = new Map(ask.to.map((p) => [p.userId, p.name]));
  for (const g of groups) if (ask.groupIds.includes(g.id)) for (const m of g.members) if (!m.pending && !m.me) asked.set(m.userId, m.name);
  const answered = new Set(ask.answers.map((a) => a.userId));
  const waiting = [...asked].filter(([id]) => !answered.has(id));
  const fromFriends = ask.answers.some((a) => a.userId);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const wear = (garmentIds: string[], state: WornState) => {
    logWear({ garmentIds });
    if (tell && fromFriends) void run(() => tellWorn(ask.id, state));
  };
  const shareLink = () =>
    run(async () => {
      const how = await shareText(askShareText(ask.question, ask.link ?? (await askLink(ask.id))));
      setCopied(how === 'copied');
    });
  const withdraw = async () => {
    if (!(await confirmAction(t('Frage zurückziehen?'), t('Outfit und Antworten werden sofort überall gelöscht.'), t('Zurückziehen')))) return;
    await run(async () => {
      await withdrawAsk(ask.id);
      if (router.canGoBack()) router.back();
      else router.replace('/friends' as never);
    });
  };

  const status = !sum.total
    ? asked.size
      ? t('Noch keine Antwort')
      : t('Per Link gefragt, noch keine Antwort')
    : asked.size && !waiting.length
      ? tp(asked.size, '{count} von {count} hat geantwortet', 'Alle {count} haben geantwortet')
      : asked.size
        ? t('{done} von {all} haben geantwortet', { done: asked.size - waiting.length, all: asked.size })
        : tp(sum.total, '{count} Antwort', '{count} Antworten');

  return (
    <Screen background={colors.canvas} edges={['top', 'left', 'right', 'bottom']}>
      <FriendsBar title={t('Dein Outfit')} testID="ask" right={<View style={styles.barLink}><Button testID="ask-withdraw" small variant="secondary" label={t('Zurückziehen')} onPress={() => void withdraw()} /></View>} />
      <KeyboardScroll
        testID="ask-result"
        contentContainerStyle={pageContent}
        footer={
          <View style={styles.footer}>
            {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
            {sum.total && complete ? (
              <>
                {fromFriends && !worn ? <ToggleRow testID="ask-tell" label={t('Freunden Bescheid sagen')} hint={t('Sie sehen, dass du es heute trägst')} value={tell} onChange={(v) => useFriendsStore.setState({ tellFriends: v })} /> : null}
                <Button
                  testID="ask-wear"
                  label={worn ? t('Getragen') : multi ? t('Outfit {letter} heute tragen', { letter: OPTION_LETTERS[best] }) : t('Heute tragen')}
                  icon={worn ? 'checkmark-circle' : undefined}
                  variant={worn ? 'secondary' : 'primary'}
                  disabled={worn}
                  onPress={() => wear(ids, 'same')}
                />
              </>
            ) : (
              <Button testID="ask-more-link" variant="outline" icon="link-outline" loading={busy} label={copied ? t('Link kopiert') : ask.link ? t('Link noch einmal teilen') : t('Auch per Link fragen')} onPress={() => void shareLink()} />
            )}
          </View>
        }>
        {sent && !sum.total ? <Notice tone="success" icon="checkmark-circle-outline" style={styles.flush} text={sent === 'link' ? t('Dein Link ist bereit. Antworten siehst du hier und auf „Heute“.') : t('Ist verschickt. Antworten siehst du hier und auf „Heute“.')} /> : null}
        <Card style={styles.card}>
          <AskLooks ask={ask} height={270} background={tones.today.bg} />
          <Txt variant="headline">{quoted(ask.question)}</Txt>
          <View style={styles.status}>
            <View style={{ flex: 1 }}>
              <Txt variant="button" testID="ask-status">
                {status}
              </Txt>
              <Txt variant="caption">{leftText(ask.expiresAt)}</Txt>
            </View>
            <TallyBadges sum={sum} />
          </View>
        </Card>

        {ask.answers.length || waiting.length ? (
          <Group testID="ask-answers">
            {[...ask.answers].reverse().map((a, i) => (
              <AnswerRow key={a.id} ask={ask} answer={a} first={i === 0} garments={outfit} onSwap={worn ? undefined : setSwap} onMore={() => setMore({ ask, answer: a })} />
            ))}
            {waiting.map(([id, name], i) => (
              <Row key={id} first={i === 0 && !ask.answers.length} lead={<Person id={id} name={name} />} title={name} text={t('Noch keine Antwort')} right={<Ionicons name="time-outline" size={20} color={colors.textFaint} />} />
            ))}
          </Group>
        ) : null}

        {push && !pushAsked && !sum.total && remindersAvailable() ? (
          <View style={styles.push} testID="ask-push">
            <Ionicons name="notifications-outline" size={24} color={tones.today.ink} />
            <View style={{ flex: 1 }}>
              <Txt variant="button">{t('Mitteilung bei Antwort?')}</Txt>
              <Txt variant="small">{t('Nur für Fragen und Antworten, keine Werbung.')}</Txt>
            </View>
            <Button testID="ask-push-yes" small label={t('Ja, gern')} onPress={() => void enablePush()} />
          </View>
        ) : null}
      </KeyboardScroll>
      <SwapSheet
        target={swap}
        onClose={() => setSwap(null)}
        onWear={(garmentIds) => {
          setSwap(null);
          wear(garmentIds, 'changed');
        }}
      />
      <MoreSheet target={more} onClose={() => setMore(null)} />
    </Screen>
  );
}

function AnswerRow({ ask, answer: a, first, garments, onSwap, onMore }: { ask: Ask; answer: AskAnswer; first: boolean; garments: (Garment | undefined)[]; onSwap?: (target: SwapTarget) => void; onMore: () => void }) {
  const name = a.name || t('Jemand über den Link');
  const tip = tipText(a.answer, ask.options[0].parts);
  const part = a.answer.kind === 'change' ? a.answer.part : undefined;
  const wish: Wish | undefined = a.answer.kind === 'change' ? a.answer.wish : undefined;
  const old = part === undefined ? undefined : garments[part];
  const what = a.answer.kind === 'heart' ? t('Gefällt mir') : a.answer.kind === 'change' ? t('Lieber anders') : t('Outfit {letter}', { letter: OPTION_LETTERS[a.answer.option] });
  const lines = [tip, a.answer.message].filter(Boolean).join('. ');
  return (
    <Row
      first={first}
      testID={`answer-${a.id}`}
      lead={<Person id={a.userId ?? a.id} name={name} />}
      title={
        <View style={styles.nameRow} accessible accessibilityLabel={`${name}: ${what}`}>
          <Txt variant="button" numberOfLines={1} style={{ flexShrink: 1 }}>
            {name}
          </Txt>
          {a.answer.kind === 'pick' ? <Txt variant="button">{OPTION_LETTERS[a.answer.option]}</Txt> : <Ionicons name={a.answer.kind === 'heart' ? 'heart' : 'bulb-outline'} size={18} color={a.answer.kind === 'heart' ? colors.love : colors.text} />}
        </View>
      }
      text={
        <>
          {lines || a.answer.kind === 'change' ? <Txt>{lines || t('Lieber anders')}</Txt> : null}
          {old && onSwap ? <Button testID={`answer-swap-${a.id}`} small variant="secondary" icon="swap-horizontal" label={t('Alternativen zeigen')} onPress={() => onSwap({ garments: garments.filter((g): g is Garment => !!g), old, wish, from: name })} style={styles.swap} /> : null}
        </>
      }
      right={a.userId || a.answer.message || a.name ? <IconButton testID={`answer-more-${a.id}`} icon="ellipsis-horizontal" size={18} color={colors.textMuted} label={t('Antwort melden oder blockieren')} onPress={onMore} /> : null}
    />
  );
}

const styles = StyleSheet.create({
  barLink: { paddingHorizontal: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  card: { padding: spacing.md, gap: spacing.md, borderRadius: radius.xl },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swap: { alignSelf: 'flex-start', marginTop: spacing.xs },
  push: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: tones.today.bg },
  flush: { marginHorizontal: 0 },
});
