import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ToneIcon } from '@/components/tone';
import { Button, Chip, IconButton, Screen, Txt } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import { MAX_COLORS, MAX_WORDS, QUIZ_LOOKS, quizRounds, readPicks, type LookId, type QuizPick, type QuizSet } from '@/domain/styleQuiz';
import { STYLE_WORDS } from '@/domain/styleWords';
import { COLOR_NAMES, type ColorName, type StyleQuizAnswers } from '@/domain/types';
import { t } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, MAX_CONTENT_WIDTH, opacity, radius, spacing, tones } from '@/theme';

import { QUIZ_IMAGE_ASPECT, quizImage } from './quizImages';

/** So lange bleibt der Haken auf dem gewählten Bild stehen, bevor das nächste Paar kommt. */
const NEXT_DELAY_MS = 260;

const toggle = <T,>(list: T[], v: T, max: number): T[] =>
  list.includes(v) ? list.filter((x) => x !== v) : list.length >= max ? list : [...list, v];

type Draft = Omit<StyleQuizAnswers, 'at'>;

/**
 * Stil-Quiz (etwa eine Minute): acht Bildpaare „Was würdest du eher anziehen?“, danach das Ergebnis zum Nachbessern.
 * Ergebnis sind Startwerte im Stilprofil, damit Vorschläge ab Tag 1 passen. Alles auf dem Gerät, ohne KI.
 */
