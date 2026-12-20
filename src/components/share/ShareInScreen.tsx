import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { Button, EmptyState, IconButton, Notice, Screen, Txt } from '@/components/ui';
import { WardrobeTypeChooser } from '@/components/wardrobe/WardrobeTypeChooser';
import { formatPrice } from '@/domain/catalog';
import { sharedProductPreset } from '@/domain/mailImport';
import type { ShopProductInfo } from '@/domain/shopProduct';
import { t } from '@/i18n';
import { enqueueQuickImport, isQuickImportAvailable } from '@/services/quickImport';
import { downloadSharedImage, readShared, shareInAvailable, type SharedInput } from '@/services/shareIn';
import { resolveLink } from '@/services/shareIn/resolve';
import { isShopTryOnAvailable, startShopTryOn } from '@/services/shop/tryOn';
import { isTripShare, prefillFromDraft, readSharedTrip, tripFormHref } from '@/services/trip/share';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, MAX_CONTENT_WIDTH, radius, spacing, TILE_ASPECT } from '@/theme';

type State =
  | { kind: 'reading' }
  | { kind: 'empty' }
  | { kind: 'images'; uris: string[] }
  | { kind: 'resolving'; url: string }
  | { kind: 'trip'; url?: string }
  | { kind: 'product'; url: string; imageUrl: string; product: ShopProductInfo }
  | { kind: 'noImage'; url: string; product?: ShopProductInfo };

const NO_IMAGE = t('Der Shop gibt das Bild nicht heraus. Mach einfach einen Screenshot vom Teil und wähle ihn hier aus – Name und Link übernehmen wir.');

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\d*\./, '');
  } catch {
    return url;
  }
}

/**
 * „Teilen → Kleiderschrank“ (Android): Ein Bild oder ein Produktlink kommt aus einer anderen App.
 * Vorschau, dann „Anprobieren“ (Shop-Anprobe) oder „In den Schrank“ (Teil hinzufügen).
 */
