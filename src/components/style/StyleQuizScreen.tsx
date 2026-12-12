import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { Button, Chip, IconButton, RadioRow, Screen, Txt } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import { forWardrobe } from '@/domain/gender';
import { missingForOutfits, suggestOutfits } from '@/domain/outfitEngine';
import { STYLE_WORDS } from '@/domain/styleWords';
import { COLOR_NAMES, type ColorName, type Garment, type OutfitSuggestion, type StyleQuizAnswers } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useActiveGarments, useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

const MAX_WORDS = 3;
const MAX_COLORS = 5;
/** So viele eigene Outfits zum Bewerten (nur wenn der Schrank Outfits hergibt). */
const RATE_COUNT = 6;

type Step = 'likes' | 'dislikes' | 'colors' | 'avoid' | 'everyday' | 'rate' | 'done';
const EVERYDAY: { id: NonNullable<StyleQuizAnswers['everyday']>; label: string; hint: string }[] = [
  { id: 'casual', label: t('Lässig und bequem'), hint: t('Jeans, Sneaker, Strick') },
  { id: 'mixed', label: t('Mal so, mal so'), hint: t('Je nach Tag und Laune') },
  { id: 'smart', label: t('Gern etwas schicker'), hint: t('Blazer, Bluse, schöne Schuhe') },
];

const toggle = <T,>(list: T[], v: T, max: number): T[] =>
  list.includes(v) ? list.filter((x) => x !== v) : list.length >= max ? list : [...list, v];

/**
 * Stil-Quiz (etwa eine Minute): Stil-Wörter, Farben, Alltag und, wenn der Schrank es hergibt, ein paar
 * eigene Outfits bewerten. Ergebnis sind Startwerte im Stilprofil, damit Vorschläge ab Tag 1 passen.
 * Alles auf dem Gerät, ohne KI.
 */
