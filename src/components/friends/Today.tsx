import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { Txt } from '@/components/ui';
import { todayHint, type TodayHint } from '@/domain/friends';
import { t, tp } from '@/i18n';
import { useFriends } from '@/services/friends';
import { colors, iconSize, opacity, radius, shadow, sizes, spacing, tones } from '@/theme';

import { Person, quoted } from './shared';

/**
 * Freunde auf „Heute“: höchstens ein Hinweis (offene Frage, neue Antworten, Anfrage) und „Freunde fragen“ am Outfit.
 * Beides nur, wenn der Server die Funktion anbietet.
 */
export function useFriendsHint(): TodayHint {
  const o = useFriends();
  return o.enabled ? todayHint(o) : null;
}

type Hint = NonNullable<TodayHint>;

const hintTitle = (hint: Hint): string =>
  hint.kind === 'question' ? t('{name} fragt dich', { name: hint.ask.from.name }) : hint.kind === 'answers' ? tp(hint.count, 'Eine neue Antwort', '{count} neue Antworten') : t('{name} möchte sich verbinden', { name: hint.name });
const hintText = (hint: Hint): string => (hint.kind === 'request' ? t('Annehmen oder ablehnen') : quoted(hint.ask.question));
/** Mehrere offene Fragen: zur Liste, sonst gleich ins Outfit. */
const openHint = (hint: Hint) => router.push((hint.kind === 'request' ? '/friends?tab=people' : hint.kind === 'question' && hint.more ? '/friends' : `/friends/ask/${hint.ask.id}`) as never);

/** Tagsüber: derselbe Hinweis als Feld im Kopf von „Heute“, anstelle der Serie. */
export function FriendsField({ hint }: { hint: Hint }) {
  const title = hintTitle(hint);
  return (
    <Pressable testID="friends-field" accessibilityRole="button" accessibilityLabel={`${title}. ${hintText(hint)}`} onPress={() => openHint(hint)} style={({ pressed }) => [styles.field, pressed && { opacity: opacity.pressed }]}>
      <Ionicons name={hint.kind === 'request' ? 'person-add' : 'heart'} size={iconSize.sm} color={colors.love} />
      <Txt variant="button" numberOfLines={1} style={styles.askText}>
        {title}
      </Txt>
    </Pressable>
  );
}

/** Abends steht im Kopf „Heute | Morgen“: dann als Karte über dem Outfit. */
export function FriendsTeaser({ hint, style }: { hint: Hint; style?: StyleProp<ViewStyle> }) {
  const title = hintTitle(hint);
  const text = hintText(hint);
  const open = () => openHint(hint);
  return (
    <Pressable testID="friends-teaser" accessibilityRole="button" accessibilityLabel={`${title}. ${text}`} onPress={open} style={({ pressed }) => [styles.row, pressed && { opacity: opacity.pressed }, style]}>
      {hint.kind === 'answers' ? (
        <View style={styles.heart}>
          <Ionicons name="heart" size={20} color={colors.love} />
        </View>
      ) : (
        <Person id={hint.kind === 'question' ? hint.ask.from.userId : hint.name} name={hint.kind === 'question' ? hint.ask.from.name : hint.name} size={40} style={styles.person} />
      )}
      <View style={{ flex: 1 }}>
        <Txt variant="button" numberOfLines={1}>
          {title}
        </Txt>
        <Txt variant="small" muted numberOfLines={1}>
          {hint.kind === 'question' && hint.more ? tp(hint.more, 'und eine weitere Frage', 'und {count} weitere Fragen') : text}
        </Txt>
      </View>
      <Ionicons name="chevron-forward" size={18} color={tones.today.mid} />
    </Pressable>
  );
}

/** „Freunde fragen“ als schwebender Knopf unten rechts auf dem Outfit. */
export function AskFriendsButton({ onPress, testID, style }: { onPress: () => void; testID: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} hitSlop={4} style={({ pressed }) => [styles.ask, pressed && { backgroundColor: colors.surface }, style]}>
      <Ionicons name="paper-plane-outline" size={18} color={colors.love} />
      <Txt variant="button" numberOfLines={1} style={styles.askText}>
        {t('Freunde fragen')}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  field: { flex: 1, minHeight: sizes.icon, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm + spacing.xxs, borderRadius: radius.md, backgroundColor: colors.bg },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.listRowTall, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radius.lg, backgroundColor: tones.today.bg },
  person: { backgroundColor: colors.bg },
  heart: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: colors.loveBg, alignItems: 'center', justifyContent: 'center' },
  ask: { position: 'absolute', right: spacing.md, bottom: spacing.md, maxWidth: '48%', minHeight: sizes.icon, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm + spacing.xxs, borderRadius: radius.pill, backgroundColor: colors.bg, ...shadow.md },
  askText: { flexShrink: 1 },
});
