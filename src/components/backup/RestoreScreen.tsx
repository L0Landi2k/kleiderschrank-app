import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, TextInput, View } from 'react-native';

import { Button, IconButton, Notice, Screen, Txt } from '@/components/ui';
import { KeyboardScroll } from '@/components/wardrobe/KeyboardScroll';
import { backupDateLabel, cloudPieces, formatRecoveryCode, isCompleteRecoveryCode, plural, type BackupPreview } from '@/domain/backup';
import { t } from '@/i18n';
import { recoverAccount } from '@/services/backend/api';
import {
  cancelRestore,
  previewAccountBackup,
  previewRestore,
  RestoreError,
  resumeRestore,
  startAccountRestore,
  startRestore,
} from '@/services/backup/restore';
import { initAccount } from '@/store/account';
import { useBackup } from '@/store/backup';
import { useWardrobe } from '@/store/wardrobe';
import { colors, radius, spacing, type as typo } from '@/theme';

import { ProgressBar } from './parts';

type Step =
  | { kind: 'code' }
  | { kind: 'checking' }
  | { kind: 'found'; meta: BackupPreview | null }
  | { kind: 'none' }
  | { kind: 'progress' }
  | { kind: 'interrupted' }
  | { kind: 'done'; garments: number; accountOnly?: boolean };

/**
 * Schrank auf einem neuen Handy wiederherstellen: Code eingeben → Vorschau → Wiederherstellen mit Fortschritt → „Willkommen zurück“.
 * `fromAccount`: Sicherung des eigenen Kontos (ohne Code), aus dem Profil bei angehaltener Sicherung.
 */
