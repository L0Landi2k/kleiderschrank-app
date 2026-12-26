import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { FittedPreview, usePreviewReady } from '@/components/studio/FittedPreview';
import { IconButton, Txt } from '@/components/ui';
import type { Garment } from '@/domain/types';
import { t, tp } from '@/i18n';
import { shareFile, shareFileAvailable } from '@/services/shareImage';
import { isStudioAvailable } from '@/services/studio';
import { enqueueFit, fitError, hasFit, isFitQueued, studioBase, useFitQueue } from '@/services/studio/fit';
import { AiBadge } from '@/components/consent/AiBadge';
import { createTryOn, tryOnKey, tryOnStyleKey, tryOnStyling, useTryOn } from '@/services/studio/tryOn';
import { AUTO_TRY_ON_SEEN_MS, autoTryOnAllowed, autoTryOnDelay, autoTryOnResumed, autoTryOnSeen, autoTryOnStarted } from '@/domain/autoTryOn';
import { isoDate } from '@/domain/catalog';
import type { StylingOptions } from '@/domain/styling';
import { tryOnsLeft, useAccount, useFeature } from '@/store/account';
import { TryOnPackHint } from '@/components/account/ExtrasSection';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, iconSize, opacity, radius, shadow, sizes, spacing, stage } from '@/theme';

import { TryOnProgress } from './TryOnProgress';

/**
 * true, wenn die Anprobe-Kachel etwas zu bieten hat: Anprobe eingerichtet, ein fertiges Bild im
 * Zwischenspeicher oder eine laufende Erzeugung. Sonst bleibt nur der Platzhalter-Hinweis.
 */
export function useTryOnShown(garments: Garment[], styling?: StylingOptions): boolean {
  useSettings((s) => s.geminiKey);
  const bodyUri = useWardrobe((s) => s.profile.mannequinUri);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
    tryOnStyleKey(garments, tryOnStyling(garments, styling)),
  );
  const cached = useTryOn((s) => !!s.results[key] || !!s.running[key]);
  // Kostenlose Stufe: Die Anprobe-Kachel steht nur, solange die Kostprobe reicht (oder ein Bild schon da ist).
  const studio = useFeature('studio');
  const status = useAccount((s) => s.status);
  if (!studio && tryOnsLeft(status) <= 0) return cached;
  return cached || isStudioAvailable();
}

/** true, solange für genau dieses Outfit noch kein Foto da ist und keines gescheitert ist (Ladezeichen im Studio). */
export function useTryOnPending(garments: Garment[], styling?: StylingOptions): boolean {
  const bodyUri = useWardrobe((s) => s.profile.mannequinUri);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
    tryOnStyleKey(garments, tryOnStyling(garments, styling)),
  );
  return useTryOn((s) => !!s.running[key] || (!s.results[key] && !s.errors[key]));
}

/** true, solange es nichts Angezogenes zu zeigen gibt (kein Foto, keine Ebenen, nichts läuft): dann reicht ein Knopf auf der Collage. */
export function useTryOnIdle(garments: Garment[], styling?: StylingOptions): boolean {
  const bodyUri = useWardrobe((s) => s.profile.mannequinUri);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
    tryOnStyleKey(garments, tryOnStyling(garments, styling)),
  );
  const busy = useTryOn((s) => !!s.results[key] || !!s.running[key] || !!s.errors[key]);
  return !usePreviewReady(garments) && !busy;
}

/** Hinweis, wenn die Anprobe nicht eingerichtet ist (einmal klein unter der ersten Karte). */
export const TRY_ON_SETUP_HINT = t('Anprobe: Google-Schlüssel unter Profil → Shop-Fotos hinterlegen');

/**
 * Virtuelle Anprobe als Kachel: zeigt das getragene Outfit oder einen Knopf
 * zum Erzeugen. Jede Erzeugung verbraucht eine Anprobe; fertige Bilder bleiben
 * zwischengespeichert und kosten beim erneuten Ansehen nichts.
 */
