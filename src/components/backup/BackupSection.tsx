import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Divider, Notice, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { backupAgeLabel, cloudPieces, overwriteWarning, plural } from '@/domain/backup';
import { t } from '@/i18n';
import { deleteCloudBackup, overwriteCloud, runBackup, startFreshHere, switchBackupOff } from '@/services/backup/sync';
import { PlusRow } from '@/components/account/PlusRow';
import { useFeature } from '@/store/account';
import { useBackup, type BackupPause } from '@/store/backup';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

import { BackupOptIn } from './BackupOptIn';
import { ProgressBar, useNow } from './parts';

/** Profil → Sicherung: einschalten, Stand, Umzug, Wiederherstellen. Nur mit Backend sichtbar (siehe ProfileScreen). */
export function BackupSection() {
  const router = useRouter();
  const enabled = useBackup((s) => s.enabled);
  const signedOut = useBackup((s) => s.signedOut);
  const restoring = useBackup((s) => !!s.restore);
  const [sheet, setSheet] = useState<'on' | 'move' | null>(null);
  const included = useFeature('backup');
  const openRestore = (fromAccount = false) => router.push((fromAccount ? '/restore?from=account' : '/restore') as never);

  // Das Blatt steht in allen Zuständen an derselben Stelle: Schaltet „Einschalten“ den Zustand um,
  // bleibt es offen. Sonst würde es neu aufgebaut und der Wiederherstellungscode ginge verloren.
  return (
    <View style={styles.wrap}>
      {signedOut ? (
        <SignedOutBody onRestore={() => openRestore()} />
      ) : restoring ? (
        <>
          <Txt variant="small" testID="backup-status">
            {t('Wiederherstellung unterbrochen')}
          </Txt>
          <Button testID="backup-restore-resume" small variant="secondary" icon="cloud-download-outline" label={t('Fortsetzen')} onPress={() => openRestore()} />
        </>
      ) : !enabled ? (
        <>
          <Txt variant="small" muted testID="backup-status">
            {t('Sichere deinen Schrank in der Cloud. Dann ist er auch nach einem Handywechsel oder Verlust wieder da, mit allen Fotos und Outfits.')}
          </Txt>
          {included ? (
            <Button testID="backup-enable" small icon="cloud-upload-outline" label={t('Sicherung einschalten')} onPress={() => setSheet('on')} />
          ) : (
            <PlusRow feature="backup" testID="backup-locked" text={t('Die Cloud-Sicherung gibt es mit Plus.')} />
          )}
          <View style={styles.links}>
            <TextLink testID="backup-restore" label={t('Schrank wiederherstellen')} onPress={() => openRestore()} />
          </View>
        </>
      ) : (
        <EnabledBody onMove={() => setSheet('move')} onRestore={() => openRestore(true)} />
      )}
      <BackupOptIn visible={!!sheet} mode={sheet ?? 'on'} onClose={() => setSheet(null)} />
    </View>
  );
}

/** Abgemeldet: Das Konto ist auf ein anderes Handy umgezogen. */
function SignedOutBody({ onRestore }: { onRestore: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <View testID="backup-status">
        <Notice
          style={styles.flat}
          tone="info"
          icon="phone-portrait-outline"
          text={t('Dieses Handy ist abgemeldet: Dein Konto ist auf ein anderes Handy umgezogen. Die Teile hier bleiben erhalten.')}
        />
      </View>
      <Button testID="backup-restore" small variant="secondary" icon="cloud-download-outline" label={t('Mit Code wiederherstellen')} onPress={onRestore} />
      <Button
        testID="backup-start-fresh"
        small
        variant="secondary"
        label={t('Auf diesem Handy neu beginnen')}
        loading={busy}
        onPress={async () => {
          if (
            await confirmAction(
              t('Neu beginnen?'),
              t('Dieses Handy bekommt ein neues, eigenes Konto. Deine Teile hier bleiben, dein Abo und die Sicherung bleiben beim anderen Handy.'),
              t('Neu beginnen'),
            )
          ) {
            setBusy(true);
            await startFreshHere().catch(() => undefined);
            setBusy(false);
          }
        }}
      />
    </>
  );
}

