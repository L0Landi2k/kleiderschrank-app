import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tick } from '@/components/studio/haptics';
import { Button, Chip, IconButton, Notice, Screen, TextLink, Txt } from '@/components/ui';
import { agoText, FRIENDS, PART_LABEL, tally, WISH_LABEL, WISHES, type Answer, type Ask } from '@/domain/friends';
import { OPTION_LETTERS } from '@/domain/polls';
import { hasOffensiveWords } from '@/domain/wordFilter';
import { t } from '@/i18n';
import { answerAsk, errorText, markSeen, undoAnswer, useFriends } from '@/services/friends';
import { useFriendsStore } from '@/store/friends';
import { colors, MAX_CONTENT_WIDTH, opacity, radius, shadow, spacing, stroke, tones, type as typo } from '@/theme';

import { MoreSheet, type MoreTarget } from './MoreSheet';
import { useNameGate } from './NameSheet';
import { AskLook, Letter, Person, quoted, TallyBadges, toneOf } from './shared';

const DOUBLE_TAP_MS = 320;

/**
 * Fremdes Outfit bewerten. Ein Tipp genügt und ist sofort verschickt („Rückgängig“ holt es zurück); Teil, Grund und
 * Nachricht sind freiwillig. Bewertet wird das Outfit, nie die Person.
 */