export function TryOnPanel({
  garments,
  style,
  testID = 'tryon',
  overlay = false,
  autoStart = false,
  autoDelayMs,
  styling,
  idle = false,
  onPhoto,
}: {
  garments: Garment[];
  /** Anlass und Wahl im Studio: bestimmen die Tragweise (Hemd rein/raus …), siehe `domain/styling.ts`. */
  styling?: StylingOptions;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * Studio-Modus: liegt über der Ebenen-Ansicht und zeigt nur Ergebnis bzw.
   * Fortschritt. Gestartet wird über „Anziehen“ im Studio, nie automatisch.
   */
  overlay?: boolean;
  /** Heute: noch nichts zu zeigen (`useTryOnIdle`), statt der Kachel nur der Knopf „Anprobieren“. */
  idle?: boolean;
  /** Heute: „Look des Tages“ sofort anprobieren, ohne Tippen. */
  autoStart?: boolean;
  /** Studio: automatisch anziehen, wenn die Kombination so lange stehen bleibt (ms). */
  autoDelayMs?: number;
  /** Studio: Das Foto zeigt die Bühne selbst (vor der Kulisse); hier nur Fortschritt und Knöpfe. */
  onPhoto?: (uri: string | undefined) => void;
}) {
  useSettings((s) => s.geminiKey);
  // Kostenlose Stufe: sagen, wie viele Anproben der Kostprobe noch da sind (statt aufs gesperrte Studio zu zeigen).
  const studioIncluded = useFeature('studio');
  const accountStatus = useAccount((s) => s.status);
  const tasterLeft = studioIncluded ? null : tryOnsLeft(accountStatus);
  const bodyUri = useWardrobe((s) => s.profile.mannequinUri);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
    tryOnStyleKey(garments, tryOnStyling(garments, styling)),
  );
  const result = useTryOn((s) => s.results[key]);
  const startedAt = useTryOn((s) => s.running[key]);
  const running = !!startedAt;
  const fixing = useTryOn((s) => !!s.fixing[key]);
  // Studio: Das letzte Foto bleibt stehen, bis das neue fertig ist (Teil getauscht, rein/raus), statt dass das
  // Modell zwischendurch in Basiskleidung dasteht.
  const [lastUri, setLastUri] = useState<string>();
  if (overlay && result && result.uri !== lastUri) setLastUri(result.uri);
  const error = useTryOn((s) => s.errors[key]);
  const shownUri = result?.uri ?? (error ? undefined : lastUri);
  useEffect(() => {
    onPhoto?.(overlay ? shownUri : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay, shownUri]);
  const available = isStudioAvailable();
  const plan = tryOnStyling(garments, styling);
  // Sofort-Vorschau aus den Studio-Ebenen (kostenlos), bis die echte Anprobe da ist.
  const fitted = usePreviewReady(garments);
  const previewReady = !overlay && fitted;

  const start = (force = false) => {
    // Wer selbst tippt, will die Fotos: automatische Anprobe wieder an (falls pausiert).
    useTryOn.setState((s) => ({ auto: autoTryOnResumed(s.auto) }));
    createTryOn(garments, { force, ...styling }).catch(() => undefined);
  };

  // Teilen nur auf ausdrückliches Tippen (das Bild kann das eigene Körperfoto zeigen) und nur, wo es geht.
  const shareButton =
    result && !running && shareFileAvailable() ? (
      <IconButton
        testID={`${testID}-share`}
        icon="share-outline"
        size={18}
        label={t('Anprobe-Bild teilen')}
        floating
        style={[styles.share, overlay && styles.shareStudio]}
        onPress={() => void shareFile(result.uri, t('Anprobe teilen')).catch(() => undefined)}
      />
    ) : null;

  // Automatisch anziehen: „Look des Tages“ auf Heute, sobald die Karte kurz stehen bleibt (die Ebenen-Vorschau
  // steht sofort), im Studio nach kurzem Verweilen. Schnelles Weiterblättern, Anlass wechseln oder ein anderer
  // Reiter lösen kein bezahltes Bild aus. Fertige Bilder kommen aus dem Zwischenspeicher.
  const focused = useIsFocused();
  // Fehlende Ebenen, die sich anpassen lassen (Abo mit Studio, keine Demo-Teile, kein Fehler, Warteschlange läuft):
  // Die Karte zeigt so lange die Collage und startet danach wie gewohnt, statt sofort ein bezahltes Foto zu machen.
  const fitStopped = useFitQueue((s) => !!s.stopped);
  const baseKey = studioBase().key;
  const previewComing = !fitted && studioIncluded && !fitStopped && garments.every((g) => hasFit(g, baseKey) || (!g.demo && !fitError(g)));
  // Heute: höchstens ein automatisches Foto am Tag; nach Neumischen/Anlasswechsel der Knopf; Pause ohne Hinschauen.
  // In der Probezeit bleibt alles automatisch.
  const autoLog = useTryOn((s) => s.auto);
  const trial = !!accountStatus?.user.storeTrial || !!accountStatus?.user.introTrial;
  const today = isoDate();
  const dailyAuto = !!autoStart && autoDelayMs == null && !overlay;
  const autoOk = !dailyAuto || autoTryOnAllowed(autoLog, { today, key, trial });
  const delay = autoTryOnDelay({ autoStart: !!autoStart && autoOk, autoDelayMs, previewReady: fitted, focused, requested: overlay, swapped: !!lastUri, previewComing });
  useEffect(() => {
    if (delay == null || !available || result || running || error || garments.length === 0) return;
    const timer = setTimeout(() => {
      if (dailyAuto && !trial) {
        const next = autoTryOnStarted(useTryOn.getState().auto, { today, key });
        useTryOn.setState({ auto: next });
        if (next.paused) return;
      }
      createTryOn(garments, styling).catch(() => undefined);
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [delay, available, key, !!result, running, !!error]);

  // Angesehen = das fertige Foto des Tages stand mindestens 3 s im Blick.
  useEffect(() => {
    if (!dailyAuto || !result || !focused || autoLog.day !== today || autoLog.key !== key || autoLog.seen) return;
    const timer = setTimeout(() => useTryOn.setState((s) => ({ auto: autoTryOnSeen(s.auto, today) })), AUTO_TRY_ON_SEEN_MS);
    return () => clearTimeout(timer);
  }, [dailyAuto, !!result, focused, autoLog.day, autoLog.key, autoLog.seen, today, key]);

  // Fehlende Ebenen dieser Teile anpassen (jedes Teil nur einmal, das passiert ohnehin beim ersten Gebrauch):
  // Danach erscheint das Outfit hier sofort. Demo-Teile nicht (Kosten neuer Konten).
  const missingKey = previewReady || overlay || !available ? '' : garments.map((g) => g.id).join(',');
  useEffect(() => {
    if (!missingKey) return;
    const key = studioBase().key;
    const queue = useFitQueue.getState();
    const ids = garments.filter((g) => !g.demo && !hasFit(g, key) && !fitError(g) && !g.studioPending && !isFitQueued(queue, g.id)).map((g) => g.id);
    if (ids.length) enqueueFit(ids);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);

  // Ehrlich sagen, was passiert: Das Foto stimmt noch nicht und wird auf unsere Kosten ersetzt.
  const fixingPill = (
    <View style={overlay ? styles.stagePill : styles.pill} pointerEvents="none" testID={`${testID}-fixing`} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={overlay ? colors.text : colors.onAccent} />
      <Txt variant="caption" style={overlay ? styles.stagePillText : { color: colors.onAccent, flexShrink: 1 }} numberOfLines={3}>
        {t('Oberteil sitzt noch falsch. Wird kostenlos verbessert …')}
      </Txt>
    </View>
  );

  if (overlay) {
    // Schlägt das neue Foto fehl, zeigt das Studio wieder die Ebenen (die passen immer zur Auswahl).
    return (
      <View testID={testID} style={[styles.autoBox, style]} pointerEvents="box-none">
        {shownUri && !onPhoto ? (
          <View style={styles.autoImage} pointerEvents="none" testID={`${testID}-photo`}>
            <Image source={{ uri: shownUri }} style={styles.image} contentFit="contain" transition={200} accessibilityLabel={t('Outfit angezogen')} />
          </View>
        ) : null}
        {running || error || (!result && available) ? (
          <Pressable
            style={[styles.stagePill, !!error && !running && styles.pillError]}
            disabled={!error || running}
            accessibilityRole={error && !running ? 'button' : undefined}
            onPress={() => start()}
            testID={`${testID}-status`}>
            {startedAt ? (
              <TryOnProgress startedAt={startedAt} testID={`${testID}-progress`} />
            ) : (
              <Txt variant="caption" style={styles.stagePillText} numberOfLines={4}>
                {error ? error : t('Wird angezogen…')}
              </Txt>
            )}
            {error && !running ? (
              <Txt variant="caption" style={{ color: colors.text, fontWeight: '700', textDecorationLine: 'underline' }}>
                {t('Erneut')}
              </Txt>
            ) : null}
          </Pressable>
        ) : null}
        {result && fixing && !running ? fixingPill : null}
        {result && !running && !fixing ? (
          // Beschriftet, weil jedes neue Bild vom Kontingent abgeht.
          <Pressable
            testID={`${testID}-regenerate`}
            accessibilityRole="button"
            accessibilityLabel={t('Neu erzeugen (1 Anprobe)')}
            onPress={() => start(true)}
            style={({ pressed }) => [styles.regenLabel, pressed && { opacity: 0.7 }]}>
            <Ionicons name="refresh" size={15} color={colors.text} />
            <View style={{ flexShrink: 1 }}>
              <Txt variant="caption" numberOfLines={1} style={{ color: colors.text, fontWeight: '600' }}>
                {t('Neu erzeugen')}
              </Txt>
              <Txt variant="caption" numberOfLines={1}>
                {t('kostet 1 Anprobe')}
              </Txt>
            </View>
          </Pressable>
        ) : null}
        {shownUri ? <AiBadge kind="try-on" style={styles.aiBadgeStudio} testID={`${testID}-ai`} /> : null}
        {shareButton}
      </View>
    );
  }

  if (idle) {
    if (!available) return null;
    return (
      <Pressable
        testID={`${testID}-generate`}
        accessibilityRole="button"
        accessibilityLabel={`${t('Anprobe erzeugen: Outfit angezogen zeigen')}${tasterLeft != null ? `. ${tp(tasterLeft, 'Noch 1 Anprobe zum Ausprobieren', 'Noch {count} Anproben zum Ausprobieren')}` : ''}`}
        onPress={() => start()}
        style={({ pressed }) => [styles.idle, pressed && { opacity: opacity.pressed }]}>
        <Ionicons name="body-outline" size={iconSize.sm} color={colors.text} />
        <View style={styles.idleText}>
          <Txt variant="button" numberOfLines={1}>
            {t('Anprobieren')}
          </Txt>
          {tasterLeft != null ? (
            <Txt variant="small" muted numberOfLines={1}>
              {t('noch {count}', { count: tasterLeft })}
            </Txt>
          ) : null}
        </View>
      </Pressable>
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
            accessibilityLabel={t('Outfit angezogen')}
          />
          {startedAt ? (
            <View style={styles.overlay}>
              <TryOnProgress startedAt={startedAt} testID={`${testID}-progress`} />
            </View>
          ) : fixing ? (
            fixingPill
          ) : available ? (
            <IconButton
              testID={`${testID}-regenerate`}
              icon="refresh"
              size={18}
              label={t('Anprobe neu erzeugen')}
              filled
              style={styles.regen}
              onPress={() => start(true)}
            />
          ) : null}
          <AiBadge kind="try-on" style={styles.aiBadge} testID={`${testID}-ai`} />
          {shareButton}
        </>
      ) : previewReady ? (
        <>
          <FittedPreview garments={garments} tuck={plan.tuck} testID={`${testID}-preview`} />
          {startedAt ? (
            <View style={[styles.pill, styles.pillPreview]} pointerEvents="none" testID={`${testID}-status`}>
              <TryOnProgress startedAt={startedAt} light testID={`${testID}-progress`} />
            </View>
          ) : available ? (
            <Pressable
              testID={`${testID}-generate`}
              accessibilityRole="button"
              accessibilityLabel={t('Anprobe erzeugen: Outfit angezogen zeigen')}
              onPress={() => start()}
              style={({ pressed }) => [styles.pill, styles.pillButton, pressed && { opacity: 0.7 }]}>
              <Ionicons name="sparkles" size={14} color={colors.onAccent} />
              <Txt variant="caption" style={{ color: colors.onAccent, fontWeight: '600' }} numberOfLines={2}>
                {error ?? t('Echt anziehen')}
              </Txt>
            </Pressable>
          ) : null}
          <View style={[styles.previewTag]} pointerEvents="none">
            <Txt variant="caption" style={{ color: colors.textMuted }}>
              {t('Vorschau')}
            </Txt>
          </View>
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
          accessibilityLabel={t('Anprobe erzeugen: Outfit angezogen zeigen')}
          onPress={() => start()}
          style={({ pressed }) => [styles.center, pressed && { opacity: 0.6 }]}>
          <View style={styles.cta}>
            <Ionicons name="body-outline" size={24} color={colors.onAccent} />
          </View>
          <Txt variant="label" center>
            {t('Anprobe')}
          </Txt>
          <Txt variant="caption" center>
            {tasterLeft != null ? tp(tasterLeft, 'Noch 1 Anprobe zum Ausprobieren', 'Noch {count} Anproben zum Ausprobieren') : bodyUri ? t('Mit deinem Foto aus dem Studio') : t('Mit Modell. Eigenes Foto im Studio hinterlegen')}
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
            {TRY_ON_SETUP_HINT}
          </Txt>
        </View>
      )}
      {/* Anproben verbraucht: Paket anbieten (nur wenn freigeschaltet und im Store vorhanden). */}
      {error ? <TryOnPackHint testID={`${testID}-pack`} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  idle: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.md,
    // Rechts daneben steht „Freunde fragen“.
    maxWidth: '46%',
    minHeight: sizes.icon,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.bg,
    ...shadow.md,
  },
  idleText: { flexShrink: 1 },
  autoBox: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  autoImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.bg },
  pill: {
    position: 'absolute',
    // Unten, damit die Knöpfe oben („Eigenes Foto“) frei bleiben.
    bottom: spacing.md,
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
  pillError: { minHeight: 44 },
  pillPreview: { width: '90%', paddingVertical: spacing.sm, paddingHorizontal: spacing.sm },
  pillButton: { minHeight: 44, backgroundColor: colors.accent, paddingHorizontal: spacing.md },
  previewTag: {
    position: 'absolute',
    left: spacing.sm,
    top: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xxs,
    borderRadius: 999,
    backgroundColor: colors.overlayLight,
  },
  box: { backgroundColor: colors.tile, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md },
  overlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: spacing.md, backgroundColor: colors.overlayLight },
  cta: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  ctaMuted: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  regen: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, width: 44, height: 44 },
  regenLabel: {
    position: 'absolute',
    left: spacing.lg,
    top: 0,
    maxWidth: '40%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: stage.glass,
  },
  share: { position: 'absolute', left: spacing.sm, bottom: spacing.sm, width: 44, height: 44 },
  aiBadge: { position: 'absolute', left: spacing.sm, top: spacing.sm },
  aiBadgeStudio: { position: 'absolute', left: spacing.md, bottom: spacing.sm },
  shareStudio: { left: spacing.md, bottom: spacing.sm + sizes.iconCircle },
  // Studio: links neben dem Kopf, damit Gesicht und Kleidung frei bleiben.
  stagePill: {
    position: 'absolute',
    left: spacing.lg,
    top: 0,
    width: '40%',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: stage.glass,
    ...shadow.sm,
  },
  stagePillText: { color: colors.text },
});
