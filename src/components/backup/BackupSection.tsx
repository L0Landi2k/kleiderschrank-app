import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Divider, Notice, TextLink, Txt } from '@/components/ui';
import { confirmAction } from '@/components/wardrobe/confirm';
import { backupAgeLabel, plural } from '@/domain/backup';
import { deleteCloudBackup, overwriteCloud, runBackup, startFreshHere, switchBackupOff } from '@/services/backup/sync';
import { useBackup, type BackupPause } from '@/store/backup';
import { colors, spacing } from '@/theme';

import { BackupOptIn } from './BackupOptIn';
import { ProgressBar, useNow } from './parts';

/** Profil → Sicherung: einschalten, Stand, Umzug, Wiederherstellen. Nur mit Backend sichtbar (siehe ProfileScreen). */
export function BackupSection() {
  const router = useRouter();
  const enabled = useBackup((s) => s.enabled);
  const signedOut = useBackup((s) => s.signedOut);
  const restoring = useBackup((s) => !!s.restore);
  // Wartet die Sicherung auf eine Entscheidung, stehen nur die beiden Antworten im Vordergrund.
  const decisionPending = useBackup((s) => s.pause?.reason === 'restore-pending' || s.pause?.reason === 'shrink' || s.pause?.reason === 'foreign');
  const [sheet, setSheet] = useState<'on' | 'move' | null>(null);
  const [busy, setBusy] = useState<'fresh' | 'delete' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const openRestore = (fromAccount = false) => router.push((fromAccount ? '/restore?from=account' : '/restore') as never);

  const sheetEl = <BackupOptIn visible={!!sheet} mode={sheet ?? 'on'} onClose={() => setSheet(null)} />;

  if (signedOut) {
    return (
      <View style={styles.wrap}>
        <View testID="backup-status">
          <Notice
            style={styles.flat}
            tone="info"
            icon="phone-portrait-outline"
            text="Dieses Handy ist abgemeldet: Dein Konto ist auf ein anderes Handy umgezogen. Die Teile hier bleiben erhalten."
          />
        </View>
        <Button testID="backup-restore" small variant="secondary" icon="cloud-download-outline" label="Mit Code wiederherstellen" onPress={() => openRestore()} />
        <Button
          testID="backup-start-fresh"
          small
          variant="secondary"
          label="Auf diesem Handy neu beginnen"
          loading={busy === 'fresh'}
          onPress={async () => {
            if (
              await confirmAction(
                'Neu beginnen?',
                'Dieses Handy bekommt ein neues, eigenes Konto. Deine Teile hier bleiben, dein Abo und die Sicherung bleiben beim anderen Handy.',
                'Neu beginnen',
              )
            ) {
              setBusy('fresh');
              await startFreshHere().catch(() => undefined);
              setBusy(null);
            }
          }}
        />
      </View>
    );
  }

  if (restoring) {
    return (
      <View style={styles.wrap}>
        <Txt variant="small" testID="backup-status">
          Wiederherstellung unterbrochen
        </Txt>
        <Button testID="backup-restore-resume" small variant="secondary" icon="cloud-download-outline" label="Fortsetzen" onPress={() => openRestore()} />
      </View>
    );
  }

  if (!enabled) {
    return (
      <View style={styles.wrap}>
        <Txt variant="small" muted testID="backup-status">
          Sichere deinen Schrank in der Cloud. Dann ist er auch nach einem Handywechsel oder Verlust wieder da, mit allen Fotos und Outfits.
        </Txt>
        <Button testID="backup-enable" small icon="cloud-upload-outline" label="Sicherung einschalten" onPress={() => setSheet('on')} />
        <View style={styles.links}>
          <TextLink testID="backup-restore" label="Schrank wiederherstellen" onPress={() => openRestore()} />
        </View>
        {sheetEl}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <BackupStatus />
      <BackupPauseNotice onRestore={() => openRestore(true)} />
      {decisionPending ? null : (
        <>
          <Button testID="backup-now" small variant="secondary" icon="refresh-outline" label="Jetzt sichern" onPress={() => void runBackup({ manual: true })} />
          <Button testID="backup-move" small variant="secondary" icon="phone-portrait-outline" label="Auf neues Handy umziehen" onPress={() => setSheet('move')} />
        </>
      )}
      <Divider style={{ marginVertical: spacing.xs }} />
      <View style={styles.links}>
        <TextLink
          testID="backup-disable"
          label="Ausschalten"
          color={colors.textMuted}
          onPress={async () => {
            if (await confirmAction('Sicherung ausschalten?', 'Änderungen werden nicht mehr gesichert. Die letzte Sicherung bleibt in der Cloud, bis du sie löschst.', 'Ausschalten')) {
              switchBackupOff();
            }
          }}
        />
        <TextLink
          testID="backup-delete"
          label="In der Cloud löschen"
          color={colors.dislike}
          disabled={busy === 'delete'}
          onPress={async () => {
            if (
              await confirmAction(
                'Sicherung löschen?',
                'Die Sicherung wird vom Server gelöscht und die automatische Sicherung ausgeschaltet. Dein Schrank auf diesem Handy bleibt.',
                'Löschen',
              )
            ) {
              setBusy('delete');
              setError(null);
              await deleteCloudBackup().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Löschen hat nicht geklappt.'));
              setBusy(null);
            }
          }}
        />
      </View>
      {error ? (
        <Txt variant="small" style={{ color: colors.dislike }}>
          {error}
        </Txt>
      ) : null}
      {sheetEl}
    </View>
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
            {progress && progress.total > 0 ? `Sichert … ${progress.done} von ${plural(progress.total, 'Bild', 'Bildern')}` : 'Sichert …'}
          </Txt>
        </View>
        {progress && progress.total > 0 ? <ProgressBar done={progress.done} total={progress.total} /> : null}
      </View>
    );
  }
  const offline = phase === 'offline';
  const paused = phase === 'paused';
  const text = offline
    ? 'Wartet auf Internet'
    : paused
      ? 'Sicherung angehalten'
      : `${backupAgeLabel(lastBackupAt, now)}${counts ? ` · ${plural(counts.garments, 'Teil', 'Teile')}` : ''}`;
  const icon = offline ? 'cloud-offline-outline' : paused ? 'pause-circle-outline' : lastBackupAt ? 'cloud-done-outline' : 'cloud-outline';
  return (
    <View style={{ gap: spacing.xxs }}>
      <View style={styles.status}>
        <Ionicons name={icon} size={20} color={offline || paused ? colors.textMuted : colors.like} />
        <Txt variant="small" testID="backup-status" style={{ flexShrink: 1 }}>
          {text}
        </Txt>
      </View>
      {offline ? <Txt variant="caption">Deine Änderungen sind auf dem Handy sicher und werden nachgeholt, sobald du online bist.</Txt> : null}
      {!offline && !paused && skipped ? (
        <Txt variant="caption">{plural(skipped, 'Bild war', 'Bilder waren')} zu groß und wurden nicht gesichert.</Txt>
      ) : null}
    </View>
  );
}

