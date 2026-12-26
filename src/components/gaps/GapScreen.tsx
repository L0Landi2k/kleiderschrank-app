import { useAssets } from 'expo-asset';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { OutfitCollage } from '@/components/outfit/OutfitCollage';
import { Button, Card, Notice, TextLink, Chip, EmptyState, IconButton, Screen, SectionTitle, Txt } from '@/components/ui';
import { fitsWardrobe } from '@/domain/gender';
import type { Garment, WardrobeType } from '@/domain/types';
import { gapLooks, isGapId, wardrobeGaps, type WardrobeGap } from '@/domain/wardrobeGaps';
import { t } from '@/i18n';
import { useTrackSeen } from '@/services/metrics';
import { usePartnerOffers } from '@/services/partners';
import { useWardrobe } from '@/store/wardrobe';
import { colors, opacity, radius, sizes, spacing } from '@/theme';

import { GapImage } from './GapImage';
import { gapImage } from './gapImages';
import { OfferList } from './OfferList';

/** Alle Lücken, nicht nur die drei der Übersicht (der Link soll auch später noch passen). */
const ALL = 99;
const PARTNER_TILES = 12;

/** Ein fehlendes Basic: Beispielbild, Outfits mit eigenen Teilen, passende Teile und (mit Shop-Partnern) Angebote. */
export function GapScreen({ id }: { id: string }) {
  const hydrated = useWardrobe((s) => s.hydrated);
  const garments = useWardrobe((s) => s.garments);
  const type = useWardrobe((s) => s.profile.wardrobeType);
  const gap = wardrobeGaps(garments, type, ALL).find((g) => g.id === id);
  const saved = useWardrobe((s) => !!s.profile.gapsSaved?.includes(id));
  const setProfile = useWardrobe((s) => s.setProfile);
  const toggleSaved = () => {
    const { gapsSaved = [], gapsHidden } = useWardrobe.getState().profile;
    // Wer merkt, will den Vorschlag sehen: Ausblenden aufheben.
    setProfile(saved ? { gapsSaved: gapsSaved.filter((g) => g !== id) } : { gapsSaved: [...gapsSaved, id], gapsHidden: without(gapsHidden, id) });
  };
  const offers = usePartnerOffers(isGapId(id) ? [id] : [], type);
  useTrackSeen('gap_open', id, !!gap);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/?view=check' as never));

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="gap-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} />
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
          {t('Was dir fehlt')}
        </Txt>
        {gap ? (
          <IconButton testID="gap-save" icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? t('Gemerkt, nicht mehr merken') : t('Merken')} onPress={toggleSaved} />
        ) : (
          <View style={{ width: sizes.icon }} />
        )}
      </View>
      {gap ? (
        <GapDetail gap={gap} type={type} garments={garments.filter((g) => !g.archivedAt && fitsWardrobe(g, type))} offers={<OfferList offers={offers[gap.id] ?? []} />} />
      ) : hydrated ? (
        <EmptyState
          icon="checkmark-circle-outline"
          title={t('Hier fehlt dir nichts mehr')}
          text={t('Dieses Basic hast du inzwischen im Schrank, oder es passt zu wenigen deiner Teile.')}
          action={<Button testID="gap-empty-back" label={t('Zurück')} onPress={back} />}
        />
      ) : null}
    </Screen>
  );
}

const without = <T,>(map: Record<string, T> | undefined, id: string) => Object.fromEntries(Object.entries(map ?? {}).filter(([k]) => k !== id));

/** „Habe ich schon“ und „Kein Interesse“; danach steht dort, was passiert ist, mit Rückgängig. */
function GapChoice({ id }: { id: string }) {
  const choice = useWardrobe((s) => s.profile.gapsHidden?.[id]);
  const setProfile = useWardrobe((s) => s.setProfile);
  const hide = (why: 'owned' | 'no') => {
    const { gapsHidden, gapsSaved } = useWardrobe.getState().profile;
    setProfile({ gapsHidden: { ...gapsHidden, [id]: why }, gapsSaved: gapsSaved?.filter((g) => g !== id) });
  };
  const undo = <TextLink testID="gap-undo" label={t('Rückgängig')} onPress={() => setProfile({ gapsHidden: without(useWardrobe.getState().profile.gapsHidden, id) })} />;
  if (!choice)
    return (
      <View style={styles.choices}>
        <Chip testID="gap-owned" style={styles.choice} icon="checkmark" label={t('Habe ich schon')} onPress={() => hide('owned')} />
        <Chip testID="gap-no" style={styles.choice} icon="close" label={t('Kein Interesse')} onPress={() => hide('no')} />
      </View>
    );
  return (
    <View style={styles.chosen}>
      <Notice
        tone="info"
        icon="checkmark-circle-outline"
        text={choice === 'owned' ? t('Schön. Mit einem Foto im Schrank plant Tuckly es in deine Outfits ein.') : t('Alles klar, das schlagen wir dir nicht mehr vor.')}
        action={undo}
        style={styles.notice}
      />
      {choice === 'owned' ? <Button testID="gap-add" icon="camera-outline" label={t('Teil hinzufügen')} onPress={() => router.push('/add')} /> : null}
    </View>
  );
}

