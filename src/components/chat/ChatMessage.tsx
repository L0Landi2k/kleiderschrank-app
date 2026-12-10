import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { GarmentImage } from '@/components/GarmentImage';
import { Chip, TextLink, Txt } from '@/components/ui';
import type { ChatAnswer, ChatOutfit } from '@/domain/styleChat';
import type { Garment } from '@/domain/types';
import { t } from '@/i18n';
import { colors, radius, spacing } from '@/theme';

/** Frage der Nutzerin: dunkle Blase rechts; nicht gesendet = Hinweis mit „Erneut versuchen“. */
export function UserBubble({ text, failed, onRetry, testID }: { text: string; failed?: boolean; onRetry?: () => void; testID: string }) {
  return (
    <View style={styles.userRow} testID={testID}>
      <View style={[styles.bubble, failed && styles.bubbleFailed]}>
        <Txt style={[styles.bubbleText, failed && { color: colors.text }]}>{text}</Txt>
      </View>
      {failed ? (
        <View style={styles.failedRow}>
          <Ionicons name="alert-circle-outline" size={14} color={colors.dislike} />
          <Txt variant="caption" style={{ color: colors.dislike }}>
            {onRetry ? t('Nicht gesendet ·') : t('Nicht gesendet')}
          </Txt>
          {onRetry ? (
            <TextLink testID={`${testID}-retry`} label={t('Erneut versuchen')} accessibilityLabel={t('Frage erneut senden')} color={colors.dislike} onPress={onRetry} />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Kleines Etikett über jeder Antwort. */
function StylistLabel() {
  return (
    <View style={styles.label}>
      <View style={styles.mark}>
        <Ionicons name="sparkles" size={11} color={colors.highlight} />
      </View>
      <Txt variant="label" style={{ color: colors.highlight }}>
        {t('Deine Stylistin')}
      </Txt>
    </View>
  );
}

const THINKING = [t('Schaue in deinen Schrank …'), t('Stelle etwas zusammen …'), t('Prüfe Farben und Wetter …'), t('Gleich hab ich’s …')];

/** Wartezeile, während die Stylistin antwortet (Sätze wechseln ruhig). */
export function ThinkingLine() {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setStep((s) => Math.min(s + 1, THINKING.length - 1)), 2600);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={styles.answer} testID="chat-thinking" accessibilityLiveRegion="polite" accessibilityLabel={t('Die Stylistin denkt nach')}>
      <StylistLabel />
      <View style={styles.thinkingRow}>
        <Dots />
        <Animated.View key={step} entering={FadeIn.duration(400)}>
          <Txt muted>{THINKING[step]}</Txt>
        </Animated.View>
      </View>
    </View>
  );
}

/** Drei Punkte, die nacheinander aufleuchten. */
function Dots() {
  const [on, setOn] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setOn((n) => (n + 1) % 3), 420);
    return () => clearInterval(timer);
  }, []);
  return (
    <View style={styles.dots}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.dot, i === on && styles.dotOn]} />
      ))}
    </View>
  );
}

/** Abschnitt einer Antwort; neue Antworten erscheinen gestaffelt. */
function Part({ index, animate, children }: { index: number; animate: boolean; children: ReactNode }) {
  if (!animate) return <View>{children}</View>;
  return <Animated.View entering={FadeInDown.delay(index * 140).duration(380)}>{children}</Animated.View>;
}

/**
 * Antwort der Stylistin: Text, Teile-Kacheln, Looks, Lücken, Folgefragen.
 * `renderOutfit` liefert die Look-Karte (braucht Store-Aktionen).
 */