export function ShareInScreen() {
  const hydrated = useWardrobe((s) => s.hydrated);
  const settingsLoaded = useSettings((s) => s.loaded);
  const wardrobeType = useWardrobe((s) => s.profile.wardrobeType);
  const setProfile = useWardrobe((s) => s.setProfile);
  // Schlüssel beobachten, damit „Anprobieren“ nach dem Laden erscheint.
  useSettings((s) => s.apiKey);
  useSettings((s) => s.geminiKey);
  const available = shareInAvailable();
  const [state, setState] = useState<State>({ kind: 'reading' });
  const [busy, setBusy] = useState<'tryon' | 'wardrobe' | 'pick' | null>(null);
  const [error, setError] = useState<string | undefined>();
  const started = useRef(false);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // Erst lesen, wenn Schrank und Einstellungen geladen sind (sonst fehlen Schranktyp und Schlüssel).
  useEffect(() => {
    if (!available || !hydrated || !settingsLoaded || started.current) return;
    started.current = true;
    void (async () => {
      const items: SharedInput[] = await readShared().catch(() => []);
      const images = items.filter((i): i is Extract<SharedInput, { kind: 'image' }> => i.kind === 'image').map((i) => i.uri);
      const link = items.find((i): i is Extract<SharedInput, { kind: 'link' }> => i.kind === 'link');
      const text = [link?.text, items.find((i): i is Extract<SharedInput, { kind: 'text' }> => i.kind === 'text')?.text].filter(Boolean).join('\n');
      if (!images.length && isTripShare(link?.url, text)) {
        // Reise (Booking.com, Airbnb, Buchungstext): Ort und Daten lesen, dann ins Reise-Formular zum Prüfen.
        setState({ kind: 'trip', url: link?.url });
        const draft = await readSharedTrip({ url: link?.url, text }).catch(() => null);
        const prefill = draft ? await prefillFromDraft(draft).catch(() => null) : null;
        const href = tripFormHref(prefill ?? {});
        router.replace({ pathname: href.pathname, params: { ...(prefill ? href.params : {}), shared: '1' } } as never);
        return;
      }
      if (images.length) {
        setState({ kind: 'images', uris: images });
      } else if (link) {
        setState({ kind: 'resolving', url: link.url });
        try {
          const page = await resolveLink(link.url);
          setState(page.imageUrl ? { kind: 'product', url: link.url, imageUrl: page.imageUrl, product: page.product } : { kind: 'noImage', url: link.url, product: page.product });
        } catch {
          setState({ kind: 'noImage', url: link.url, product: { url: link.url } });
        }
      } else {
        setState({ kind: 'empty' });
      }
    })();
  }, [available, hydrated, settingsLoaded]);

  /** Lokale Bild-URIs (Produktbild aus dem Link vorher laden). */
  const localImages = async (): Promise<string[]> => {
    if (state.kind === 'images') return state.uris;
    if (state.kind === 'product') return [await downloadSharedImage(state.imageUrl)];
    return [];
  };

  const tryOn = async () => {
    setBusy('tryon');
    setError(undefined);
    try {
      const product = state.kind === 'product' ? state.product : undefined;
      const [imageUri] = await localImages();
      const id = await startShopTryOn({ imageUri, product });
      router.replace(`/shop/${id}` as never);
    } catch (e) {
      setError(t('Das hat nicht geklappt. {message}', { message: e instanceof Error ? e.message : '' }).trim());
      setBusy(null);
    }
  };

  /** Link ohne Bild: Screenshot aus der Galerie wählen, Angaben aus dem Link bleiben. */
  const pickScreenshot = async () => {
    if (state.kind !== 'noImage') return;
    setBusy('pick');
    setError(undefined);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.95 });
      if (result.canceled || !result.assets[0]) {
        setBusy(null);
        return;
      }
      const id = await startShopTryOn({ imageUri: result.assets[0].uri, product: { ...state.product, url: state.product?.url ?? state.url } });
      router.replace(`/shop/${id}` as never);
    } catch (e) {
      setError(t('Das hat nicht geklappt. {message}', { message: e instanceof Error ? e.message : '' }).trim());
      setBusy(null);
    }
  };

  const toWardrobe = async () => {
    setBusy('wardrobe');
    setError(undefined);
    try {
      const uris = await localImages();
      // Produktlink: Name, Marke, Preis und Shop-Link vorbelegen (überschreiben die Erkennung aus dem Foto).
      const preset = state.kind === 'product' ? sharedProductPreset(state.product, state.url) : undefined;
      if (uris.length >= 2 && isQuickImportAvailable()) {
        // Mehrere Bilder: im Hintergrund erkennen, der Schrank zeigt den Fortschritt.
        enqueueQuickImport(uris.map((uri) => ({ uri })));
        router.replace('/');
      } else {
        router.replace({ pathname: '/add', params: { images: JSON.stringify(uris), ...(preset ? { preset: JSON.stringify(preset) } : {}) } } as never);
      }
    } catch (e) {
      setError(t('Das Bild konnte nicht geladen werden. {message}', { message: e instanceof Error ? e.message : '' }).trim());
      setBusy(null);
    }
  };

  const top = (
    <View style={styles.topBar}>
      <IconButton testID="share-in-close" icon="close" size={26} label={t('Schließen')} onPress={close} style={styles.close} />
      <Txt variant="label" style={styles.topTitle} numberOfLines={1}>
        {t('Geteilt')}
      </Txt>
      <View style={styles.close} />
    </View>
  );

  let body;
  if (!available) {
    body = (
      <EmptyState
        icon="share-outline"
        title={t('Nicht verfügbar')}
        text={t('Teilen aus anderen Apps geht mit der neuesten App-Version. Hol dir die aktuelle Version, dann taucht Tuckly im Teilen-Menü auf.')}
        action={<Button testID="share-in-home" label={t('Zur Startseite')} icon="home-outline" onPress={() => router.replace('/')} />}
      />
    );
  } else if (!hydrated || !settingsLoaded || state.kind === 'reading' || state.kind === 'resolving' || state.kind === 'trip') {
    body = (
      <View style={styles.center} testID="share-in-loading">
        <ActivityIndicator color={colors.text} />
        <Txt variant="small" muted center>
          {state.kind === 'resolving'
            ? t('Wir sehen uns die Seite an … ({host})', { host: hostOf(state.url) })
            : state.kind === 'trip'
              ? t('Wir lesen deine Reise …')
              : t('Einen Moment …')}
        </Txt>
      </View>
    );
  } else if (!wardrobeType) {
    body = (
      <ScrollView contentContainerStyle={styles.content}>
        <Txt variant="headline">{t('Wessen Kleiderschrank?')}</Txt>
        <Txt muted>{t('Einmal festlegen, danach geht es mit dem geteilten Bild weiter.')}</Txt>
        <WardrobeTypeChooser testIDPrefix="share-in-type" value={undefined} onChange={(type) => setProfile({ wardrobeType: type })} />
      </ScrollView>
    );
  } else if (state.kind === 'empty') {
    body = (
      <EmptyState
        icon="image-outline"
        title={t('Nichts angekommen')}
        text={t('Teile ein Foto, einen Screenshot, den Link einer Produktseite oder eine Reisebuchung mit Tuckly. Videos gehen nicht.')}
        action={<Button testID="share-in-home" label={t('Zur Startseite')} icon="home-outline" onPress={() => router.replace('/')} />}
      />
    );
  } else if (state.kind === 'noImage') {
    const canPick = isShopTryOnAvailable();
    body = (
      <View style={styles.center} testID="share-in-no-image">
        <EmptyState
          icon="link-outline"
          title={state.product?.name ?? hostOf(state.url)}
          text={canPick ? NO_IMAGE : t('Hier kommen wir nicht an das Bild. Teile stattdessen einen Screenshot.')}
          action={
            <View style={styles.actions}>
              {canPick ? (
                <Button
                  testID="share-in-pick"
                  label={t('Screenshot wählen')}
                  icon="images-outline"
                  loading={busy === 'pick'}
                  disabled={!!busy}
                  onPress={() => void pickScreenshot()}
                />
              ) : null}
              <Button testID="share-in-home" variant="secondary" label={t('Schließen')} onPress={close} />
            </View>
          }
        />
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
      </View>
    );
  } else {
    const uris = state.kind === 'images' ? state.uris : [state.imageUrl];
    const product = state.kind === 'product' ? state.product : undefined;
    const single = uris.length === 1;
    const canTryOn = single && isShopTryOnAvailable();
    const meta = product ? [product.brand, product.price != null ? formatPrice(product.price) : undefined].filter(Boolean).join(' · ') : '';
    body = (
      <ScrollView contentContainerStyle={styles.content} testID="share-in-preview">
        <View style={single ? styles.singleWrap : styles.grid}>
          {uris.map((uri, i) => (
            <View key={uri} style={single ? styles.single : styles.thumb}>
              <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel={t('Geteiltes Bild {number}', { number: i + 1 })} />
            </View>
          ))}
        </View>
        {product?.name ? (
          <View style={styles.productText}>
            <Txt variant="title" center numberOfLines={2}>
              {product.name}
            </Txt>
            {meta ? (
              <Txt variant="small" muted center>
                {meta}
              </Txt>
            ) : null}
            {state.kind === 'product' ? <Txt variant="caption">{hostOf(state.url)}</Txt> : null}
          </View>
        ) : (
          <Txt variant="small" muted center>
            {single ? t('Was möchtest du damit machen?') : t('{count} Bilder – sie landen als neue Teile im Schrank.', { count: uris.length })}
          </Txt>
        )}
        {error ? <Notice tone="error" icon="alert-circle-outline" text={error} style={styles.flush} /> : null}
        <View style={styles.actions}>
          {canTryOn ? (
            <Button
              testID="share-in-tryon"
              label={t('Anprobieren')}
              icon="sparkles-outline"
              loading={busy === 'tryon'}
              disabled={!!busy}
              onPress={() => void tryOn()}
            />
          ) : null}
          <Button
            testID="share-in-wardrobe"
            variant={canTryOn ? 'secondary' : 'primary'}
            label={single ? t('In den Schrank') : t('{count} Teile in den Schrank', { count: uris.length })}
            icon="add"
            loading={busy === 'wardrobe'}
            disabled={!!busy}
            onPress={() => void toWardrobe()}
          />
        </View>
        {canTryOn ? (
          <View style={styles.hint}>
            <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
            <Txt variant="caption" style={{ flex: 1 }}>
              {t('Anprobieren: Wir zeigen das Teil mit deinen Sachen und sagen, ob es zu deinem Schrank passt.')}
            </Txt>
          </View>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View testID="share-in-screen" style={{ flex: 1 }}>
        {top}
        {body}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  close: { width: 44, height: 44 },
  topTitle: { flex: 1, textAlign: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl },
  content: { padding: spacing.lg, gap: spacing.lg, width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
  singleWrap: { alignItems: 'center' },
  single: { width: '72%', aspectRatio: TILE_ASPECT, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.tile },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, justifyContent: 'center' },
  thumb: { width: '31%', aspectRatio: TILE_ASPECT, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.tile },
  productText: { gap: spacing.xs, alignItems: 'center' },
  actions: { gap: spacing.sm },
  hint: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  flush: { marginHorizontal: 0 },
});
