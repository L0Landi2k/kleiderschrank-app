import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { Button, ColorDot, IconButton, Screen, Txt, type IconName } from '@/components/ui';
import { COLOR_INFO } from '@/domain/catalog';
import { occasionLabel } from '@/domain/occasions';
import { styleOverview, type StyleOverview } from '@/domain/styleProfile';
import type { ColorName, Garment } from '@/domain/types';
import { locale, t, tp } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

const THUMB = 76;

/**
 * „Mein Stil“: was Tuckly über den Stil gelernt hat, verständlich und ohne Zahlenwerk.
 * Alles aus dem Stilprofil auf dem Gerät gerechnet (`styleOverview`), keine KI.
 */
export function StyleScreen() {
  const router = useRouter();
  const prefs = useWardrobe((s) => s.prefs);
  const garments = useWardrobe((s) => s.garments);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const quizDone = !!useWardrobe((s) => s.profile.styleQuiz);
  const resetStyle = useWardrobe((s) => s.resetStyle);
  const [confirmReset, setConfirmReset] = useState(false);
  const o = styleOverview(prefs, garments, Date.now());
  const byId = new Map(garments.map((g) => [g.id, g]));
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as never));
  const openGarment = (g: Garment) => router.push(`/garment/${g.id}` as never);

  const pieces = o.pieces.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  const weather = o.weather.map((w) => ({ ...w, g: byId.get(w.garmentId) })).filter((w): w is typeof w & { g: Garment } => !!w.g);
  const empty = !o.words.length && !o.colors.length && !pieces.length;

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="style-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        <Txt variant="label" style={styles.title} numberOfLines={1}>
          {t('Mein Stil')}
        </Txt>
        <View style={styles.iconBtn} />
      </View>
      <ScrollView contentContainerStyle={styles.content} testID="style-scroll">
        {/* Kopf: die Stil-Wörter groß, darunter wie sicher Tuckly sich ist. */}
        <View style={styles.hero} testID="style-hero">
          <Txt variant="display" testID="style-words">
            {o.words.length ? o.words.join(' · ') : t('Noch am Kennenlernen')}
          </Txt>
          <Confidence o={o} />
          {o.avoid.length ? (
            <Txt variant="small" muted>
              {t('Eher nicht: {styles}', { styles: o.avoid.join(', ') })}
            </Txt>
          ) : null}
        </View>

        {!quizDone ? (
          <Pressable
            testID="style-quiz-cta"
            accessibilityRole="button"
            accessibilityLabel={t('Stil-Quiz starten')}
            onPress={() => router.push('/style-quiz' as never)}
            style={({ pressed }) => [styles.quizCard, pressed && { opacity: 0.8 }]}>
            <Ionicons name="sparkles" size={20} color={colors.highlight} />
            <View style={{ flex: 1, gap: 2 }}>
              <Txt variant="title">{t('Stil-Quiz, eine Minute')}</Txt>
              <Txt variant="small" muted>
                {t('Ein paar Fragen zu Stil und Farben, dann passen die Vorschläge sofort besser.')}
              </Txt>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}

        {o.change ? (
          <Block title={t('Was sich verändert hat')} testID="style-change">
            <Txt variant="body">
              {[
                o.change.up.length ? t('Mehr {styles}', { styles: o.change.up.join(', ') }) : '',
                o.change.down.length ? t('weniger {styles}', { styles: o.change.down.join(', ') }) : '',
              ]
                .filter(Boolean)
                .join(', ')}
            </Txt>
            <Txt variant="caption">
              {t('Seit {date}', { date: new Date(o.change.since).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }) })}
            </Txt>
          </Block>
        ) : null}

        {o.colors.length ? (
          <Block title={t('Deine Farben')} testID="style-colors">
            <View style={styles.colors}>
              {o.colors.map((c) => (
                <Swatch key={c} c={c} />
              ))}
            </View>
            {o.avoidColors.length ? (
              <View style={styles.avoidRow}>
                <Txt variant="caption">{t('Meidest du:')}</Txt>
                {o.avoidColors.map((c) => (
                  <View key={c} style={styles.avoidChip}>
                    <ColorDot hex={COLOR_INFO[c].hex} size={12} />
                    <Txt variant="caption">{COLOR_INFO[c].label}</Txt>
                  </View>
                ))}
              </View>
            ) : null}
          </Block>
        ) : null}

        {o.pairs.length ? (
          <Block title={t('Lieblings-Kombis')} testID="style-pairs">
            {o.pairs.map(([a, b]) => (
              <View key={`${a}|${b}`} style={styles.pair}>
                <View style={styles.pairDots}>
                  <ColorDot hex={COLOR_INFO[a].hex} size={22} />
                  <View style={{ marginLeft: -6 }}>
                    <ColorDot hex={COLOR_INFO[b].hex} size={22} />
                  </View>
                </View>
                <Txt variant="small">{t('{a} mit {b}', { a: COLOR_INFO[a].label, b: COLOR_INFO[b].label })}</Txt>
              </View>
            ))}
          </Block>
        ) : null}

        {pieces.length ? (
          <Block title={t('Deine Lieblingsteile')} testID="style-pieces">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
              {pieces.map((g) => (
                <Pressable
                  key={g.id}
                  testID={`style-piece-${g.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={g.name}
                  onPress={() => openGarment(g)}
                  style={({ pressed }) => [styles.thumb, pressed && { opacity: 0.7 }]}>
                  <GarmentImage garment={g} style={{ borderRadius: radius.sm }} />
                </Pressable>
              ))}
            </ScrollView>
          </Block>
        ) : null}

        {o.leanings.length || weather.length ? (
          <Block title={t('Je nach Anlass und Wetter')} testID="style-context">
            {(['smarter', 'casual'] as const).map((lean) => {
              const list = o.leanings.filter((l) => l.lean === lean).map((l) => occasionLabel(l.occasion, customOccasions));
              if (!list.length) return null;
              const occasions = list.join(', ');
              return (
                <Line
                  key={lean}
                  icon={lean === 'smarter' ? 'arrow-up' : 'arrow-down'}
                  text={lean === 'smarter' ? t('Lieber etwas schicker: {occasions}', { occasions }) : t('Lieber etwas lässiger: {occasions}', { occasions })}
                />
              );
            })}
            {weather.map((w) => (
              <Line key={w.garmentId} icon="thermometer-outline" text={t('{name}: meist bei etwa {temp} °C', { name: w.g.name, temp: w.temp })} />
            ))}
          </Block>
        ) : null}

        {empty && quizDone ? (
          <Txt variant="small" muted>
            {t('Sobald du ein paar Outfits getragen oder bewertet hast, erscheinen hier deine Farben und Lieblingsteile.')}
          </Txt>
        ) : null}

        <Block title={t('Woraus Tuckly lernt')} testID="style-sources">
          <Line icon="checkmark-circle-outline" text={t('„Heute getragen“, auch im Studio und im Tagebuch (zählt am meisten)')} />
          <Line icon="thumbs-up-outline" text={t('Daumen hoch oder runter, mit Grund')} />
          <Line icon="bookmark-outline" text={t('Gespeicherte Outfits')} />
          <Line icon="information-circle-outline" text={t('„Weniger davon“ unter „Warum dieser Vorschlag?“')} />
          <Line icon="partly-sunny-outline" text={t('Das Wetter an Tagen, an denen du etwas trägst')} />
          <Txt variant="caption" style={{ marginTop: spacing.xs }}>
            {t('Ältere Vorlieben verblassen langsam, damit dein Profil mit dir mitgeht. Alles bleibt auf deinem Gerät.')}
          </Txt>
        </Block>

        <View style={styles.actions}>
          {quizDone ? (
            <Button testID="style-quiz-again" label={t('Stil-Quiz wiederholen')} icon="sparkles-outline" variant="secondary" onPress={() => router.push('/style-quiz' as never)} />
          ) : null}
          {o.signals > 0 || quizDone ? (
            <Button
              testID="style-reset"
              label={confirmReset ? t('Wirklich alles Gelernte löschen?') : t('Stilprofil zurücksetzen')}
              icon={confirmReset ? 'trash-outline' : 'refresh-outline'}
              variant={confirmReset ? 'danger' : 'ghost'}
              onPress={() => {
                if (!confirmReset) return setConfirmReset(true);
                resetStyle();
                setConfirmReset(false);
              }}
            />
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

/** Drei Stufen: neu, lernt, kennt dich – als kleine Balken und ein Satz. */
function Confidence({ o }: { o: StyleOverview }) {
  const level = o.stage === 'new' ? 1 : o.stage === 'learning' ? 2 : 3;
  const text =
    o.stage === 'new'
      ? t('Tuckly lernt dich gerade kennen.')
      : o.stage === 'learning'
        ? tp(o.signals, 'Gelernt aus einem Signal, wird mit jedem Outfit genauer.', 'Gelernt aus {count} Signalen, wird mit jedem Outfit genauer.')
        : tp(o.signals, 'Gelernt aus einem Signal.', 'Gelernt aus {count} Signalen. Tuckly kennt deinen Stil gut.');
  return (
    <View style={styles.confidence} testID="style-confidence">
      <View style={styles.bars}>
        {[1, 2, 3].map((i) => (
          <View key={i} style={[styles.bar, i <= level && styles.barOn]} />
        ))}
      </View>
      <Txt variant="small" muted style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

function Block({ title, children, testID }: { title: string; children: React.ReactNode; testID?: string }) {
  return (
    <View style={styles.block} testID={testID}>
      <Txt variant="label" muted>
        {title}
      </Txt>
      {children}
    </View>
  );
}

function Line({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={16} color={colors.textMuted} style={{ marginTop: 2 }} />
      <Txt variant="small" style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}

function Swatch({ c }: { c: ColorName }) {
  return (
    <View style={styles.swatchCell}>
      <View style={[styles.swatch, { backgroundColor: COLOR_INFO[c].hex }]} />
      <Txt variant="caption" numberOfLines={1}>
        {COLOR_INFO[c].label}
      </Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52 },
  title: { flex: 1, textAlign: 'center' },
  iconBtn: { width: 44, height: 44 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxl * 2,
    gap: spacing.xl,
    width: '100%',
    maxWidth: MAX_CONTENT_WIDTH,
    alignSelf: 'center',
  },
  hero: { gap: spacing.sm },
  confidence: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bars: { flexDirection: 'row', gap: 3 },
  bar: { width: 18, height: 4, borderRadius: radius.pill, backgroundColor: colors.border },
  barOn: { backgroundColor: colors.highlight },
  quizCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.highlightBg },
  block: { gap: spacing.sm },
  colors: { flexDirection: 'row', gap: spacing.lg },
  swatchCell: { alignItems: 'center', gap: spacing.xs, minWidth: 56 },
  swatch: { width: 44, height: 44, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong },
  avoidRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  avoidChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pairDots: { flexDirection: 'row' },
  thumbs: { gap: spacing.sm },
  thumb: { width: THUMB },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  actions: { gap: spacing.sm, alignItems: 'flex-start' },
});