export function AssistantAnswer({
  answer,
  byId,
  animate,
  showFollowUps,
  onPressGarment,
  onFollowUp,
  onShop,
  renderOutfit,
  testID,
}: {
  answer: ChatAnswer;
  byId: ReadonlyMap<string, Garment>;
  animate: boolean;
  showFollowUps: boolean;
  onPressGarment: (g: Garment) => void;
  onFollowUp: (q: string) => void;
  onShop: () => void;
  renderOutfit: (outfit: ChatOutfit, index: number) => ReactNode;
  testID: string;
}) {
  // Gelöschte oder aussortierte Teile verschwinden still aus den Kacheln.
  const pieces = answer.pieces.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  let part = 0;
  return (
    <View style={styles.answer} testID={testID}>
      <Part index={part++} animate={animate}>
        <StylistLabel />
        <Txt>{answer.reply}</Txt>
      </Part>
      {pieces.length ? (
        <Part index={part++} animate={animate}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pieces}>
            {pieces.map((g) => (
              <Pressable
                key={g.id}
                testID={`${testID}-piece-${g.id}`}
                accessibilityRole="button"
                accessibilityLabel={t('{name} öffnen', { name: g.name })}
                onPress={() => onPressGarment(g)}
                style={({ pressed }) => [styles.piece, pressed && { opacity: 0.6 }]}>
                <GarmentImage garment={g} padding="10%" style={styles.pieceImage} />
                <Txt variant="caption" numberOfLines={2} style={styles.pieceName}>
                  {g.name}
                </Txt>
              </Pressable>
            ))}
          </ScrollView>
        </Part>
      ) : null}
      {answer.outfits.map((o, i) => (
        <Part key={`o${i}`} index={part++} animate={animate}>
          {renderOutfit(o, i)}
        </Part>
      ))}
      {answer.gaps.length ? (
        <Part index={part++} animate={animate}>
          <View style={styles.gaps} testID={`${testID}-gaps`}>
            <Txt variant="label" muted>
              {t('Was dir noch fehlt')}
            </Txt>
            {answer.gaps.map((gap, i) => (
              <View key={i} style={styles.gap}>
                <View style={styles.gapIcon}>
                  <Ionicons name="add" size={16} color={colors.text} />
                </View>
                <View style={{ flex: 1, gap: spacing.xxs }}>
                  <Txt variant="button">{gap.item}</Txt>
                  {gap.why ? (
                    <Txt variant="small" muted>
                      {gap.why}
                    </Txt>
                  ) : null}
                </View>
              </View>
            ))}
            <TextLink
              testID={`${testID}-shop`}
              label={t('Im Shop prüfen')}
              accessibilityLabel={t('Ein Teil aus dem Shop gegen deinen Schrank prüfen')}
              onPress={onShop}
            />
          </View>
        </Part>
      ) : null}
      {showFollowUps && answer.followUps.length ? (
        <Part index={part++} animate={animate}>
          <View style={styles.followUps}>
            {answer.followUps.map((q, i) => (
              <Chip key={q} testID={`${testID}-follow-${i}`} label={q} icon="arrow-forward" onPress={() => onFollowUp(q)} style={styles.followChip} />
            ))}
          </View>
        </Part>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  userRow: { alignItems: 'flex-end', gap: spacing.xs },
  bubble: {
    maxWidth: '86%',
    backgroundColor: colors.accent,
    borderRadius: radius.lg,
    borderBottomRightRadius: radius.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  bubbleFailed: { backgroundColor: colors.dislikeBg },
  bubbleText: { color: colors.onAccent },
  failedRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  answer: { gap: spacing.md },
  label: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  mark: {
    width: 20,
    height: 20,
    borderRadius: radius.pill,
    backgroundColor: colors.highlightBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  dots: { flexDirection: 'row', gap: spacing.xs },
  dot: {
    width: 6,
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
  },
  dotOn: { backgroundColor: colors.highlight },
  pieces: { gap: spacing.sm },
  piece: { width: 92, gap: spacing.xs },
  pieceImage: { borderRadius: radius.sm },
  pieceName: { color: colors.text },
  gaps: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  gap: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  gapIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followUps: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  followChip: { maxWidth: '100%' },
});
