import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { AskFriendsLink, PollsRow } from '@/components/poll/PollEntry';
import { Button, EmptyState, IconButton, Txt } from '@/components/ui';
import { occasionLabel } from '@/domain/occasions';
import type { Outfit } from '@/domain/types';
import { t, tp } from '@/i18n';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, spacing, TILE_ASPECT } from '@/theme';

import { confirmAction } from './confirm';

/** Schrank → Outfits: gespeicherte Kombinationen, antippen öffnet sie im Studio. */
export function OutfitsView() {
  const garments = useWardrobe((s) => s.garments);
  const outfits = useWardrobe((s) => s.outfits);
  const customOccasions = useWardrobe((s) => s.customOccasions);
  const removeOutfit = useWardrobe((s) => s.removeOutfit);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const remove = async (o: Outfit) => {
    if (await confirmAction(t('Outfit löschen?'), t('„{name}“ verschwindet aus deinen Outfits. Die Teile bleiben im Schrank.', { name: o.name ?? t('Outfit') }), t('Löschen'))) removeOutfit(o.id);
  };
  const open = (o: Outfit) => router.push({ pathname: '/(tabs)/studio', params: { garments: o.garmentIds.join(','), outfitId: o.id } } as never);

  return (
    <ScrollView contentContainerStyle={styles.content} testID="outfits-scroll">
      <PollsRow />
      {outfits.length === 0 ? (
        <EmptyState
          icon="bookmark-outline"
          title={t('Noch keine Outfits gespeichert')}
          text={t('Merke dir Vorschläge mit dem Lesezeichen oder stelle eigene im Studio zusammen.')}
          action={<Button testID="outfits-studio" label={t('Outfit zusammenstellen')} onPress={() => router.navigate('/(tabs)/studio' as never)} />}
        />
      ) : (
        <>
          <View style={styles.head}>
            <Txt variant="small" muted>
              {tp(outfits.length, 'Ein Outfit gespeichert', '{count} Outfits gespeichert')}
            </Txt>
            <AskFriendsLink outfitCount={outfits.length} />
          </View>
          <View style={styles.grid}>
            {outfits.map((o) => {
              const items = o.garmentIds.flatMap((id) => byId.get(id) ?? []);
              return (
                <View key={o.id} style={styles.item}>
                  <Pressable
                    testID={`saved-outfit-${o.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('{name} im Studio öffnen', { name: o.name ?? t('Outfit') })}
                    onPress={() => open(o)}
                    style={({ pressed }) => pressed && { opacity: opacity.pressed }}>
                    <OutfitCollage garments={items} aspect={TILE_ASPECT} style={styles.collage} />
                  </Pressable>
                  <View style={styles.meta}>
                    <View style={{ flex: 1 }}>
                      <Txt variant="button" numberOfLines={1}>
                        {o.name ?? t('Outfit')}
                      </Txt>
                      <Txt variant="caption" numberOfLines={1}>
                        {[occasionLabel(o.occasion, customOccasions), tp(items.length, '{count} Teil', '{count} Teile')].filter(Boolean).join(', ')}
                      </Txt>
                    </View>
                    <IconButton testID={`saved-outfit-delete-${o.id}`} icon="trash-outline" size={iconSize.sm} color={colors.textMuted} label={t('Outfit löschen')} onPress={() => void remove(o)} />
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.md, paddingBottom: spacing.xxl, flexGrow: 1 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.lg, gap: spacing.md },
  item: { width: '47%', flexGrow: 1, maxWidth: '50%', marginBottom: spacing.sm },
  collage: { borderRadius: radius.lg },
  meta: { flexDirection: 'row', alignItems: 'center', paddingTop: spacing.xs },
});
