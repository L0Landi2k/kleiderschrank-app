import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, View } from 'react-native';

import { Button, IconButton, Notice, Screen, Txt } from '@/components/ui';
import { t, tp } from '@/i18n';
import { prepareMove, switchBackupOn } from '@/services/backup/sync';
import { useBackup } from '@/store/backup';
import { colors, radius, spacing } from '@/theme';

import { FeatureRow, PRIVACY_TEXT, ProgressBar } from './parts';
import { SHARE_CODE_LABEL, shareCode } from './shareCode';

type Step = 'intro' | 'running' | 'code';

/**
 * Sicherung einschalten bzw. Umzug vorbereiten – als Blatt über dem Profil.
 * Einschalten: Was wird gesichert → erste Sicherung mit Fortschritt → Wiederherstellungscode.
 * Umzug: alles bis 100 % sichern → neuer Code mit Hinweis, dass das alte Handy abgemeldet wird.
 */
export function BackupOptIn({ visible, mode, onClose }: { visible: boolean; mode: 'on' | 'move'; onClose: () => void }) {
  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      {visible ? <Sheet mode={mode} onClose={onClose} /> : null}
    </Modal>
  );
}

function Sheet({ mode, onClose }: { mode: 'on' | 'move'; onClose: () => void }) {
  const [step, setStep] = useState<Step>(mode === 'move' ? 'running' : 'intro');
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState(false);
  const phase = useBackup((s) => s.phase);
  const progress = useBackup((s) => s.progress);
  const pause = useBackup((s) => s.pause);

  const begin = async () => {
    setError(null);
    setStep('running');
    try {
      const result = mode === 'move' ? await prepareMove() : await switchBackupOn();
      setCode(result.code);
      setStep('code');
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Das hat nicht geklappt. Bitte versuche es gleich noch einmal.'));
      setStep(mode === 'move' ? 'running' : 'intro');
    }
  };

  // Umzug startet sofort beim Öffnen.
  useEffect(() => {
    if (mode === 'move') void begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.top}>
        <IconButton testID="backup-sheet-close" icon="close" size={26} label={t('Schließen')} onPress={onClose} />
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {step === 'intro' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {t('Cloud-Sicherung')}
            </Txt>
            <Txt variant="display">{t('Dein Schrank, sicher aufbewahrt')}</Txt>
            <Txt muted>{t('Bekommst du ein neues Handy oder geht deins verloren, ist alles in wenigen Minuten wieder da.')}</Txt>
            <View style={styles.features}>
              <FeatureRow icon="shirt-outline" title={t('Teile und Fotos')} text={t('Mit Shop-Fotos, Rückansichten und allen Angaben.')} />
              <FeatureRow icon="calendar-outline" title={t('Outfits, Tagebuch und Planung')} text={t('Auch Reisen, eigene Anlässe und dein Stilprofil.')} />
              <FeatureRow icon="body-outline" title={t('Dein persönliches Modell')} text={t('Mit allen Teilen, die schon angezogen sind.')} />
            </View>
            <View style={styles.privacy}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />
              <Txt variant="small" muted style={{ flex: 1 }}>
                {PRIVACY_TEXT}
              </Txt>
            </View>
            {error ? <Notice style={styles.flat} tone="error" icon="alert-circle-outline" text={error} /> : null}
            <View style={styles.actions}>
              <Button testID="backup-optin-start" label={t('Sicherung einschalten')} icon="cloud-upload-outline" onPress={() => void begin()} />
              <Button testID="backup-optin-later" variant="ghost" label={t('Jetzt nicht')} onPress={onClose} />
            </View>
          </>
        ) : null}

        {step === 'running' ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {mode === 'move' ? t('Umzug vorbereiten') : t('Erste Sicherung')}
            </Txt>
            <Txt variant="display">{mode === 'move' ? t('Alles wird gesichert') : t('Dein Schrank wird gesichert')}</Txt>
            {error ? (
              <>
                <Notice style={styles.flat} tone="error" icon="alert-circle-outline" text={error} />
                <Button testID="backup-move-retry" label={t('Erneut versuchen')} onPress={() => void begin()} />
              </>
            ) : (
              <View style={styles.progressBox} testID="backup-optin-progress">
                {progress && progress.total > 0 ? (
                  <>
                    <Txt variant="title">
                      {tp(progress.total, '{done} von {count} Bild', '{done} von {count} Bildern', { done: progress.done })}
                    </Txt>
                    <ProgressBar done={progress.done} total={progress.total} />
                  </>
                ) : (
                  <View style={styles.preparing}>
                    <ActivityIndicator color={colors.text} />
                    <Txt variant="small" muted>
                      {t('Wird vorbereitet …')}
                    </Txt>
                  </View>
                )}
                <Txt variant="caption">
                  {mode === 'move'
                    ? t('Damit auf dem neuen Handy nichts fehlt, warten wir, bis alles oben ist.')
                    : t('Das dauert beim ersten Mal etwas. Danach werden nur noch Änderungen gesichert, ganz von selbst.')}
                </Txt>
              </View>
            )}
          </>
        ) : null}

        {step === 'code' && code ? (
          <>
            <Txt variant="label" style={styles.kicker}>
              {mode === 'move' ? t('Bereit zum Umzug') : t('Fast geschafft')}
            </Txt>
            <Txt variant="display">{t('Dein Wiederherstellungscode')}</Txt>
            <Txt muted>
              {mode === 'move'
                ? t('Gib diesen Code auf deinem neuen Handy ein: im Schrank unter „Schon einen Schrank? Wiederherstellen“.')
                : t('Mit diesem Code holst du deinen Schrank auf ein neues Handy. Notiere ihn gut, zum Beispiel in deinem Passwort-Manager.')}
            </Txt>
            <View style={styles.codeBox}>
              <Txt testID="recovery-code" variant="headline" selectable style={styles.code} accessibilityLabel={t('Wiederherstellungscode {code}', { code: code.split('').join(' ') })}>
                {code}
              </Txt>
              <Button
                testID="recovery-code-share"
                small
                variant="secondary"
                icon={shared ? 'checkmark' : 'copy-outline'}
                label={shared ? t('Gesichert') : SHARE_CODE_LABEL}
                onPress={async () => setShared(await shareCode(code))}
              />
            </View>
            {phase === 'offline' ? (
              <Notice style={styles.flat} tone="info" icon="cloud-offline-outline" text={t('Gerade keine Verbindung. Die Sicherung läuft weiter, sobald du wieder online bist.')} />
            ) : pause && pause.reason !== 'signed-out' ? (
              <Notice style={styles.flat} tone="info" icon="pause-circle-outline" text={t('Die Sicherung wartet noch auf eine Entscheidung von dir. Du findest sie im Profil unter „Sicherung“.')} />
            ) : progress === null && phase === 'idle' ? (
              <Notice style={styles.flat} tone="success" icon="checkmark-circle-outline" text={t('Alles gesichert.')} />
            ) : null}
            {mode === 'move' ? (
              <Notice style={styles.flat}
                icon="phone-portrait-outline"
                text={t('Dein altes Handy wird abgemeldet, sobald du den Code auf dem neuen einlöst. Die Teile bleiben auf dem alten Handy liegen.')}
              />
            ) : null}
            {mode === 'move' ? (
              <Txt variant="caption" testID="recovery-code-replaced">
                {t('Dein früher notierter Code gilt nicht mehr. Ab jetzt zählt nur dieser.')}
              </Txt>
            ) : (
              <Txt variant="caption">{t('Wer den Code kennt, kommt an deine Sicherung. Ein neuer Code macht den alten ungültig.')}</Txt>
            )}
            <View style={styles.actions}>
              <Button testID="recovery-code-done" label={t('Ich habe ihn notiert')} onPress={onClose} />
            </View>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  /** Hinweise innerhalb von Karten und Blättern ohne eigenen Seitenrand. */
  flat: { marginHorizontal: 0 },
  top: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingTop: spacing.sm },
  content: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xxl, gap: spacing.md, maxWidth: 520, width: '100%', alignSelf: 'center' },
  kicker: { color: colors.highlight, marginTop: spacing.sm },
  features: { gap: spacing.lg, marginTop: spacing.md, marginBottom: spacing.xs },
  privacy: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  actions: { gap: spacing.sm, marginTop: spacing.sm },
  progressBox: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface, marginTop: spacing.sm },
  preparing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  codeBox: {
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.bg,
    marginTop: spacing.sm,
  },
  code: { letterSpacing: 1.5, textAlign: 'center' },
});
