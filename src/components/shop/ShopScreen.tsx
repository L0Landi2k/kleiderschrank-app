import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, IconButton, Notice, Screen, Txt } from '@/components/ui';
import { formatPrice } from '@/domain/catalog';
import type { ShopProductInfo } from '@/domain/shopProduct';
import { t } from '@/i18n';
import { isShopTryOnAvailable, startShopTryOn, useShopTryOns, type ShopTryOn } from '@/services/shop/tryOn';
import { prewarmRemover } from '@/services/background/remover';
import { shareInAvailable } from '@/services/shareIn';
import { SHOP_KEEP_DAYS } from '@/domain/shopRetention';
import { useSettings } from '@/store/settings';
import { colors, MAX_CONTENT_WIDTH, radius, spacing } from '@/theme';

import { ShopThumb, SizeFields, VerdictBadge } from './parts';

/** Höchstzahl Screenshots auf einmal. */
const MAX_PICK = 5;

const STATUS_TEXT: Record<ShopTryOn['status'], string> = {
  analyzing: t('Wird erkannt …'),
  dressing: t('Wird angezogen …'),
  done: '',
  error: t('Fehlgeschlagen'),
};

function parseProduct(raw: string | undefined): ShopProductInfo | undefined {
  if (!raw) return undefined;
  try {
    const value = JSON.parse(raw) as unknown;
    return value && typeof value === 'object' ? (value as ShopProductInfo) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Shop-Anprobe: Screenshots aus Online-Shops wählen, Liste der bisherigen Anproben und Merkliste.
 * Deep Link (Browser-Erweiterung): `/shop?image=<URL oder data-URI>&product=<JSON>` startet direkt.
 */
export function ShopScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ image?: string; product?: string }>();
  const items = useShopTryOns((s) => s.items);
  useSettings((s) => s.apiKey);
  useSettings((s) => s.geminiKey);
  const available = isShopTryOnAvailable();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | undefined>();
  const linkHandled = useRef(false);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/studio' as never));

  useEffect(() => {
    prewarmRemover();
  }, []);

  // Übergabe per Link: einmal starten und direkt zum Ergebnis.
  useEffect(() => {
    if (linkHandled.current || typeof params.image !== 'string' || !params.image || !available) return;
    linkHandled.current = true;
    startShopTryOn({ imageUri: params.image, product: parseProduct(params.product) })
      .then((id) => router.replace(`/shop/${id}` as never))
      .catch((e) => setMessage(e instanceof Error ? e.message : t('Das Bild konnte nicht übernommen werden.')));
  }, [params.image, params.product, available, router]);

  const pick = async () => {
    setBusy(true);
    setMessage(undefined);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_PICK,
        orderedSelection: true,
        quality: 0.95,
      });
      if (result.canceled || !result.assets.length) return;
      const ids: string[] = [];
      for (const asset of result.assets.slice(0, MAX_PICK)) ids.push(await startShopTryOn({ imageUri: asset.uri }));
      if (ids.length === 1) router.push(`/shop/${ids[0]}` as never);
    } catch (e) {
      setMessage(t('Die Screenshots konnten nicht übernommen werden. {error}', { error: e instanceof Error ? e.message : '' }).trim());
    } finally {
      setBusy(false);
    }
  };

  const saved = items.filter((i) => i.saved && !i.adoptedId);
  const recent = items.filter((i) => !i.saved || i.adoptedId);

  return (
    <Screen>
      <View style={styles.topBar}>
        <IconButton testID="shop-back" icon="chevron-back" size={26} label={t('Zurück')} onPress={back} style={styles.iconBtn} />
        <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
          {t('Shop-Anprobe')}
        </Txt>
        <View style={styles.iconBtn} />
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" testID="shop-list">
        <Txt variant="headline">{t('Aus dem Shop anprobieren')}</Txt>
        <Txt muted>
          {t(
            'Mach einen Screenshot vom Teil bei H&M, Zara oder einem anderen Shop. Wir ziehen es deinem Modell an, kombinieren es mit deinen Teilen und sagen dir ehrlich, wie es zu deinem Schrank passt.',
          )}
        </Txt>

        {!available ? (
          <Notice text={t('Für die Shop-Anprobe braucht es den KI-Zugang und den Google-Schlüssel (Profil → KI-Zugang und Shop-Fotos).')} />
        ) : null}
        {message ? <Notice tone="error" icon="alert-circle-outline" text={message} /> : null}

        <Button
          testID="shop-pick"
          label={t('Screenshot wählen')}
          icon="images-outline"
          onPress={() => void pick()}
          loading={busy}
          disabled={!available}
          style={styles.cta}
        />
        <Txt variant="caption" center>
          {t('Bis zu {max} Screenshots auf einmal. Jede Anprobe zählt zu deinen Anproben.', { max: MAX_PICK })}
        </Txt>
        {shareInAvailable() ? (
          <Txt variant="caption" center testID="shop-share-tip">
            {t('Noch schneller: Im Shop oder in der Shop-App auf „Teilen“ tippen und den Kleiderschrank wählen.')}
          </Txt>
        ) : null}

        <View style={styles.section}>
          <Txt variant="label">{t('Deine Größe')}</Txt>
          <Txt variant="caption">{t('Für den Größenhinweis, wenn der Shop Angaben zur Passform macht.')}</Txt>
          <SizeFields />
        </View>

        {saved.length ? (
          <View style={styles.section}>
            <Txt variant="label">{t('Merkliste')}</Txt>
            {saved.map((i) => (
              <Row key={i.id} item={i} onPress={() => router.push(`/shop/${i.id}` as never)} />
            ))}
          </View>
        ) : null}

        {recent.length ? (
          <View style={styles.section}>
            <Txt variant="label">{t('Zuletzt anprobiert')}</Txt>
            <Txt variant="caption">{t('Ohne Merken räumen wir Anproben nach {days} Tagen weg.', { days: SHOP_KEEP_DAYS })}</Txt>
            {recent.map((i) => (
              <Row key={i.id} item={i} onPress={() => router.push(`/shop/${i.id}` as never)} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Row({ item, onPress }: { item: ShopTryOn; onPress: () => void }) {
  const title = item.product.name ?? item.fields?.name ?? t('Screenshot');
  const meta = [item.product.brand, item.product.price != null ? formatPrice(item.product.price) : undefined].filter(Boolean).join(' · ');
  return (
    <Pressable
      testID={`shop-item-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={t('{title} öffnen', { title })}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}>
      <ShopThumb item={item} size={60} />
      <View style={styles.rowBody}>
        <Txt variant="button" numberOfLines={2}>
          {title}
        </Txt>
        {meta ? <Txt variant="caption">{meta}</Txt> : null}
        {item.adoptedId ? (
          <Txt variant="caption" style={{ color: colors.like }}>
            {t('Im Schrank')}
          </Txt>
        ) : item.status === 'done' && item.feedback ? (
          <VerdictBadge verdict={item.feedback.verdict} score={item.feedback.score} />
        ) : (
          <Txt variant="caption" style={item.status === 'error' ? { color: colors.dislike } : undefined}>
            {STATUS_TEXT[item.status]}
          </Txt>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52, gap: spacing.xs },
  iconBtn: { width: 44, height: 44 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl * 2, gap: spacing.sm, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  cta: { marginTop: spacing.md },
  section: { marginTop: spacing.xl, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md, alignItems: 'center', paddingVertical: spacing.sm, borderRadius: radius.md },
  rowBody: { flex: 1, gap: spacing.xs },
});