export function StyleQuizScreen() {
  const router = useRouter();
  const previous = useWardrobe((s) => s.profile.styleQuiz);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const applyStyleQuiz = useWardrobe((s) => s.applyStyleQuiz);

  const rounds = quizRounds(wardrobeType);
  const [index, setIndex] = useState(0);
  const [picks, setPicks] = useState<(QuizPick | undefined)[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/today' as never));

  const choose = (pick: QuizPick) => {
    // Während der Haken steht, zählt kein zweites Tippen (sonst überspringt ein Doppeltipp ein Paar).
    if (timer.current) return;
    const next = rounds.map((_, i) => (i === index ? pick : picks[i]));
    setPicks(next);
    timer.current = setTimeout(() => {
      timer.current = null;
      if (index + 1 < rounds.length) {
        setIndex(index + 1);
        return;
      }
      const read = readPicks(rounds, next);
      setDraft({ ...read, avoidColors: (previous?.avoidColors ?? []).filter((c) => !read.colors.includes(c)) });
    }, NEXT_DELAY_MS);
  };

  const back = () => {
    if (timer.current) return;
    if (draft) setDraft(null);
    else if (index > 0) setIndex(index - 1);
    else close();
  };

  const save = () => {
    if (!draft) return;
    applyStyleQuiz(draft);
    router.replace('/(tabs)/today' as never);
  };

  const { set, pair } = rounds[index];
  const progress = draft ? 1 : index / rounds.length;

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.topBar}>
        <IconButton testID="quiz-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        <Txt variant="label" style={styles.title} numberOfLines={1}>
          {draft ? t('Stil-Quiz') : `${index + 1} / ${rounds.length}`}
        </Txt>
        <IconButton testID="quiz-close" icon="close" size={24} label={t('Schließen')} onPress={close} style={styles.iconBtn} />
      </View>
      <View style={styles.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
        <View style={[styles.progressFill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
      </View>
      <ScrollView key={draft ? 'result' : 'pairs'} contentContainerStyle={[styles.content, !draft && styles.center]} testID="quiz-scroll">
        {draft ? (
          <Result draft={draft} onChange={setDraft} />
        ) : (
          <>
            <Question title={t('Was würdest du eher anziehen?')} hint={t('Tippe auf den Look, der sich nach dir anfühlt.')} />
            <View style={styles.pair}>
              {pair.map((id) => (
                <LookCard key={`${index}-${id}`} set={set} id={id} selected={picks[index] === id} onPress={() => choose(id)} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
      <View style={styles.footer}>
        {draft ? (
          <Button testID="quiz-save" label={t('Passt, zu meinen Vorschlägen')} disabled={!draft.likes.length && !draft.colors.length} onPress={save} />
        ) : (
          <>
            <Button testID="quiz-none" label={t('Beides nicht')} variant="secondary" onPress={() => choose('none')} />
            <Txt variant="caption" muted center style={styles.footerNote}>
              {t('Beispielbilder, mit KI erstellt')}
            </Txt>
          </>
        )}
      </View>
    </Screen>
  );
}

function LookCard({ set, id, selected, onPress }: { set: QuizSet; id: LookId; selected: boolean; onPress: () => void }) {
  const { label } = QUIZ_LOOKS[id];
  return (
    <Pressable
      testID={`quiz-look-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [styles.look, pressed && { opacity: opacity.pressed }]}>
      <View style={[styles.lookFrame, selected && styles.lookOn]}>
        <Image source={quizImage(set, id)} style={styles.lookImage} contentFit="cover" transition={120} />
        {selected ? (
          <View style={styles.lookCheck}>
            <Ionicons name="checkmark" size={iconSize.sm} color={colors.onAccent} />
          </View>
        ) : null}
      </View>
      <Txt variant="label" center numberOfLines={2}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Ergebnis zum Nachbessern: Stil-Wörter offen, Farben erst nach Antippen. */
function Result({ draft, onChange }: { draft: Draft; onChange: (d: Draft) => void }) {
  return (
    <View style={styles.result} testID="quiz-result">
      <View style={styles.resultHead}>
        <ToneIcon tone="style" icon="sparkles" />
        <Question title={t('Das ist dein Stil')} hint={t('Stimmt etwas nicht? Tippe es an und ändere es.')} />
      </View>
      <View style={styles.section}>
        <Txt variant="label">{t('Bis zu drei Wörter')}</Txt>
        <View style={styles.chips}>
          {STYLE_WORDS.map((w) => {
            const on = draft.likes.includes(w.id);
            return (
              <Chip
                key={w.id}
                testID={`quiz-like-${w.id}`}
                label={w.label}
                icon={on ? 'checkmark' : undefined}
                selected={on}
                onPress={() => {
                  const likes = toggle(draft.likes, w.id, MAX_WORDS);
                  onChange({ ...draft, likes, dislikes: draft.dislikes.filter((d) => !likes.includes(d)) });
                }}
              />
            );
          })}
        </View>
      </View>
      <ColorSection
        testID="quiz-colors"
        title={t('Deine Lieblingsfarben')}
        selected={draft.colors}
        prefix="quiz-color"
        onToggle={(c) => {
          const list = toggle(draft.colors, c, MAX_COLORS);
          onChange({ ...draft, colors: list, avoidColors: draft.avoidColors.filter((a) => !list.includes(a)) });
        }}
      />
      <ColorSection
        testID="quiz-avoid"
        title={t('Farben, die du nie trägst')}
        selected={draft.avoidColors}
        exclude={draft.colors}
        prefix="quiz-avoid"
        onToggle={(c) => onChange({ ...draft, avoidColors: toggle(draft.avoidColors, c, MAX_COLORS) })}
      />
    </View>
  );
}

/** Eine Zeile mit den gewählten Farben, die sich zur Farbauswahl öffnet. */
function ColorSection({
  title,
  selected,
  exclude,
  onToggle,
  prefix,
  testID,
}: {
  title: string;
  selected: ColorName[];
  exclude?: ColorName[];
  onToggle: (c: ColorName) => void;
  prefix: string;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.colorSection}>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${selected.map((c) => COLOR_INFO[c].label).join(', ') || t('keine')}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={({ pressed }) => [styles.colorRow, pressed && { opacity: opacity.pressed }]}>
        <Txt variant="label" style={styles.colorTitle}>
          {title}
        </Txt>
        <View style={styles.dots}>
          {selected.map((c, i) => (
            <View key={c} style={[styles.dot, i > 0 && styles.dotNext, { backgroundColor: COLOR_INFO[c].hex }]} />
          ))}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={iconSize.sm} color={colors.textMuted} />
      </Pressable>
      {open ? <ColorGrid selected={selected} exclude={exclude} onToggle={onToggle} prefix={prefix} /> : null}
    </View>
  );
}

function Question({ title, hint }: { title: string; hint: string }) {
  return (
    <View style={styles.question}>
      <Txt variant="headline">{title}</Txt>
      <Txt variant="small" muted>
        {hint}
      </Txt>
    </View>
  );
}

function ColorGrid({
  selected,
  exclude = [],
  onToggle,
  prefix,
}: {
  selected: ColorName[];
  exclude?: ColorName[];
  onToggle: (c: ColorName) => void;
  prefix: string;
}) {
  return (
    <View style={styles.colorGrid}>
      {COLOR_NAMES.filter((c) => !exclude.includes(c)).map((c) => {
        const info = COLOR_INFO[c];
        const on = selected.includes(c);
        return (
          <Pressable
            key={c}
            testID={`${prefix}-${c}`}
            accessibilityRole="checkbox"
            accessibilityLabel={info.label}
            accessibilityState={{ checked: on }}
            onPress={() => onToggle(c)}
            style={({ pressed }) => [styles.colorCell, pressed && { opacity: 0.7 }]}>
            <View style={[styles.swatch, { backgroundColor: info.hex }, on && styles.swatchOn]}>
              {on ? <Ionicons name="checkmark" size={18} color={isLight(info.hex) ? colors.text : colors.onAccent} /> : null}
            </View>
            <Txt variant="caption" numberOfLines={1} style={on ? { color: colors.text } : undefined}>
              {info.label}
            </Txt>
          </Pressable>
        );
      })}
    </View>
  );
}

const SWATCH = 44;

/** Helle Farbfläche → dunkles Häkchen. */
function isLight(hex: string): boolean {
  const n = parseInt(hex.slice(1, 7), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 170;
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  title: { flex: 1, textAlign: 'center' },
  iconBtn: { width: 44, height: 44 },
  progressTrack: { height: 3, marginHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.surface, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: tones.style.mid },
  content: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
    gap: spacing.lg,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.md },
  colorCell: { width: '25%', alignItems: 'center', gap: spacing.xs, minHeight: 44 },
  swatch: {
    width: SWATCH,
    height: SWATCH,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  swatchOn: { borderWidth: 2, borderColor: colors.text },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  question: { flexShrink: 1, gap: spacing.xs },
  center: { flexGrow: 1, justifyContent: 'center' },
  pair: { flexDirection: 'row', gap: spacing.sm },
  look: { flex: 1, gap: spacing.sm },
  lookFrame: { borderRadius: radius.lg, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', backgroundColor: colors.tile },
  lookOn: { borderColor: colors.text },
  footerNote: { marginTop: spacing.sm },
  lookImage: { width: '100%', aspectRatio: QUIZ_IMAGE_ASPECT, marginVertical: spacing.lg },
  lookCheck: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.text,
  },
  result: { gap: spacing.xl },
  resultHead: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  section: { gap: spacing.md },
  colorSection: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  colorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  colorTitle: { flex: 1 },
  dots: { flexDirection: 'row' },
  dot: { width: 26, height: 26, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.surface },
  dotNext: { marginLeft: -spacing.sm },
});
