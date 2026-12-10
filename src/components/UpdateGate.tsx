import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Txt } from '@/components/ui';
import { t } from '@/i18n';
import { applyUpdate, claimAutoApply, fetchNewUpdate, updatesEnabled } from '@/services/updates';
import { colors, radius, shadow, spacing } from '@/theme';

/** So lange darf die Update-Suche den Start höchstens aufhalten. */
const STARTUP_WAIT_MS = 6000;
/** Mindestabstand zwischen zwei Prüfungen beim Zurückkehren in die App. */
const RECHECK_MS = 60_000;

/**
 * Hält die App aktuell:
 * - Beim Start wird nach einer neuen Version gesucht. Liegt sie rechtzeitig vor,
 *   startet die App direkt damit (der Startbildschirm bleibt so lange stehen).
 * - Kommt die App später wieder in den Vordergrund, wird erneut geprüft. Dann
 *   erscheint nur ein Hinweis mit Knopf, damit keine Eingabe verloren geht
 *   (auch die Rückkehr aus Kamera oder Galerie zählt als „Vordergrund“).
 */
export function useUpdateGate(): { startupDone: boolean; ready: boolean; apply: () => void } {
  const [startupDone, setStartupDone] = useState(() => !updatesEnabled());
  const [ready, setReady] = useState(false);
  const lastCheck = useRef(0);

  useEffect(() => {
    if (!updatesEnabled()) return;
    let waiting = true;
    const timer = setTimeout(() => {
      waiting = false;
      setStartupDone(true);
    }, STARTUP_WAIT_MS);
    lastCheck.current = Date.now();
    void fetchNewUpdate().then(async (isNew) => {
      clearTimeout(timer);
      if (isNew && waiting && (await claimAutoApply())) {
        void applyUpdate();
        return;
      }
      if (isNew) setReady(true);
      setStartupDone(true);
    });

    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || Date.now() - lastCheck.current < RECHECK_MS) return;
      lastCheck.current = Date.now();
      void fetchNewUpdate().then((isNew) => {
        if (isNew) setReady(true);
      });
    });
    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, []);

  return { startupDone, ready, apply: () => void applyUpdate() };
}

/** Hinweis „Neue Version bereit“ am oberen Rand. */
export function UpdateBanner({ visible, onApply }: { visible: boolean; onApply: () => void }) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <View style={[styles.banner, { top: insets.top + spacing.sm }]} testID="update-banner" accessibilityRole="alert">
      <Txt variant="small" style={styles.text}>
        {t('Neue Version bereit')}
      </Txt>
      <Button testID="update-apply" small variant="outline" label={t('Jetzt laden')} icon="refresh" onPress={onApply} />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.xs,
    paddingVertical: spacing.xs,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    ...shadow.lg,
  },
  text: { flex: 1, fontWeight: '600', color: colors.onAccent },
});
