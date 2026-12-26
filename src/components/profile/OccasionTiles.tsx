import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chevron } from '@/components/tone';
import { Txt, type IconName } from '@/components/ui';
import { isCustomOccasionId, type OccasionRule } from '@/domain/occasions';
import type { OccasionId } from '@/domain/types';
import { t } from '@/i18n';
import { useOccasions } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, spacing, tones } from '@/theme';

const TILE = 104;

const newOccasion = () => router.push('/occasion/new' as never);

/** Eigene Anlässe öffnen den Editor, eingebaute zeigen gleich passende Outfits auf „Heute“. */
export function openOccasion(id: OccasionId): void {
  if (isCustomOccasionId(id)) router.push(`/occasion/${id}` as never);
  else router.navigate({ pathname: '/(tabs)/today', params: { occasion: id } } as never);
}

/** „Deine Anlässe“ als Kacheln: zuerst „Eigener“ zum Anlegen, dann eigene, dann eingebaute. */
export function OccasionTiles() {
  const occasions = useOccasions();
  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Txt variant="title">{t('Deine Anlässe')}</Txt>
        <Pressable testID="profile-occasions" accessibilityRole="button" accessibilityLabel={t('Alle Anlässe')} onPress={() => router.push('/occasions' as never)} style={({ pressed }) => [styles.all, pressed && { opacity: opacity.pressed }]}>
          <Txt variant="button">{t('Alle')}</Txt>
          <Chevron />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <Tile testID="profile-occasion-add" icon="add" label={t('Eigener')} hint={t('Eigenen Anlass anlegen')} dashed onPress={newOccasion} />
        {occasions.map((o: OccasionRule) => (
          <Tile key={o.id} testID={`profile-occasion-${o.id}`} icon={o.icon as IconName} label={o.label} onPress={() => openOccasion(o.id)} />
        ))}
      </ScrollView>
    </View>
  );
}

function Tile({ icon, label, hint, dashed, testID, onPress }: { icon: IconName; label: string; hint?: string; dashed?: boolean; testID: string; onPress: () => void }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={hint ?? label} onPress={onPress} style={({ pressed }) => [styles.tile, dashed && styles.dashed, pressed && { opacity: opacity.pressed }]}>
      <Ionicons name={icon} size={iconSize.md} color={dashed ? colors.text : tones.style.mid} />
      <Txt variant="small" numberOfLines={2} style={styles.label}>
        {label}
      </Txt>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg },
  all: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  row: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  tile: { width: TILE, minHeight: 92, borderRadius: radius.lg, padding: spacing.md, justifyContent: 'space-between', gap: spacing.sm, backgroundColor: colors.bg },
  dashed: { backgroundColor: 'transparent', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
  label: { fontWeight: '600' },
});