/** Sicherung eingeschaltet: Stand, ggf. Entscheidung, Umzug, Ausschalten/Löschen. */
function EnabledBody({ onMove, onRestore }: { onMove: () => void; onRestore: () => void }) {
  // Wartet die Sicherung auf eine Entscheidung, stehen nur die beiden Antworten im Vordergrund.
  const decisionPending = useBackup((s) => s.pause?.reason === 'restore-pending' || s.pause?.reason === 'shrink' || s.pause?.reason === 'foreign');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <BackupStatus />
      <BackupPauseNotice onRestore={onRestore} />
      {decisionPending ? null : (
        <>
          <Button testID="backup-now" small variant="secondary" icon="refresh-outline" label={t('Jetzt sichern')} onPress={() => void runBackup({ manual: true })} />
          <Button testID="backup-move" small variant="secondary" icon="phone-portrait-outline" label={t('Auf neues Handy umziehen')} onPress={onMove} />
        </>
      )}
      <Divider style={{ marginVertical: spacing.xs }} />
      <View style={styles.links}>
        <TextLink
          testID="backup-disable"
          label={t('Ausschalten')}
          color={colors.textMuted}
          onPress={async () => {
            if (await confirmAction(t('Sicherung ausschalten?'), t('Änderungen werden nicht mehr gesichert. Die letzte Sicherung bleibt in der Cloud, bis du sie löschst.'), t('Ausschalten'))) {
              switchBackupOff();
            }
          }}
        />
        <TextLink
          testID="backup-delete"
          label={t('In der Cloud löschen')}
          color={colors.dislike}
          disabled={deleting}
          onPress={async () => {
            if (
              await confirmAction(
                t('Sicherung löschen?'),
                t('Die Sicherung wird vom Server gelöscht und die automatische Sicherung ausgeschaltet. Dein Schrank auf diesem Handy bleibt.'),
                t('Löschen'),
              )
            ) {
              setDeleting(true);
              setError(null);
              await deleteCloudBackup().catch((e: unknown) => setError(e instanceof Error ? e.message : t('Löschen hat nicht geklappt.')));
              setDeleting(false);
            }
          }}
        />
      </View>
      {error ? (
        <Txt variant="small" style={{ color: colors.dislike }}>
          {error}
        </Txt>
      ) : null}
    </>
  );
}

/** Eine ruhige Zeile: gesichert / sichert gerade / wartet auf Internet / angehalten. */
function BackupStatus() {
  const phase = useBackup((s) => s.phase);
  const progress = useBackup((s) => s.progress);
  const lastBackupAt = useBackup((s) => s.lastBackupAt);
  const counts = useBackup((s) => s.counts);
  const skipped = useBackup((s) => s.skipped);
  const now = useNow();

  if (phase === 'running') {
    return (
      <View style={{ gap: spacing.sm }}>
        <View style={styles.status}>
          <ActivityIndicator size="small" color={colors.text} />
          <Txt variant="small" testID="backup-status" style={{ flexShrink: 1 }}>
            {progress && progress.total > 0
              ? t('Sichert … {done} von {images}', { done: progress.done, images: plural(progress.total, t('Bild'), t('Bildern')) })
              : t('Sichert …')}
          </Txt>
        </View>
        {progress && progress.total > 0 ? <ProgressBar done={progress.done} total={progress.total} /> : null}
      </View>
    );
  }
  const offline = phase === 'offline';
  const paused = phase === 'paused';
  // Nur eigene Teile zählen (Beispielteile nicht); ohne eigene Teile keine Zahl.
  const ownCount = counts ? (counts.own ?? counts.garments) : 0;
  const text = offline
    ? t('Wartet auf Internet')
    : paused
      ? t('Sicherung angehalten')
      : `${backupAgeLabel(lastBackupAt, now)}${ownCount ? ` · ${plural(ownCount, t('eigenes Teil'), t('eigene Teile'))}` : ''}`;
  const icon = offline ? 'cloud-offline-outline' : paused ? 'pause-circle-outline' : lastBackupAt ? 'cloud-done-outline' : 'cloud-outline';
  return (
    <View style={{ gap: spacing.xxs }}>
      <View style={styles.status}>
        <Ionicons name={icon} size={20} color={offline || paused ? colors.textMuted : colors.like} />
        <Txt variant="small" testID="backup-status" style={{ flexShrink: 1 }}>
          {text}
        </Txt>
      </View>
      {offline ? <Txt variant="caption">{t('Deine Änderungen sind auf dem Handy sicher und werden nachgeholt, sobald du online bist.')}</Txt> : null}
      {!offline && !paused && skipped ? (
        <Txt variant="caption">{t('{images} zu groß und wurden nicht gesichert.', { images: plural(skipped, t('Bild war'), t('Bilder waren')) })}</Txt>
      ) : null}
    </View>
  );
}