export function StyleQuizScreen() {
  const router = useRouter();
  const previous = useWardrobe((s) => s.profile.styleQuiz);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const applyStyleQuiz = useWardrobe((s) => s.applyStyleQuiz);
  const recordFeedback = useWardrobe((s) => s.recordFeedback);
  const garments = useActiveGarments();

  const [step, setStep] = useState<Step>('likes');
  const [likes, setLikes] = useState<string[]>(previous?.likes ?? []);
  const [dislikes, setDislikes] = useState<string[]>(previous?.dislikes ?? []);
  const [colorsLiked, setColorsLiked] = useState<ColorName[]>(previous?.colors ?? []);
  const [avoid, setAvoid] = useState<ColorName[]>(previous?.avoidColors ?? []);
  const [everyday, setEveryday] = useState<StyleQuizAnswers['everyday']>(previous?.everyday);
  const [outfits, setOutfits] = useState<OutfitSuggestion[]>([]);
  const [rated, setRated] = useState(0);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/today' as never));
  const byId = new Map(garments.map((g) => [g.id, g]));

  const finishAnswers = () => {
    applyStyleQuiz({ likes, dislikes: dislikes.filter((d) => !likes.includes(d)), colors: colorsLiked, avoidColors: avoid.filter((c) => !colorsLiked.includes(c)), everyday });
    // Eigene Outfits nur, wenn genug da ist (sonst wäre das Bewerten zäh oder leer).
    const pool = forWardrobe(garments, wardrobeType).filter((g) => !g.storedAt);
    const list = missingForOutfits(pool)
      ? []
      : suggestOutfits(pool, useWardrobe.getState().prefs, {
          occasion: 'casual',
          count: RATE_COUNT,
          seed: Date.now() % 997,
          bagMode: wardrobeType === 'men' ? 'optional' : 'preferred',
        });
    if (list.length >= 3) {
      setOutfits(list);
      setRated(0);
      setStep('rate');
    } else setStep('done');
  };

  const rate = (s: OutfitSuggestion, good: boolean) => {
    recordFeedback(good ? { garmentIds: s.garmentIds, verdict: 'like', occasion: s.occasion } : { garmentIds: s.garmentIds, verdict: 'dislike', reason: 'style', occasion: s.occasion });
    if (rated + 1 >= outfits.length) setStep('done');
    else setRated(rated + 1);
  };

  const order: Step[] = ['likes', 'dislikes', 'colors', 'avoid', 'everyday', 'rate'];
  const progress = step === 'done' ? 1 : (order.indexOf(step) + (step === 'rate' ? rated / Math.max(1, outfits.length) : 0)) / order.length;
  const back = () => {
    const i = order.indexOf(step);
    if (i <= 0 || step === 'rate') close();
    else setStep(order[i - 1]);
  };

  let body;
  let footer;
  if (step === 'likes') {
    body = (
      <>
        <Question title={t('Welche Wörter beschreiben deinen Stil?')} hint={t('Bis zu drei. Du kannst das jederzeit ändern.')} />
        <WordChips words={STYLE_WORDS.map((w) => w.id)} selected={likes} onToggle={(id) => setLikes((l) => toggle(l, id, MAX_WORDS))} prefix="quiz-like" />
      </>
    );
    footer = <Button testID="quiz-next" label={t('Weiter')} icon="arrow-forward" disabled={!likes.length} onPress={() => setStep('dislikes')} />;
  } else if (step === 'dislikes') {
    body = (
      <>
        <Question title={t('Und was bist du eher nicht?')} hint={t('Optional. Davon schlägt Tuckly dann weniger vor.')} />
        <WordChips
          words={STYLE_WORDS.map((w) => w.id).filter((id) => !likes.includes(id))}
          selected={dislikes}
          onToggle={(id) => setDislikes((l) => toggle(l, id, MAX_WORDS))}
          prefix="quiz-dislike"
        />
      </>
    );
    footer = <Button testID="quiz-next" label={dislikes.length ? t('Weiter') : t('Überspringen')} icon="arrow-forward" variant={dislikes.length ? 'primary' : 'secondary'} onPress={() => setStep('colors')} />;
  } else if (step === 'colors') {
    body = (
      <>
        <Question title={t('Deine Lieblingsfarben')} hint={t('Bis zu fünf Farben, die du gern trägst.')} />
        <ColorGrid selected={colorsLiked} onToggle={(c) => setColorsLiked((l) => toggle(l, c, MAX_COLORS))} prefix="quiz-color" />
      </>
    );
    footer = <Button testID="quiz-next" label={t('Weiter')} icon="arrow-forward" disabled={!colorsLiked.length} onPress={() => setStep('avoid')} />;
  } else if (step === 'avoid') {
    body = (
      <>
        <Question title={t('Farben, die du nie trägst')} hint={t('Optional.')} />
        <ColorGrid
          selected={avoid}
          exclude={colorsLiked}
          onToggle={(c) => setAvoid((l) => toggle(l, c, MAX_COLORS))}
          prefix="quiz-avoid"
        />
      </>
    );
    footer = <Button testID="quiz-next" label={avoid.length ? t('Weiter') : t('Überspringen')} icon="arrow-forward" variant={avoid.length ? 'primary' : 'secondary'} onPress={() => setStep('everyday')} />;
  } else if (step === 'everyday') {
    body = (
      <>
        <Question title={t('Im Alltag ziehst du dich an …')} />
        <View>
          {EVERYDAY.map((e) => (
            <RadioRow key={e.id} testID={`quiz-everyday-${e.id}`} label={e.label} hint={e.hint} selected={everyday === e.id} onPress={() => setEveryday(e.id)} />
          ))}
        </View>
      </>
    );
    footer = <Button testID="quiz-next" label={t('Weiter')} icon="arrow-forward" disabled={!everyday} onPress={finishAnswers} />;
  } else if (step === 'rate') {
    const s = outfits[rated];
    const items = s.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
    body = (
      <>
        <Question
          title={t('Wie gefällt dir das?')}
          hint={tp(outfits.length, 'Ein Outfit aus deinem Schrank.', '{count} Outfits aus deinem Schrank, {done} bewertet.', { done: rated })}
        />
        <OutfitCollage garments={items} aspect={1} style={styles.collage} testID="quiz-outfit" />
      </>
    );
    footer = (
      <View style={styles.rateRow}>
        <Button testID="quiz-rate-no" label={t('Eher nicht')} icon="thumbs-down-outline" variant="secondary" onPress={() => rate(s, false)} style={{ flex: 1 }} />
        <Button testID="quiz-rate-yes" label={t('Gefällt mir')} icon="thumbs-up-outline" onPress={() => rate(s, true)} style={{ flex: 1 }} />
      </View>
    );
  } else {
    body = (
      <View style={styles.done} testID="quiz-done">
        <View style={styles.doneIcon}>
          <Ionicons name="sparkles" size={28} color={colors.highlight} />
        </View>
        <Txt variant="headline" center>
          {t('Danke, das hilft!')}
        </Txt>
        <Txt variant="body" muted center>
          {t('Deine Vorschläge richten sich ab sofort danach. Mit jedem getragenen Outfit lernt Tuckly weiter.')}
        </Txt>
      </View>
    );
    footer = (
      <View style={{ gap: spacing.sm }}>
        <Button testID="quiz-to-today" label={t('Zu meinen Vorschlägen')} icon="arrow-forward" onPress={() => router.replace('/(tabs)/today' as never)} />
        <Button testID="quiz-to-style" label={t('Mein Stilprofil ansehen')} variant="secondary" onPress={() => router.replace('/style' as never)} />
      </View>
    );
  }

  return (
    <Screen edges={['top', 'left', 'right', 'bottom']}>
      <View style={styles.topBar}>
        {step === 'done' ? (
          <View style={styles.iconBtn} />
        ) : (
          <IconButton testID="quiz-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        )}
        <Txt variant="label" style={styles.title} numberOfLines={1}>
          {t('Stil-Quiz')}
        </Txt>
        <IconButton testID="quiz-close" icon="close" size={24} label={t('Schließen')} onPress={close} style={styles.iconBtn} />
      </View>
      <View style={styles.progressTrack} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}>
        <View style={[styles.progressFill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="quiz-scroll">
        {body}
      </ScrollView>
      <View style={styles.footer}>{footer}</View>
    </Screen>
  );
}

function Question({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <Txt variant="headline">{title}</Txt>
      {hint ? (
        <Txt variant="small" muted>
          {hint}
        </Txt>
      ) : null}
    </View>
  );
}

function WordChips({ words, selected, onToggle, prefix }: { words: string[]; selected: string[]; onToggle: (id: string) => void; prefix: string }) {
  return (
    <View style={styles.chips}>
      {words.map((id) => {
        const w = STYLE_WORDS.find((x) => x.id === id)!;
        const on = selected.includes(id);
        return <Chip key={id} testID={`${prefix}-${id}`} label={w.label} icon={on ? 'checkmark' : undefined} selected={on} onPress={() => onToggle(id)} />;
      })}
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
  progressFill: { height: '100%', backgroundColor: colors.highlight },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    paddingBottom: spacing.xl,
    gap: spacing.xl,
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
  collage: { width: '100%', borderRadius: radius.md, backgroundColor: colors.tile },
  rateRow: { flexDirection: 'row', gap: spacing.sm },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  done: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxl },
  doneIcon: { width: 64, height: 64, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.highlightBg },
});
