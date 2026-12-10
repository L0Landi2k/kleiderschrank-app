import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { GarmentImage } from '@/components/GarmentImage';
import { TryOnProgress } from '@/components/outfit/TryOnProgress';
import { Button, EmptyState, IconButton, Notice, Screen, TextLink, Txt, type IconName } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { formatPrice } from '@/domain/catalog';
import { fitLines, sizeRecommendation } from '@/domain/shopProduct';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { shareFile, shareFileAvailable } from '@/services/shareImage';
import {
  adoptShopItem,
  dressAlone,
  redressShopTryOn,
  removeShopTryOn,
  retryShopTryOn,
  toggleSaved,
  useShopTryOn,
  type ShopTryOn,
} from '@/services/shop/tryOn';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { SizeFields, VerdictBadge } from './parts';

/** Ergebnis einer Shop-Anprobe: angezogen, Urteil, Passform, Übernehmen/Merken. */
export function ShopResultScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const item = useShopTryOn(typeof id === 'string' ? id : undefined);
  const garments = useWardrobe((s) => s.garments);
  const heightCm = useWardrobe((s) => s.profile.heightCm);
  const usualSize = useWardrobe((s) => s.profile.usualSize);
  const [seed, setSeed] = useState(0);
  const [adopting, setAdopting] = useState(false);
  const [adoptError, setAdoptError] = useState<string | undefined>();
  const [sizeOpen, setSizeOpen] = useState(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/shop' as never));

  if (!item) {
    return (
      <Screen>
        <TopBar title={t('Shop-Anprobe')} onBack={back} />
        <EmptyState icon="bag-handle-outline" title={t('Nicht gefunden')} text={t('Diese Anprobe gibt es nicht mehr.')} />
      </Screen>
    );
  }

  const byId = new Map(garments.map((g) => [g.id, g]));
  const partners = item.pairedIds.map((x) => byId.get(x)).filter((g): g is Garment => !!g);
  const similar = (item.feedback?.similarIds ?? []).map((x) => byId.get(x)).filter((g): g is Garment => !!g);
  const busy = item.status === 'analyzing' || item.status === 'dressing';
  const title = item.product.name ?? item.fields?.name ?? t('Shop-Teil');
  const lines = fitLines(item.product.fit);
  const sizeHint = sizeRecommendation(item.product.fit, { heightCm, usualSize });

  const remove = async () => {
    const ok = await confirmAction(t('Anprobe löschen?'), t('„{title}“ wird aus der Liste entfernt.', { title }), t('Löschen'));
    if (!ok) return;
    removeShopTryOn(item.id);
    back();
  };

  const adopt = async () => {
    setAdopting(true);
    setAdoptError(undefined);
    try {
      const gid = await adoptShopItem(item.id);
      router.push(`/garment/${gid}` as never);
    } catch (e) {
      setAdoptError(e instanceof Error ? e.message : t('Übernehmen fehlgeschlagen.'));
    } finally {
      setAdopting(false);
    }
  };

  const otherCombo = () => {
    const next = seed + 1;
    setSeed(next);
    redressShopTryOn(item.id, next);
  };

  return (
    <Screen>
      <TopBar
        title={title}
        onBack={back}
        right={<IconButton testID="shop-delete" icon="trash-outline" label={t('Anprobe löschen')} onPress={() => void remove()} style={styles.iconBtn} />}
      />
      <ScrollView contentContainerStyle={styles.content} testID="shop-result" keyboardShouldPersistTaps="handled">
        <Stage item={item} />

        {item.status === 'error' ? (
          <Notice
            tone="error"
            icon="alert-circle-outline"
            text={item.error ?? t('Das hat nicht geklappt.')}
            action={<TextLink testID="shop-retry" label={t('Erneut')} onPress={() => retryShopTryOn(item.id)} />}
          />
        ) : null}

        {item.fields ? (
          <View style={styles.actionsRow}>
            <Button testID="shop-other-combo" small variant="secondary" icon="shuffle" label={t('Neu kombinieren')} onPress={otherCombo} disabled={busy} style={{ flex: 1 }} />
            <Button testID="shop-alone" small variant="secondary" icon="person-outline" label={t('Nur das Teil')} onPress={() => dressAlone(item.id)} disabled={busy || !partners.length} style={{ flex: 1 }} />
          </View>
        ) : null}

        {item.fields ? (
          <View style={styles.strip} testID="shop-pieces">
            <Piece label={t('Neu')} uri={item.imageUri} name={title} highlight />
            {partners.map((g) => (
              <Pressable key={g.id} onPress={() => router.push(`/garment/${g.id}` as never)} accessibilityRole="button" accessibilityLabel={t('{name} öffnen', { name: g.name })} testID={`shop-partner-${g.id}`}>
                <View style={styles.piece}>
                  <GarmentImage garment={g} style={styles.pieceImage} />
                  <Txt variant="caption" numberOfLines={1}>
                    {g.name}
                  </Txt>
                </View>
              </Pressable>
            ))}
          </View>
        ) : null}

        {item.feedback ? (
          <View style={styles.card} testID="shop-feedback">
            <VerdictBadge verdict={item.feedback.verdict} score={item.feedback.score} testID="shop-verdict" />
            {item.feedback.headline ? <Txt variant="title">{item.feedback.headline}</Txt> : null}
            <FeedbackLine icon="color-palette-outline" label={t('Farben')} text={item.feedback.colors} />
            <FeedbackLine icon="sparkles-outline" label={t('Stil')} text={item.feedback.style} />
            <FeedbackLine
              icon="layers-outline"
              label={t('Kombinierbar')}
              text={
                item.feedback.combinable
                  ? tp(item.feedback.combinable, 'Passt farblich zu {count} Teil aus deinem Schrank.', 'Passt farblich zu {count} Teilen aus deinem Schrank.')
                  : t('Farblich passt bisher kaum etwas aus deinem Schrank dazu.')
              }
            />
            {similar.length ? (
              <View style={styles.similar}>
                <FeedbackLine icon="copy-outline" label={t('Ähnliches hast du schon')} text={similar.map((g) => g.name).join(', ')} />
                <View style={styles.strip}>
                  {similar.map((g) => (
                    <Pressable key={g.id} onPress={() => router.push(`/garment/${g.id}` as never)} accessibilityRole="button" accessibilityLabel={t('{name} öffnen', { name: g.name })} testID={`shop-similar-${g.id}`}>
                      <GarmentImage garment={g} style={styles.pieceImage} />
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {item.fields ? (
          <View style={styles.card} testID="shop-fit">
            <Txt variant="label">{t('Passform und Größe')}</Txt>
            {lines.length ? (
              lines.map((l) => (
                <View key={l} style={styles.bullet}>
                  <Ionicons name="checkmark" size={16} color={colors.highlight} />
                  <Txt variant="small" style={{ flex: 1 }}>
                    {l}
                  </Txt>
                </View>
              ))
            ) : (
              <Txt variant="small" muted>
                {t('Im Screenshot standen keine Angaben zur Passform.')}
              </Txt>
            )}
            {sizeHint ? (
              <Txt variant="small" style={styles.sizeHint} testID="shop-size-hint">
                {t('Empfehlung: {sizeHint}', { sizeHint })}
              </Txt>
            ) : null}
            {sizeOpen || !usualSize ? (
              <SizeFields testIDPrefix="shop-result-size" />
            ) : (
              <TextLink testID="shop-size-edit" label={t('Meine Größe ändern')} onPress={() => setSizeOpen(true)} />
            )}
          </View>
        ) : null}

        {item.fields ? (
          <View style={styles.card}>
            <View style={styles.productRow}>
              <View style={{ flex: 1, gap: spacing.xxs }}>
                <Txt variant="button">{title}</Txt>
                <Txt variant="caption">{[item.product.brand, item.product.price != null ? formatPrice(item.product.price) : undefined].filter(Boolean).join(' · ') || t('Preis unbekannt')}</Txt>
              </View>
              {item.product.url ? <TextLink testID="shop-open-url" label={t('Im Shop')} onPress={() => void Linking.openURL(item.product.url!)} /> : null}
            </View>
          </View>
        ) : null}

        {adoptError ? <Notice tone="error" icon="alert-circle-outline" text={adoptError} /> : null}

        {item.fields ? (
          <View style={styles.footer}>
            {item.adoptedId ? (
              <Button testID="shop-open-garment" label={t('Im Schrank ansehen')} icon="shirt-outline" onPress={() => router.push(`/garment/${item.adoptedId}` as never)} />
            ) : (
              <>
                <Button testID="shop-adopt" label={t('Gekauft: in den Schrank')} icon="checkmark" onPress={() => void adopt()} loading={adopting} />
                <Button
                  testID="shop-save"
                  variant="outline"
                  label={item.saved ? t('Auf der Merkliste') : t('Merken')}
                  icon={item.saved ? 'bookmark' : 'bookmark-outline'}
                  onPress={() => toggleSaved(item.id)}
                />
              </>
            )}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function TopBar({ title, onBack, right }: { title: string; onBack: () => void; right?: React.ReactNode }) {
  return (
    <View style={styles.topBar}>
      <IconButton testID="shop-result-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={onBack} style={styles.iconBtn} />
      <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
        {title}
      </Txt>
      {right ?? <View style={styles.iconBtn} />}
    </View>
  );
}

/** Großes Bild: Anprobe, während des Erkennens der Screenshot. */
function Stage({ item }: { item: ShopTryOn }) {
  const uri = item.tryOnUri ?? (item.status === 'analyzing' || !item.imageUri ? item.screenshotUri : item.imageUri);
  return (
    <View style={styles.stage} testID="shop-stage">
      <Image
        source={{ uri }}
        style={StyleSheet.absoluteFill}
        contentFit={item.tryOnUri ? 'cover' : 'contain'}
        transition={200}
        accessibilityLabel={item.tryOnUri ? t('Anprobe an deinem Modell') : t('Screenshot')}
        testID={item.tryOnUri ? 'shop-tryon-image' : undefined}
      />
      {item.tryOnUri && item.status === 'done' && shareFileAvailable() ? (
        <IconButton
          testID="shop-share"
          icon="share-outline"
          size={20}
          label={t('Anprobe-Bild teilen')}
          floating
          style={styles.stageShare}
          onPress={() => void shareFile(item.tryOnUri!, t('Anprobe teilen')).catch(() => undefined)}
        />
      ) : null}
      {item.status === 'analyzing' ? (
        <View style={styles.stageOverlay}>
          <ActivityIndicator color={colors.onAccent} />
          <Txt variant="small" style={{ color: colors.onAccent }} testID="shop-analyzing">
            {t('Teil wird erkannt und bewertet …')}
          </Txt>
        </View>
      ) : item.status === 'dressing' && item.startedAt ? (
        <View style={styles.stageBottom}>
          <TryOnProgress startedAt={item.startedAt} light testID="shop-progress" />
        </View>
      ) : null}
    </View>
  );
}

function Piece({ label, uri, name, highlight }: { label: string; uri?: string; name: string; highlight?: boolean }) {
  return (
    <View style={styles.piece}>
      <View style={[styles.pieceImage, styles.pieceNew, highlight && { borderColor: colors.highlight }]}>
        {uri ? <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={name} /> : null}
      </View>
      <Txt variant="caption" numberOfLines={1} style={highlight ? { color: colors.highlight, fontWeight: '600' } : undefined}>
        {label}
      </Txt>
    </View>
  );
}

function FeedbackLine({ icon, label, text }: { icon: IconName; label: string; text: string }) {
  if (!text) return null;
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={18} color={colors.text} style={{ marginTop: 1 }} />
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Txt variant="label">{label}</Txt>
        <Txt variant="small">{text}</Txt>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52, gap: spacing.xs },
  iconBtn: { width: 44, height: 44 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.md, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  stage: { width: '100%', aspectRatio: 3 / 4, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.tile },
  stageOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.lg },
  stageShare: { position: 'absolute', top: spacing.sm, right: spacing.sm },
  stageBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay, padding: spacing.lg },
  actionsRow: { flexDirection: 'row', gap: spacing.sm },
  strip: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' },
  piece: { width: 72, gap: spacing.xxs },
  pieceImage: { width: 72, height: 96, borderRadius: radius.sm, overflow: 'hidden' },
  pieceNew: { backgroundColor: colors.tile, borderWidth: 1.5, borderColor: colors.border },
  card: { backgroundColor: colors.canvas, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md },
  line: { flexDirection: 'row', gap: spacing.md, alignItems: 'flex-start' },
  similar: { gap: spacing.sm },
  bullet: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  sizeHint: { fontWeight: '600' },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  footer: { gap: spacing.sm, marginTop: spacing.sm },
});