function pauseText(p: BackupPause): string {
  switch (p.reason) {
    case 'restore-pending':
      return p.cloud
        ? t('In deiner Sicherung liegt ein Schrank mit {pieces}. Auf diesem Handy ist noch nichts Eigenes, darum überschreiben wir sie nicht von selbst.', {
            pieces: plural(cloudPieces(p.cloud), t('Teil'), t('Teilen')),
          })
        : t('In deiner Sicherung liegt schon ein Schrank. Darum überschreiben wir sie nicht von selbst.');
    case 'shrink':
      return t('Dein Schrank ist deutlich kleiner als die Sicherung ({local} statt {cloud} Teile). Sicherung mit dem kleineren Schrank überschreiben?', {
        local: p.local,
        cloud: p.cloud ? cloudPieces(p.cloud) : t('mehr'),
      });
    case 'foreign':
      return t('Ein anderes Handy hat inzwischen in deine Sicherung geschrieben. Welcher Stand soll gelten?');
    case 'full':
      return t('Der Speicher deiner Sicherung ist voll. Neue Fotos werden erst wieder gesichert, wenn Platz ist, zum Beispiel mit einem größeren Abo.');
    case 'error':
      return p.text;
    case 'signed-out':
      return t('Dieses Handy ist abgemeldet.');
  }
}

/** Angehalten: kurz erklären und die passende Entscheidung anbieten. */
function BackupPauseNotice({ onRestore }: { onRestore: () => void }) {
  const router = useRouter();
  const pause = useBackup((s) => s.pause);
  const localOwn = useWardrobe((s) => s.garments.filter((g) => !g.demo).length);
  if (!pause || pause.reason === 'signed-out') return null;
  const cloud = 'cloud' in pause ? pause.cloud : null;
  const overwrite = async () => {
    if (await confirmAction(t('Sicherung überschreiben?'), overwriteWarning(cloud, localOwn), t('Überschreiben'))) {
      void overwriteCloud();
    }
  };
  return (
    <View style={{ gap: spacing.sm }} testID="backup-pause">
      <Txt variant="small" muted>
        {pauseText(pause)}
      </Txt>
      {pause.reason === 'full' ? (
        <Button testID="backup-plans" small variant="secondary" label={t('Abos ansehen')} onPress={() => router.push('/plans' as never)} />
      ) : pause.reason === 'error' ? null : (
        <>
          <Button
            testID="backup-pause-restore"
            small
            icon="cloud-download-outline"
            label={pause.reason === 'shrink' ? t('Aus der Sicherung zurückholen') : t('Sicherung wiederherstellen')}
            onPress={onRestore}
          />
          {/* Ohne eigene Teile hier gäbe es nichts zu sichern – nur die Sicherung zu verlieren. */}
          {localOwn > 0 ? (
            <Button
              testID="backup-pause-overwrite"
              small
              variant="secondary"
              label={t('Mit diesem Schrank überschreiben')}
              onPress={() => void overwrite()}
            />
          ) : null}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  /** Hinweise innerhalb von Karten und Blättern ohne eigenen Seitenrand. */
  flat: { marginHorizontal: 0 },
  wrap: { gap: spacing.sm },
  status: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 24 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl, paddingVertical: spacing.xs },
});