function pauseText(p: BackupPause): string {
  switch (p.reason) {
    case 'restore-pending':
      return p.cloud
        ? `In deiner Sicherung liegt ein Schrank mit ${plural(p.cloud.garments, 'Teil', 'Teilen')}. Auf diesem Handy ist noch nichts Eigenes, darum überschreiben wir sie nicht von selbst.`
        : 'In deiner Sicherung liegt schon ein Schrank. Darum überschreiben wir sie nicht von selbst.';
    case 'shrink':
      return `Dein Schrank ist deutlich kleiner als die Sicherung (${p.local} statt ${p.cloud?.garments ?? 'mehr'} Teile). Sicherung mit dem kleineren Schrank überschreiben?`;
    case 'foreign':
      return 'Ein anderes Handy hat inzwischen in deine Sicherung geschrieben. Welcher Stand soll gelten?';
    case 'full':
      return 'Der Speicher deiner Sicherung ist voll. Neue Fotos werden erst wieder gesichert, wenn Platz ist, zum Beispiel mit einem größeren Abo.';
    case 'error':
      return p.text;
    case 'signed-out':
      return 'Dieses Handy ist abgemeldet.';
  }
}

/** Angehalten: kurz erklären und die passende Entscheidung anbieten. */
function BackupPauseNotice({ onRestore }: { onRestore: () => void }) {
  const router = useRouter();
  const pause = useBackup((s) => s.pause);
  if (!pause || pause.reason === 'signed-out') return null;
  const overwrite = async () => {
    if (await confirmAction('Sicherung überschreiben?', 'Der Stand in der Cloud wird durch den Schrank auf diesem Handy ersetzt.', 'Überschreiben')) {
      void overwriteCloud();
    }
  };
  return (
    <View style={{ gap: spacing.sm }} testID="backup-pause">
      <Txt variant="small" muted>
        {pauseText(pause)}
      </Txt>
      {pause.reason === 'full' ? (
        <Button testID="backup-plans" small variant="secondary" label="Abos ansehen" onPress={() => router.push('/plans' as never)} />
      ) : pause.reason === 'error' ? null : (
        <>
          <Button
            testID="backup-pause-restore"
            small
            icon="cloud-download-outline"
            label={pause.reason === 'shrink' ? 'Aus der Sicherung zurückholen' : 'Sicherung wiederherstellen'}
            onPress={onRestore}
          />
          <Button
            testID="backup-pause-overwrite"
            small
            variant="secondary"
            label="Mit diesem Schrank überschreiben"
            onPress={() => void overwrite()}
          />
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