function GapDetail({ gap, type, garments, offers }: { gap: WardrobeGap; type?: WardrobeType; garments: Garment[]; offers: React.ReactNode }) {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const partners = gap.partnerIds.slice(0, PARTNER_TILES).flatMap((id) => byId.get(id) ?? []);
  const looks = gapLooks(gap, garments);
  const image = gapImage(gap.id, type);
  // Lokale Datei des Beispielbilds: Die Collage erwartet eine Adresse wie bei eigenen Teilen.
  const [assets] = useAssets([image.source]);
  const uri = assets?.[0]?.localUri ?? assets?.[0]?.uri;
  const sample = uri ? sampleGarment(gap, uri, image.aspect) : null;
  return (
    <ScrollView contentContainerStyle={styles.scroll} testID="gap-scroll">
      <View style={styles.pad}>
        <GapImage id={gap.id} type={type} label={gap.label} aspect={1.1} style={styles.hero} />
        <Txt variant="headline">{gap.label}</Txt>
        <Txt muted>{t('Passt in Farbe und Stil zu {count} deiner Teile.', { count: gap.partners })}</Txt>
        <GapChoice id={gap.id} />
      </View>

      {sample && looks.length ? (
        <>
          <SectionTitle>{t('So würdest du es tragen')}</SectionTitle>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {looks.map((look, i) => (
              <View key={look.map((g) => g.id).join()} style={styles.look} testID={`gap-look-${i}`}>
                <OutfitCollage garments={[sample, ...look]} aspect={3 / 4} style={styles.lookTile} />
              </View>
            ))}
          </ScrollView>
        </>
      ) : null}

      {offers}

      <SectionTitle>{t('Passt zu diesen Teilen')}</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {partners.map((g) => (
          <Pressable
            key={g.id}
            testID={`gap-partner-${g.id}`}
            accessibilityRole="button"
            accessibilityLabel={t('{name} öffnen', { name: g.name })}
            onPress={() => router.push(`/garment/${g.id}`)}
            style={({ pressed }) => [styles.partner, pressed && { opacity: opacity.pressed }]}>
            <GarmentImage garment={g} style={styles.partnerTile} />
            <Txt variant="caption" numberOfLines={2}>
              {g.name}
            </Txt>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.pad}>
        <Card soft style={styles.tryOn}>
          <Txt variant="title">{t('Schon eins gefunden?')}</Txt>
          <Txt variant="small" muted>
            {t('Mach einen Screenshot aus dem Shop. Tuckly zieht es dir an und sagt, ob es zu deinem Schrank passt.')}
          </Txt>
          <Button testID="gap-try-on" icon="camera-outline" label={t('Vor dem Kauf anprobieren')} onPress={() => router.push('/shop')} />
        </Card>
      </View>
    </ScrollView>
  );
}

/** Das Basic als Teil für die Collage (wird nie gespeichert). */
function sampleGarment(gap: WardrobeGap, imageUri: string, aspect: number): Garment {
  return {
    id: `gap-${gap.id}`,
    createdAt: 0,
    imageUri,
    aspect,
    category: gap.category,
    subcategory: gap.label,
    name: gap.label,
    colors: [],
    pattern: 'solid',
    fit: 'regular',
    seasons: [],
    occasions: [],
    formality: 3,
    styleTags: [],
    favorite: false,
    wearCount: 0,
  };
}

const LOOK_WIDTH = 210;

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, minHeight: sizes.control },
  scroll: { paddingBottom: spacing.xxl * 2 },
  pad: { paddingHorizontal: spacing.lg, gap: spacing.xs },
  hero: { borderRadius: radius.lg, marginBottom: spacing.md },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingTop: spacing.md },
  choice: { minHeight: sizes.icon },
  notice: { marginHorizontal: 0 },
  chosen: { gap: spacing.sm, paddingTop: spacing.md },
  row: { paddingHorizontal: spacing.lg, gap: spacing.md },
  look: { width: LOOK_WIDTH },
  lookTile: { borderRadius: radius.lg, backgroundColor: colors.tile },
  partner: { width: sizes.thumb, gap: spacing.xs },
  partnerTile: { borderRadius: radius.md },
  tryOn: { marginTop: spacing.xl, gap: spacing.sm },
});