export function RestoreScreen({ fromAccount }: { fromAccount?: boolean }) {
  const router = useRouter();
  const pendingJob = useBackup((s) => s.restore);
  const [step, setStep] = useState<Step>(() => (useBackup.getState().restore ? { kind: 'interrupted' } : fromAccount ? { kind: 'checking' } : { kind: 'code' }));
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: pendingJob?.total ?? 0 });
  const [busy, setBusy] = useState(false);
  const own = useWardrobe((s) => s.garments.filter((g) => !g.demo).length);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const onProgress = (done: number, total: number) => setProgress({ done, total });

  // Aus dem Profil: Sicherung des eigenen Kontos ohne Code anzeigen.
  useEffect(() => {
    if (step.kind !== 'checking' || !fromAccount) return;
    previewAccountBackup()
      .then((r) => setStep(r.exists ? { kind: 'found', meta: r.meta } : { kind: 'none' }))
      .catch((e: unknown) => {
        setError(e instanceof Error ? e.message : t('Das hat nicht geklappt.'));
        setStep({ kind: 'code' });
      });
  }, [step.kind, fromAccount]);

  const check = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await previewRestore(code);
      setStep(r.exists ? { kind: 'found', meta: r.meta } : { kind: 'none' });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Das hat nicht geklappt.'));
    } finally {
      setBusy(false);
    }
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setStep({ kind: 'progress' });
    try {
      await fn();
      // Eigene Teile zählen (Beispielteile nicht mitrechnen, außer es gibt nur die).
      const all = useWardrobe.getState().garments;
      setStep({ kind: 'done', garments: all.filter((g) => !g.demo).length || all.length });
    } catch (e) {
      const message = e instanceof Error ? e.message : t('Das hat nicht geklappt.');
      setError(message);
      if (e instanceof RestoreError && e.kind === 'no-backup') setStep({ kind: 'none' });
      else if (useBackup.getState().restore) setStep({ kind: 'interrupted' });
      else setStep(fromAccount ? { kind: 'checking' } : { kind: 'code' });
    }
  };

  const restore = () => run(() => (fromAccount ? startAccountRestore(own > 0, onProgress) : startRestore(code, own > 0, onProgress)));

  const done = step.kind === 'done';

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.top}>
        {step.kind === 'progress' || done ? null : <IconButton testID="restore-close" icon="close" size={26} label={t('Schließen')} onPress={close} />}
      </View>
      <KeyboardScroll contentContainerStyle={styles.content} testID="restore-scroll">
        {step.kind === 'code' || step.kind === 'checking' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {t('Handywechsel')}
            </Txt>
            <Txt variant="display">{t('Schrank wiederherstellen')}</Txt>
            <Txt muted>{t('Gib den Wiederherstellungscode von deinem alten Handy ein. Dein Schrank kommt dann mit allen Fotos und Outfits hierher.')}</Txt>
            <TextInput
              testID="restore-code-input"
              accessibilityLabel={t('Wiederherstellungscode')}
              value={code}
              onChangeText={(t) => setCode(formatRecoveryCode(t))}
              placeholder="XXXX-XXXX-XXXX-XXXX"
              placeholderTextColor={colors.textFaint}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              spellCheck={false}
              maxLength={19}
              returnKeyType="go"
              onSubmitEditing={() => isCompleteRecoveryCode(code) && void check()}
              style={styles.codeInput}
            />
            <View style={styles.hint}>
              <Ionicons name="phone-portrait-outline" size={16} color={colors.textMuted} />
              <Txt variant="caption" style={{ flex: 1 }}>
                {t('Den Code findest du auf deinem alten Handy unter Profil → Sicherung → Auf neues Handy umziehen.')}
              </Txt>
            </View>
            {error ? <Notice style={styles.flat} tone="error" icon="alert-circle-outline" text={error} /> : null}
            <View style={styles.actions}>
              <Button
                testID="restore-next"
                label={t('Weiter')}
                disabled={!isCompleteRecoveryCode(code)}
                loading={busy || step.kind === 'checking'}
                onPress={() => void check()}
              />
            </View>
          </>
        ) : null}

        {step.kind === 'found' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {t('Sicherung gefunden')}
            </Txt>
            <Txt variant="display">{step.meta ? t('Dein Schrank vom {date}', { date: backupDateLabel(step.meta.savedAt, Date.now()) }) : t('Dein Schrank')}</Txt>
            <View style={styles.summary} testID="restore-summary">
              <Ionicons name="shirt-outline" size={22} color={colors.text} />
              <Txt variant="title" style={{ flex: 1 }}>
                {step.meta ? t('{pieces}, {outfits}', { pieces: plural(cloudPieces(step.meta), t('Teil'), t('Teile')), outfits: plural(step.meta.outfits, t('Outfit'), t('Outfits')) }) : t('Teile, Outfits und Fotos')}
              </Txt>
            </View>
            {own > 0 ? (
              <Notice style={styles.flat}
                icon="swap-horizontal-outline"
                text={t('Auf diesem Handy liegen schon {pieces}. Sie werden durch die Sicherung ersetzt, nicht zusammengeführt.', { pieces: plural(own, t('eigenes Teil'), t('eigene Teile')) })}
              />
            ) : null}
            {fromAccount ? null : (
              <Txt variant="caption">{t('Dein altes Handy wird dabei abgemeldet. Dein Abo zieht mit um.')}</Txt>
            )}
            {error ? <Notice style={styles.flat} tone="error" icon="alert-circle-outline" text={error} /> : null}
            <View style={styles.actions}>
              <Button
                testID="restore-apply"
                label={own > 0 ? t('Diesen Schrank ersetzen') : t('Wiederherstellen')}
                icon="cloud-download-outline"
                onPress={() => void restore()}
              />
              {fromAccount ? null : (
                <Button testID="restore-other-code" variant="ghost" label={t('Anderen Code eingeben')} onPress={() => setStep({ kind: 'code' })} />
              )}
            </View>
          </>
        ) : null}

        {step.kind === 'none' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {t('Keine Sicherung')}
            </Txt>
            <Txt variant="display">{t('Zu diesem Code gibt es noch keine Sicherung')}</Txt>
            <Txt muted>
              {fromAccount
                ? t('In deinem Konto liegt keine Sicherung.')
                : t('Du kannst trotzdem dein Konto mit deinem Abo auf dieses Handy holen. Dein altes Handy wird dabei abgemeldet.')}
            </Txt>
            {error ? <Notice style={styles.flat} tone="error" icon="alert-circle-outline" text={error} /> : null}
            <View style={styles.actions}>
              {fromAccount ? null : (
                <Button
                  testID="restore-account-only"
                  variant="secondary"
                  label={t('Nur Konto übernehmen')}
                  loading={busy}
                  onPress={async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await recoverAccount(code);
                      useBackup.getState().set({ signedOut: false, pause: null });
                      await initAccount(useWardrobe.getState().garments.map((g) => g.id));
                      setStep({ kind: 'done', garments: 0, accountOnly: true });
                    } catch (e) {
                      setError(e instanceof Error ? e.message : t('Das hat nicht geklappt.'));
                    } finally {
                      setBusy(false);
                    }
                  }}
                />
              )}
              <Button testID="restore-back" variant="ghost" label={fromAccount ? t('Schließen') : t('Anderen Code eingeben')} onPress={() => (fromAccount ? close() : setStep({ kind: 'code' }))} />
            </View>
          </>
        ) : null}

        {step.kind === 'progress' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {t('Wiederherstellen')}
            </Txt>
            <Txt variant="display">{t('Dein Schrank kommt zurück')}</Txt>
            <View style={styles.progressBox} testID="restore-progress">
              {progress.total > 0 ? (
                <>
                  <Txt variant="title">
                    {t('{done} von {total}', { done: progress.done, total: plural(progress.total, t('Bild'), t('Bildern')) })}
                  </Txt>
                  <ProgressBar done={progress.done} total={progress.total} />
                </>
              ) : (
                <View style={styles.preparing}>
                  <ActivityIndicator color={colors.text} />
                  <Txt variant="small" muted>
                    {t('Sicherung wird geladen …')}
                  </Txt>
                </View>
              )}
              <Txt variant="caption">{t('Lass die App dabei geöffnet. Bricht die Verbindung ab, geht es später an derselben Stelle weiter.')}</Txt>
            </View>
          </>
        ) : null}

        {step.kind === 'interrupted' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {t('Wiederherstellen')}
            </Txt>
            <Txt variant="display">{t('Fast geschafft')}</Txt>
            <Txt muted>
              {pendingJob
                ? t('Es fehlen noch {pending} von {total}. Dein Schrank wird erst ersetzt, wenn alles da ist.', { pending: plural(pendingJob.pending.length, t('Bild'), t('Bilder')), total: pendingJob.total })
                : t('Die Wiederherstellung wurde unterbrochen.')}
            </Txt>
            {error ? <Notice style={styles.flat} tone="error" icon="alert-circle-outline" text={error} /> : null}
            <View style={styles.actions}>
              <Button testID="restore-resume" label={t('Fortsetzen')} icon="cloud-download-outline" onPress={() => void run(() => resumeRestore(onProgress))} />
              <Button
                testID="restore-cancel"
                variant="ghost"
                label={t('Abbrechen')}
                onPress={async () => {
                  await cancelRestore();
                  close();
                }}
              />
            </View>
          </>
        ) : null}

        {done ? (
          <View style={styles.done}>
            <View style={styles.doneIcon}>
              <Ionicons name="checkmark" size={30} color={colors.onAccent} />
            </View>
            <Txt variant="display" center testID="restore-done">
              {step.accountOnly ? t('Konto übernommen') : t('Willkommen zurück')}
            </Txt>
            <Txt muted center>
              {step.accountOnly
                ? t('Dein Konto und dein Abo sind jetzt auf diesem Handy.')
                : t('{pieces}, deine Outfits und dein Tagebuch sind wieder da. Die Sicherung läuft auf diesem Handy weiter.', { pieces: plural(step.garments, t('Teil'), t('Teile')) })}
            </Txt>
            <Button testID="restore-finish" label={t('Zum Schrank')} style={{ alignSelf: 'stretch', marginTop: spacing.md }} onPress={() => router.replace('/')} />
          </View>
        ) : null}
      </KeyboardScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  /** Hinweise innerhalb von Karten und Blättern ohne eigenen Seitenrand. */
  flat: { marginHorizontal: 0 },
  top: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingTop: spacing.sm, minHeight: 52 },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.md, maxWidth: 520, width: '100%', alignSelf: 'center' },
  kicker: { color: colors.highlight, marginTop: spacing.sm },
  codeInput: {
    ...typo.headline,
    letterSpacing: 1.5,
    textAlign: 'center',
    minHeight: 64,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  hint: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  progressBox: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, marginTop: spacing.sm },
  preparing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  done: { alignItems: 'center', gap: spacing.md, paddingTop: spacing.xxl * 2 },
  doneIcon: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    backgroundColor: colors.like,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
});
