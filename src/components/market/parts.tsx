import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import { formatCents } from '@/domain/market';
import { t, tp } from '@/i18n';
import { listingPhoto } from '@/services/market';
import { colors, radius, spacing } from '@/theme';

/** Kopfzeile mit Zurück-Knopf (wie in der Shop-Anprobe). */
export function TopBar({ title, testID, fallback = '/' }: { title: string; testID: string; fallback?: string }) {
  const router = useRouter();
  return (
    <View style={styles.topBar}>
      <IconButton
        testID={`${testID}-back`}
        icon="chevron-back"
        size={26}
        label={t('Zurück')}
        onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback as never))}
        style={styles.iconBtn}
      />
      <Txt variant="title" style={{ flex: 1 }} numberOfLines={1}>
        {title}
      </Txt>
      <View style={styles.iconBtn} />
    </View>
  );
}

/** Foto eines Inserats (lädt mit Anmeldung vom Server). */
export function ListingPhoto({ id, n, style, contain }: { id: string; n: number; style?: StyleProp<ViewStyle>; contain?: boolean }) {
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    listingPhoto(id, n)
      .then((u) => alive && setUri(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [id, n]);
  return (
    <View style={[styles.photo, style]}>
      {uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit={contain ? 'contain' : 'cover'} accessibilityIgnoresInvertColors />
      ) : failed ? null : (
        <ActivityIndicator color={colors.textFaint} />
      )}
    </View>
  );
}

export function PriceLine({ priceCents, shippingCents }: { priceCents: number; shippingCents: number }) {
  return (
    <Txt variant="caption">
      {formatCents(priceCents)} {shippingCents ? t('+ {shipping} Versand', { shipping: formatCents(shippingCents) }) : t('· Versand inklusive')}
    </Txt>
  );
}

/** Echte Fotos aufnehmen oder wählen (Reklamation: nur Kamera). */
export async function pickPhotos(source: 'camera' | 'library', max: number): Promise<string[]> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.85, allowsMultipleSelection: source === 'library', selectionLimit: max };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error(t('Ohne Kamerazugriff geht es leider nicht. Bitte in den Einstellungen erlauben.'));
  }
  const result = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (result.canceled) return [];
  return result.assets.slice(0, max).map((a) => a.uri);
}

/** Reihe kleiner Vorschaubilder mit Entfernen-Knopf. */
export function PhotoStrip({ uris, onRemove, testID }: { uris: string[]; onRemove: (i: number) => void; testID: string }) {
  if (!uris.length) return null;
  return (
    <View style={styles.strip}>
      {uris.map((u, i) => (
        <Pressable
          key={`${u}-${i}`}
          testID={`${testID}-${i}`}
          accessibilityRole="button"
          accessibilityLabel={t('Foto {number} entfernen', { number: i + 1 })}
          onPress={() => onRemove(i)}
          style={styles.thumb}>
          <Image source={{ uri: u }} style={StyleSheet.absoluteFill} contentFit="cover" />
          <View style={styles.thumbX}>
            <Txt variant="caption" style={{ color: colors.onAccent }}>
              ✕
            </Txt>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** „noch 2 Tage 4 Stunden“ */
export function timeLeft(deadline: number | null, now = Date.now()): string | null {
  if (deadline == null) return null;
  const ms = deadline - now;
  if (ms <= 0) return t('Frist abgelaufen, wird gleich automatisch erledigt');
  const h = Math.floor(ms / 3_600_000);
  if (h >= 48) return tp(Math.floor(h / 24), 'noch {count} Tag', 'noch {count} Tage');
  if (h >= 1) return tp(h, 'noch {count} Stunden', 'noch {count} Stunden');
  return tp(Math.max(1, Math.round(ms / 60_000)), 'noch {count} Minuten', 'noch {count} Minuten');
}

const styles = StyleSheet.create({
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, minHeight: 52, gap: spacing.xs },
  iconBtn: { width: 44, height: 44 },
  photo: { backgroundColor: colors.surface, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  strip: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  thumb: { width: 72, height: 72, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: colors.surface },
  thumbX: { position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
