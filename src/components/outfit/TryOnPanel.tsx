import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { IconButton, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { isStudioAvailable } from '@/services/studio';
import { createTryOn, prefetchTryOn, tryOnKey, useTryOn } from '@/services/studio/tryOn';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

import { TryOnProgress } from './TryOnProgress';

/**
 * Virtuelle Anprobe als Kachel: zeigt das getragene Outfit oder einen Knopf
 * zum Erzeugen. Auf „Heute“ werden die obersten Vorschläge automatisch angezogen.
 */
export function TryOnPanel({
  garments,
  style,
  testID = 'tryon',
  auto = false,
  autoStart = false,
  prefetch,
}: {
  garments: Garment[];
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * Studio-Modus: erzeugt die Anprobe selbst, sobald eine Kombination kurz
   * stehen bleibt, und lässt Wischgesten zur Fläche darunter durch. Bis das
   * Bild da ist, bleibt die Fläche darunter sichtbar.
   */
  auto?: boolean;
  /** Heute: sofort anprobieren, ohne Tippen (für die obersten Vorschläge). */
  autoStart?: boolean;
  /** Wahrscheinlich nächste Kombination, die nach Fertigstellung vorab erzeugt wird. */
  prefetch?: Garment[];
}) {
  useSettings((s) => s.geminiKey);
  const bodyUri = useWardrobe((s) => s.profile.mannequinUri);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
  );
  const result = useTryOn((s) => s.results[key]);
  const startedAt = useTryOn((s) => s.running[key]);
  const running = !!startedAt;
  const error = useTryOn((s) => s.errors[key]);
  const available = isStudioAvailable();

  const start = (force = false) => {
    createTryOn(garments, { force }).catch(() => undefined);
  };

  // Automatisch anprobieren: im Studio, wenn man ~1,5 s auf einer Kombination
  // bleibt (jede Erzeugung kostet), auf „Heute“ sofort.
  useEffect(() => {
    if ((!auto && !autoStart) || !available || result || running || error || garments.length === 0) return;
    const timer = setTimeout(
      () => {
        createTryOn(garments).catch(() => undefined);
      },
      auto ? AUTO_DELAY_MS : 0,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, autoStart, available, key, !!result, running, !!error]);

  // Ist diese Kombination fertig, die wahrscheinlich nächste vorbereiten.
  const prefetchKey = prefetch?.map((g) => g.id).join('+');
  useEffect(() => {
    if (!prefetch || !available || !result || running) return;
    const timer = setTimeout(() => prefetchTryOn(prefetch), PREFETCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefetchKey, available, !!result, running]);

  if (auto) {
    return (
      <View testID={testID} style={[styles.autoBox, style]} pointerEvents="box-none">
        {result ? (
          <View style={styles.autoImage} pointerEvents="none">
            <Image source={{ uri: result.uri }} style={styles.image} contentFit="contain" transition={200} accessibilityLabel="Outfit angezogen" />
          </View>
        ) : null}
        {running || error || (!result && available) ? (
          <View style={[styles.pill, running && styles.pillWide]} pointerEvents="none" testID={`${testID}-status`}>
            {startedAt ? (
              <TryOnProgress startedAt={startedAt} light testID={`${testID}-progress`} />
            ) : (
              <Txt variant="caption" style={{ color: colors.onAccent }} numberOfLines={2}>
                {error ? error : 'Gleich angezogen…'}
              </Txt>
            )}
          </View>
        ) : null}
        {result && !running ? (
          <IconButton
            testID={`${testID}-regenerate`}
            icon="refresh"
            size={18}
            label="Anprobe neu erzeugen"
            floating
            style={styles.regen}
            onPress={() => start(true)}
          />
        ) : null}
      </View>
    );
  }

  return (
    <View testID={testID} style={[styles.box, style]}>
      {result ? (
        <>
          <Image
            source={{ uri: result.uri }}
            style={styles.image}
            contentFit="cover"
            transition={150}
            accessibilityLabel="Outfit angezogen"
          />
          {startedAt ? (
            <View style={styles.overlay}>
              <TryOnProgress startedAt={startedAt} testID={`${testID}-progress`} />
            </View>
          ) : available ? (
            <IconButton
              testID={`${testID}-regenerate`}
              icon="refresh"
              size={18}
              label="Anprobe neu erzeugen"
              filled
              style={styles.regen}
              onPress={() => start(true)}
            />
          ) : null}
        </>
      ) : startedAt ? (
        <View style={styles.center}>
          <Ionicons name="body-outline" size={28} color={colors.textFaint} />
          <TryOnProgress startedAt={startedAt} testID={`${testID}-progress`} />
        </View>
      ) : available ? (
        <Pressable
          testID={`${testID}-generate`}
          accessibilityRole="button"
          accessibilityLabel="Anprobe erzeugen: Outfit angezogen zeigen"
          onPress={() => start()}
          style={({ pressed }) => [styles.center, pressed && { opacity: 0.6 }]}>
          <View style={styles.cta}>
            <Ionicons name="body-outline" size={24} color={colors.onAccent} />
          </View>
          <Txt variant="label" center>
            Anprobe
          </Txt>
          <Txt variant="caption" center>
            {bodyUri ? 'Mit deinem Foto aus dem Studio' : 'Mit Modell. Eigenes Foto im Studio hinterlegen'}
          </Txt>
          {error ? (
            <Txt variant="caption" center style={{ color: colors.dislike }}>
              {error}
            </Txt>
          ) : null}
        </Pressable>
      ) : (
        <View style={styles.center}>
          <View style={styles.ctaMuted}>
            <Ionicons name="body-outline" size={22} color={colors.textMuted} />
          </View>
          <Txt variant="caption" center>
            Anprobe: Google-Schlüssel unter Profil → Shop-Fotos hinterlegen
          </Txt>
        </View>
      )}
    </View>
  );
}

const AUTO_DELAY_MS = 1500;
/** Kurz warten, ob weitergewischt wird, bevor die nächste Kombination vorbereitet wird. */
const PREFETCH_DELAY_MS = 1500;

const styles = StyleSheet.create({
  autoBox: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  autoImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg },
  pill: {
    position: 'absolute',
    top: spacing.md,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: '80%',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    backgroundColor: colors.overlay,
  },
  pillWide: { width: '60%', paddingVertical: spacing.sm },
  box: { backgroundColor: colors.tile, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: spacing.md, backgroundColor: colors.overlayLight },
  cta: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaMuted: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  regen: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, width: 44, height: 44 },
});
