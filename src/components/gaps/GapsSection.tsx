import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { TextLink, Txt } from '@/components/ui';
import type { Garment, WardrobeType } from '@/domain/types';
import { wardrobeGaps, type WardrobeGap } from '@/domain/wardrobeGaps';
import { t, tp } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, spacing, tones } from '@/theme';

import { GapImage } from './GapImage';

/** So viele eigene Teile zeigt die Karte als kleine Bilder. */
const MINI = 4;
const CARD_MAX = 280;
const ALL_GAPS = 99;

/**
 * „Was dir fehlt“: drei Basics, die mit dem vorhandenen Schrank die meisten neuen Kombinationen ergeben, als große
 * Karten mit Beispielbild. Holt sich alles selbst und lässt sich so auf jeder Seite einsetzen; antippen → `/gap/<id>`.
 */
export function GapsSection() {
  const garments = useWardrobe((s) => s.garments);
  const type = useWardrobe((s) => s.profile.wardrobeType);
  const hidden = useWardrobe((s) => s.profile.gapsHidden);
  const saved = useWardrobe((s) => s.profile.gapsSaved);
  const setProfile = useWardrobe((s) => s.setProfile);
  const gaps = wardrobeGaps(garments, type, 3, { hidden, saved });
  const hiddenCount = wardrobeGaps(garments, type, ALL_GAPS).length ? Object.keys(hidden ?? {}).length : 0;
  const { width } = useWindowDimensions();
  if (!gaps.length && !hiddenCount) return null;
  const byId = new Map(garments.map((g) => [g.id, g]));
  // Die nächste Karte schaut am Rand hervor, damit man sieht, dass es weitergeht.
  const cardWidth = Math.min(CARD_MAX, Math.round(width * 0.68));
  return (
    <View style={styles.section} testID="wardrobe-gaps">
      <View style={styles.head}>
        <Txt variant="headline">{t('Was dir fehlt')}</Txt>
        <Txt variant="small" muted>
          {gaps.length ? t('Diese Basics würden mit deinem Schrank die meisten neuen Kombinationen ergeben:') : t('Gerade gibt es keinen weiteren Vorschlag für dich.')}
        </Txt>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} snapToInterval={cardWidth + spacing.md} decelerationRate="fast">
        {gaps.map((gap) => (
          <GapCard
            key={gap.id}
            gap={gap}
            type={type}
            saved={!!saved?.includes(gap.id)}
            width={cardWidth}
            partners={gap.partnerIds.slice(0, MINI).flatMap((id) => byId.get(id) ?? [])}
          />
        ))}
      </ScrollView>
      {hiddenCount ? (
        <View style={styles.hidden}>
          <TextLink testID="gaps-show-hidden" label={tp(hiddenCount, 'Ausgeblendeten Vorschlag zeigen', '{count} ausgeblendete Vorschläge zeigen')} color={colors.textMuted} onPress={() => setProfile({ gapsHidden: undefined })} />
        </View>
      ) : null}
    </View>
  );
}

function GapCard({ gap, type, saved, width, partners }: { gap: WardrobeGap; type?: WardrobeType; saved: boolean; width: number; partners: Garment[] }) {
  return (
    <Pressable
      testID={`gap-${gap.id}`}
      accessibilityRole="button"
      accessibilityLabel={t('{name}, passt zu {count} deiner Teile. Ansehen', { name: gap.label, count: gap.partners })}
      onPress={() => router.push(`/gap/${gap.id}`)}
      style={({ pressed }) => [styles.card, { width }, pressed && { opacity: opacity.pressed }]}>
      <GapImage id={gap.id} type={type} label={gap.label} aspect={1} />
      <View style={styles.body}>
        <View style={styles.titleRow}>
          <Txt variant="title" style={{ flex: 1 }} numberOfLines={2}>
            {gap.label}
          </Txt>
          {saved ? <Ionicons name="bookmark" size={iconSize.sm} color={tones.tryOn.ink} accessibilityLabel={t('Gemerkt')} /> : null}
          <Ionicons name="chevron-forward" size={iconSize.sm} color={colors.textMuted} />
        </View>
        <Txt variant="small" style={{ color: tones.tryOn.ink }}>
          {t('passt zu {count} deiner Teile', { count: gap.partners })}
        </Txt>
        <View style={styles.minis}>
          {partners.map((g) => (
            <GarmentImage key={g.id} garment={g} aspect={1} padding={spacing.xs} style={styles.mini} />
          ))}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  section: { paddingTop: spacing.xl, gap: spacing.md },
  hidden: { paddingHorizontal: spacing.lg, alignItems: 'flex-start' },
  head: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  row: { paddingHorizontal: spacing.lg, gap: spacing.md },
  card: {
    borderRadius: radius.xl,
    overflow: 'hidden',
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  body: { padding: spacing.md, gap: spacing.xs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  minis: { flexDirection: 'row', gap: spacing.xs, paddingTop: spacing.xs },
  mini: { flex: 1, maxWidth: `${100 / MINI}%`, width: undefined, borderRadius: radius.sm },
});