export function AskAnswerView({ ask }: { ask: Ask }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { groups } = useFriends();
  const { gate, sheet } = useNameGate();
  const hintSeen = useFriendsStore((s) => s.heartHintSeen);
  const [more, setMore] = useState<MoreTarget | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  // Sofort zeigen, was getippt wurde; der Server bestätigt gleich darauf.
  const [pending, setPending] = useState<Answer | null>(null);
  const [message, setMessage] = useState(ask.myAnswer?.message ?? '');
  const mine = pending ?? ask.myAnswer;
  const [part, setPart] = useState<number | undefined>(mine?.kind === 'change' ? mine.part : undefined);
  const [wish, setWish] = useState(mine?.kind === 'change' ? mine.wish : undefined);

  useEffect(() => {
    markSeen(ask);
    // Nur beim Öffnen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask.id]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/friends' as never));
  const single = ask.options.length === 1;
  const over = !!ask.worn;
  const group = groups.find((g) => ask.groupIds.includes(g.id));
  const rude = hasOffensiveWords(message);

  // Großes Herz über dem Outfit.
  const still = useReducedMotion();
  const pop = useSharedValue(0);
  const popStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, pop.get()), transform: [{ scale: 0.6 + pop.get() * 0.4 }] }));

  const submit = (answer: Answer) =>
    gate(() => {
      void (async () => {
        const clean = message.trim() && !rude ? { ...answer, message: message.trim() } : answer;
        setPending(clean);
        setBusy(true);
        setError(undefined);
        tick(answer.kind === 'heart' ? 'medium' : 'light');
        if (answer.kind === 'heart' && !still) pop.set(withSequence(withSpring(1, { duration: 350 }), withDelay(350, withTiming(0, { duration: 250 }))));
        try {
          await answerAsk(ask.id, clean);
        } catch (e) {
          setError(errorText(e));
        }
        setPending(null);
        setBusy(false);
      })();
    });

  const heart = () => {
    useFriendsStore.setState({ heartHintSeen: true });
    if (mine?.kind !== 'heart') submit({ kind: 'heart' });
  };
  const lastTap = useRef(0);
  const tap = () => {
    const now = Date.now();
    const double = now - lastTap.current < DOUBLE_TAP_MS;
    lastTap.current = double ? 0 : now;
    if (double) heart();
  };

  const undo = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await undoAnswer(ask.id);
      setPart(undefined);
      setWish(undefined);
      setMessage('');
    } catch (e) {
      setError(errorText(e));
    }
    setBusy(false);
  };

  const tipping = single && mine?.kind === 'change' && !over;
  const changed = tipping && (part !== mine.part || wish !== mine.wish);
  const messageChanged = !!mine && message.trim() !== (mine.message ?? '');
  const finish = async () => {
    if (!mine || (!changed && !messageChanged)) return close();
    const base: Answer = mine.kind === 'change' ? { kind: 'change', ...(part === undefined ? {} : { part }), ...(wish ? { wish } : {}) } : mine.kind === 'pick' ? { kind: 'pick', option: mine.option } : { kind: 'heart' };
    setBusy(true);
    setError(undefined);
    try {
      await answerAsk(ask.id, message.trim() ? { ...base, message: message.trim() } : base);
      close();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const name = ask.from.name;
  return (
    <Screen background={toneOf(ask.from.userId).bg}>
      <View style={styles.top}>
        <Person id={ask.from.userId} name={name} style={styles.topPerson} />
        <View style={{ flex: 1 }}>
          <Txt variant="title" numberOfLines={1}>
            {name}
          </Txt>
          <Txt variant="small" muted numberOfLines={1}>
            {group ? t('{when} in {group}', { when: agoText(ask.createdAt), group: group.name }) : agoText(ask.createdAt)}
          </Txt>
        </View>
        <IconButton testID="ask-more" icon="ellipsis-horizontal" floating label={t('Melden, blockieren, ausblenden')} onPress={() => setMore({ ask })} />
        <IconButton testID="ask-close" icon="close" floating label={t('Schließen')} onPress={close} />
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
        {single ? (
          <View style={styles.stage}>
            {tipping ? (
              <AskLook ask={ask} background="transparent" style={styles.flex} picked={part} onPart={(p) => setPart(part === p ? undefined : p)} />
            ) : (
              <Pressable testID="ask-look" style={styles.flex} onPress={over ? undefined : tap} accessibilityHint={over ? undefined : t('Doppelt tippen für ein Herz')}>
                <AskLook ask={ask} background="transparent" style={styles.flex} />
              </Pressable>
            )}
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pop, popStyle]}>
              <Ionicons name="heart" size={132} color={colors.love} />
            </Animated.View>
            {!mine && !over && !hintSeen ? (
              <View pointerEvents="none" style={styles.hint}>
                <Txt variant="small" style={{ color: colors.onAccent, fontWeight: '600' }}>
                  {t('Doppelt tippen für ein Herz')}
                </Txt>
              </View>
            ) : null}
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.options}>
            {/* Zwei Outfits untereinander, drei und vier als Raster: immer so groß, wie der Platz hergibt. */}
            {optionRows(ask.options.length).map((row) => (
              <View key={row[0]} style={styles.optionRow}>
                {row.map((i) => {
                  const on = mine?.kind === 'pick' && mine.option === i;
                  return (
                    <Pressable
                      key={i}
                      testID={`ask-option-${i}`}
                      disabled={busy || over}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: on }}
                      accessibilityLabel={t('Outfit {letter}', { letter: OPTION_LETTERS[i] })}
                      onPress={() => submit({ kind: 'pick', option: i })}
                      style={({ pressed }) => [styles.option, on && styles.optionOn, pressed && { opacity: opacity.pressed }]}>
                      <AskLook ask={ask} option={i} background={colors.bg} style={styles.optionLook} />
                      <Letter n={i} on={on} style={styles.optionLetter} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
        )}

        <View style={styles.panel}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.panelBody, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}>
            {mine ? (
              <View style={styles.sent}>
                <Ionicons name={mine.kind === 'heart' ? 'heart' : 'checkmark-circle'} size={24} color={mine.kind === 'heart' ? colors.love : colors.like} />
                <Txt variant="headline" style={{ flex: 1 }} numberOfLines={2} testID="ask-sent">
                  {error ? t('Nicht verschickt') : mine.kind === 'pick' ? t('{letter} ist dein Favorit', { letter: OPTION_LETTERS[mine.option] }) : t('Ist verschickt')}
                </Txt>
                {over ? null : <TextLink testID="ask-undo" label={t('Rückgängig')} disabled={busy} onPress={() => void undo()} />}
              </View>
            ) : (
              <Txt variant="headline" testID="ask-question">
                {quoted(ask.question)}
              </Txt>
            )}
            {over ? (
              <Notice tone="success" icon="shirt-outline" style={styles.flush} text={ask.worn === 'changed' ? t('{name} trägt es mit einem Tipp von euch.', { name }) : t('{name} trägt dieses Outfit.', { name })} />
            ) : null}
            {!mine && !over ? (
              single ? (
                <View style={styles.choices}>
                  <Choice testID="ask-heart" icon="heart" label={t('Gefällt mir')} love disabled={busy} onPress={heart} />
                  <Choice testID="ask-change" icon="bulb-outline" label={t('Lieber anders')} disabled={busy} onPress={() => submit({ kind: 'change' })} />
                </View>
              ) : (
                <Txt muted>{t('Tippe auf das Outfit, das dir am besten gefällt.')}</Txt>
              )
            ) : null}
            {tipping ? (
              <>
                <Txt variant="small" muted>
                  {part === undefined ? (ask.view === 'collage' ? t('Magst du einen Tipp geben? Tippe oben auf ein Teil.') : t('Magst du einen Tipp geben?')) : t('Dein Tipp: {part}', { part: PART_LABEL[ask.options[0].parts[part].category] })}
                </Txt>
                {ask.view === 'collage' ? null : (
                  <View style={styles.chips}>
                    {ask.options[0].parts.map((p, i) => (
                      <Chip key={i} testID={`ask-part-chip-${i}`} label={PART_LABEL[p.category]} selected={part === i} onPress={() => setPart(part === i ? undefined : i)} />
                    ))}
                  </View>
                )}
                <View style={styles.chips}>
                  {WISHES.map((w) => (
                    <Chip key={w} testID={`ask-wish-${w}`} label={WISH_LABEL[w]} selected={wish === w} onPress={() => setWish(wish === w ? undefined : w)} />
                  ))}
                </View>
              </>
            ) : null}
            {mine && !over ? (
              <>
                <TextInput
                  testID="ask-message"
                  accessibilityLabel={t('Kurze Nachricht an {name}', { name })}
                  placeholder={t('Kurze Nachricht an {name} …', { name })}
                  placeholderTextColor={colors.textMuted}
                  value={message}
                  onChangeText={setMessage}
                  maxLength={FRIENDS.maxMessage}
                  returnKeyType="send"
                  onSubmitEditing={() => (rude ? undefined : void finish())}
                  style={styles.input}
                />
                {rude ? (
                  <Txt variant="small" style={{ color: colors.dislike }}>
                    {t('Bitte formuliere das freundlicher.')}
                  </Txt>
                ) : null}
                <Button testID="ask-finish" label={changed || messageChanged ? (changed ? t('Tipp dazugeben') : t('Nachricht schicken')) : t('Fertig')} disabled={rude} loading={busy && !pending} onPress={() => void finish()} />
              </>
            ) : null}
            {over ? <Button testID="ask-finish" label={t('Fertig')} onPress={close} /> : null}
            {mine && group && ask.answers.length > 1 ? (
              <View style={styles.groupSum}>
                <Txt variant="small" muted style={{ flex: 1 }}>
                  {t('Bisher in {group}', { group: group.name })}
                </Txt>
                <TallyBadges sum={tally(ask.answers, ask.options.length)} plain />
              </View>
            ) : null}
            {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
      {sheet}
      <MoreSheet target={more} onClose={() => setMore(null)} onGone={close} />
    </Screen>
  );
}

const optionRows = (n: number): number[][] => (n === 2 ? [[0], [1]] : n === 3 ? [[0, 1], [2]] : [[0, 1], [2, 3]]);

function Choice({ icon, label, love, disabled, onPress, testID }: { icon: 'heart' | 'bulb-outline'; label: string; love?: boolean; disabled?: boolean; onPress: () => void; testID: string }) {
  const color = love ? colors.love : colors.text;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.choice, { backgroundColor: love ? colors.loveBg : colors.surface }, pressed && { opacity: opacity.pressed }]}>
      <Ionicons name={icon} size={26} color={color} />
      <Txt variant="button" style={{ color }} center>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  topPerson: { backgroundColor: colors.bg },
  stage: { flex: 1, minHeight: 200 },
  pop: { alignItems: 'center', justifyContent: 'center' },
  hint: { position: 'absolute', bottom: spacing.lg, alignSelf: 'center', backgroundColor: tones.tryOn.ink, borderRadius: radius.pill, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  options: { flexGrow: 1, gap: spacing.md, padding: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  optionRow: { flex: 1, minHeight: 190, flexDirection: 'row', gap: spacing.md },
  option: { flex: 1, borderRadius: radius.xl, borderWidth: stroke.thick, borderColor: 'transparent', overflow: 'hidden' },
  optionOn: { borderColor: colors.accent },
  optionLook: { ...StyleSheet.absoluteFill, borderRadius: radius.lg },
  optionLetter: { position: 'absolute', top: spacing.sm, left: spacing.sm, ...shadow.sm },
  panel: { backgroundColor: colors.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, maxHeight: '64%', width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  panelBody: { padding: spacing.xl, gap: spacing.md },
  sent: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  choices: { flexDirection: 'row', gap: spacing.md },
  choice: { flex: 1, minHeight: 80, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  input: { ...typo.body, minHeight: 50, borderRadius: radius.pill, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  groupSum: { flexDirection: 'row', alignItems: 'center', minHeight: 32 },
  flush: { marginHorizontal: 0 },
});
