import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Button, EmptyState, IconButton, Screen, Txt } from '@/components/ui';
import { applyPreset, sanitizePreset, type GarmentPreset } from '@/domain/mailImport';
import { t } from '@/i18n';
import { prewarmRemover } from '@/services/background/remover';
import { useMailEnabled } from '@/services/mail/import';
import { enqueueQuickImport, isQuickImportAvailable } from '@/services/quickImport';
import { isSharedImageUri } from '@/services/shareIn';
import { detectGroupPhoto, importGroupItems, type GroupPhoto } from '@/services/groupPhoto';
import type { GroupItem } from '@/domain/groupPhoto';
import { draftToGarment, processGarmentPhoto, type GarmentDraft, type GarmentFields, type PipelineStage } from '@/services/garmentPipeline';
import { isStudioAvailable } from '@/services/studio';
import { enqueueStudio } from '@/services/studio/queue';
import { canAddGarment, currentPlan, hasFeature, MESSAGE_TRIAL_OVER, releaseGarmentSlot, shopPhotosLeft, useAccount } from '@/store/account';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';
import { colors, spacing } from '@/theme';

import { GroupDetectingStep, GroupPhotoStep } from './GroupPhotoStep';
import { ImportChoiceStep } from './ImportChoiceStep';
import { PhotoSourceStep } from './PhotoSourceStep';
import { ProcessingStep } from './ProcessingStep';
import { ReviewStep } from './ReviewStep';

type Phase =
  | { kind: 'pick'; message?: string; canOpenSettings?: boolean; limitReached?: boolean }
  | { kind: 'choose'; assets: ImagePicker.ImagePickerAsset[] }
  | { kind: 'processing'; stage: PipelineStage }
  | { kind: 'review'; draft: GarmentDraft; fields: GarmentFields }
  | { kind: 'error'; message: string }
  | { kind: 'group-detect'; uri: string }
  | { kind: 'group'; uri: string; photo: GroupPhoto };

/** Höchstzahl Fotos, die einzeln geprüft werden. */
const MAX_BATCH = 20;
/** Höchstzahl Fotos aus der Galerie (Schnell-Import). */
const MAX_LIBRARY = 30;

/**
 * Bilder aus „Teilen → Kleiderschrank“ (`/add?images=<JSON-Liste lokaler URIs>`). Nur Dateien aus der
 * Ablage für geteilte Bilder (siehe services/shareIn), keine beliebigen Pfade oder Adressen.
 */
function sharedAssets(raw: string | undefined): ImagePicker.ImagePickerAsset[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((u): u is string => typeof u === 'string' && isSharedImageUri(u))
      .slice(0, MAX_BATCH)
      .map((uri) => ({ uri, width: 0, height: 0 }));
  } catch {
    return [];
  }
}

/** Freie Plätze im Schrank laut Abo-Stufe (ohne Backend unbegrenzt). */
function currentRoom(own: number): number {
  const plan = currentPlan();
  return plan ? Math.max(0, plan.limits.maxItems - own) : Number.POSITIVE_INFINITY;
}

/** Ablauf „Teil hinzufügen“: Foto wählen → verarbeiten → prüfen (für eine Warteschlange von Fotos). */
export function AddGarmentFlow() {
  const router = useRouter();
  const addGarment = useWardrobe((s) => s.addGarment);
  // Abonniert, damit der Gruppenfoto-Einstieg erscheint, sobald die KI-Einstellungen geladen sind.
  const aiReady = useSettings((s) => s.loaded && isQuickImportAvailable());
  const [phase, setPhase] = useState<Phase>({ kind: 'pick' });
  const [queue, setQueue] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [index, setIndex] = useState(0);
  const [savedCount, setSavedCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | undefined>();
  const [picking, setPicking] = useState(false);
  const mailEnabled = useMailEnabled();
  // Laufnummer: Ergebnisse abgebrochener Verarbeitungen werden verworfen.
  const runRef = useRef(0);
  const params = useLocalSearchParams<{ images?: string; preset?: string }>();
  const sharedHandled = useRef(false);
  // Vorbelegung aus einem geteilten Produktlink (Name, Marke, Preis, Shop-Link) für genau dieses Bild.
  const sharedPreset = useRef<{ uri: string; preset: GarmentPreset } | null>(null);
  const presetFor = (uri: string | undefined) => (uri && sharedPreset.current?.uri === uri ? sharedPreset.current.preset : undefined);

  useEffect(() => {
    prewarmRemover();
    return () => {
      runRef.current++;
    };
  }, []);

  const close = () => {
    runRef.current++;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  const process = async (asset: ImagePicker.ImagePickerAsset) => {
    const run = ++runRef.current;
    setSaveError(undefined);
    setPhase({ kind: 'processing', stage: 'prepare' });
    try {
      const draft = await processGarmentPhoto(asset.uri, {
        width: asset.width || undefined,
        height: asset.height || undefined,
        onStage: (stage) => {
          if (run === runRef.current) setPhase({ kind: 'processing', stage });
        },
      });
      if (run !== runRef.current) return;
      // Kaufdatum und Shop-Link sind keine Formularfelder (siehe save).
      const { purchaseDate: _date, sourceUrl: _url, ...formPreset } = presetFor(asset.uri) ?? {};
      setPhase({ kind: 'review', draft, fields: applyPreset(draft.fields, formPreset) });
    } catch (e) {
      if (run !== runRef.current) return;
      const detail = e instanceof Error && e.message ? ` (${e.message})` : '';
      setPhase({ kind: 'error', message: t('Das Foto konnte nicht verarbeitet werden{detail}.', { detail }) });
    }
  };

  /** Eigene Teile (ohne Demo); zeigt bei vollem Schrank den Hinweis und liefert dann null. */
  const ownIfRoom = (): number | null => {
    const own = useWardrobe.getState().garments.filter((g) => !g.demo).length;
    const room = canAddGarment(own);
    if (room.ok) return own;
    setPhase({
      kind: 'pick',
      message:
        room.reason === 'trial'
          ? MESSAGE_TRIAL_OVER
          : currentPlan()?.id === 'free'
            ? t('In der kostenlosen Version ist Platz für {limit} Teile. Mit Plus passt dein ganzer Schrank hinein.', { limit: room.limit })
            : t('Dein Kleiderschrank ist voll ({limit} Teile). Mit einem größeren Abo passen mehr Teile hinein.', { limit: room.limit }),
      limitReached: true,
    });
    return null;
  };

  const start = (assets: ImagePicker.ImagePickerAsset[]) => {
    // Schrankgröße der Abo-Stufe: nur so viele Fotos verarbeiten, wie noch Platz ist.
    const own = ownIfRoom();
    if (own == null) return;
    const free = currentRoom(own);
    const list = assets.slice(0, Math.min(MAX_BATCH, free));
    setQueue(list);
    setIndex(0);
    setSavedCount(0);
    void process(list[0]);
  };

  /** Nächstes Foto der Warteschlange – oder fertig. */
  const advance = (saved: number) => {
    const next = index + 1;
    if (next < queue.length) {
      setIndex(next);
      void process(queue[next]);
    } else if (saved > 0) {
      close();
    } else {
      setQueue([]);
      setPhase({ kind: 'pick' });
    }
  };

  const pickLibrary = async () => {
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: isQuickImportAvailable() ? MAX_LIBRARY : MAX_BATCH,
        orderedSelection: true,
        quality: 0.9,
      });
      if (result.canceled || !result.assets.length) return;
      // Mehrere Fotos: Schnell-Import anbieten, sofern die KI die Angaben erkennen kann.
      if (result.assets.length >= 2 && isQuickImportAvailable()) {
        if (ownIfRoom() != null) setPhase({ kind: 'choose', assets: result.assets.slice(0, MAX_LIBRARY) });
      } else start(result.assets);
    } catch (e) {
      setPhase({ kind: 'pick', message: t('Die Galerie konnte nicht geöffnet werden. {error}', { error: e instanceof Error ? e.message : '' }).trim() });
    } finally {
      setPicking(false);
    }
  };

  const pickCamera = async () => {
    setPicking(true);
    try {
      if (Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setPhase({
            kind: 'pick',
            message: permission.canAskAgain
              ? t('Ohne Kamerazugriff können keine Fotos aufgenommen werden. Du kannst stattdessen ein Foto aus der Galerie wählen.')
              : t('Der Kamerazugriff ist abgelehnt. Bitte erlaube ihn in den Einstellungen deines Geräts oder wähle ein Foto aus der Galerie.'),
            canOpenSettings: !permission.canAskAgain,
          });
          return;
        }
      }
      const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (!result.canceled && result.assets.length) start(result.assets);
    } catch (e) {
      setPhase({ kind: 'pick', message: t('Die Kamera ist nicht verfügbar. Bitte wähle ein Foto aus der Galerie. {error}', { error: e instanceof Error ? `(${e.message})` : '' }).trim() });
    } finally {
      setPicking(false);
    }
  };

  const save = async () => {
    if (phase.kind !== 'review') return;
    setSaving(true);
    setSaveError(undefined);
    try {
      const fields: GarmentFields = { ...phase.fields, name: phase.fields.name.trim() || phase.fields.subcategory.trim() || t('Neues Teil') };
      const garment = await draftToGarment(phase.draft, fields);
      const { purchaseDate, sourceUrl } = presetFor(queue[index]?.uri) ?? {};
      addGarment({ ...garment, ...(purchaseDate ? { purchaseDate } : {}), ...(sourceUrl ? { sourceUrl } : {}) });
      // Shop-Foto im Hintergrund erzeugen; das Original bleibt wählbar.
      if (useSettings.getState().studioAuto && isStudioAvailable() && shopPhotosLeft() > 0) enqueueStudio([garment.id]);
      void useAccount.getState().refresh();
      const saved = savedCount + 1;
      setSavedCount(saved);
      advance(saved);
    } catch (e) {
      setSaveError(t('Speichern fehlgeschlagen. {error}', { error: e instanceof Error ? e.message : '' }).trim());
    } finally {
      setSaving(false);
    }
  };

  /** Mehrere Teile auf einem Foto: Kamera (Web: Galerie) → Teile finden → auswählen. */
  const pickGroup = async () => {
    if (ownIfRoom() == null) return;
    setPicking(true);
    try {
      let result: ImagePicker.ImagePickerResult;
      if (Platform.OS === 'web') {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      } else {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        result = permission.granted
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      }
      if (result.canceled || !result.assets.length) return;
      void detectGroup(result.assets[0].uri);
    } catch (e) {
      setPhase({ kind: 'pick', message: t('Das Foto konnte nicht geöffnet werden. {error}', { error: e instanceof Error ? e.message : '' }).trim() });
    } finally {
      setPicking(false);
    }
  };

  const detectGroup = async (uri: string) => {
    const run = ++runRef.current;
    setPhase({ kind: 'group-detect', uri });
    try {
      const photo = await detectGroupPhoto(uri);
      if (run === runRef.current) setPhase({ kind: 'group', uri, photo });
    } catch (e) {
      if (run !== runRef.current) return;
      const detail = e instanceof Error && e.message ? ` (${e.message})` : '';
      setPhase({ kind: 'pick', message: t('Auf dem Foto konnten keine Teile gesucht werden{detail}.', { detail }) });
    }
  };

  const confirmGroup = async (uri: string, items: GroupItem[]) => {
    setSaving(true);
    try {
      await importGroupItems(uri, items);
      close();
    } catch (e) {
      setPhase({ kind: 'pick', message: t('Die Teile konnten nicht übernommen werden. {error}', { error: e instanceof Error ? e.message : '' }).trim() });
    } finally {
      setSaving(false);
    }
  };

  /** Schnell-Import: im Hintergrund verarbeiten und den Dialog schließen. */
  const startQuick = (assets: ImagePicker.ImagePickerAsset[]) => {
    enqueueQuickImport(assets.map((a) => ({ uri: a.uri, width: a.width || undefined, height: a.height || undefined })));
    close();
  };

  const cancelProcessing = () => {
    runRef.current++;
    setQueue([]);
    setPhase({ kind: 'pick' });
  };

  // Geteilte Bilder: direkt verarbeiten (ein Bild) bzw. Schnell-Import anbieten (mehrere).
  useEffect(() => {
    if (sharedHandled.current) return;
    const assets = sharedAssets(typeof params.images === 'string' ? params.images : undefined);
    if (!assets.length) return;
    sharedHandled.current = true;
    const preset = assets.length === 1 ? sanitizePreset(typeof params.preset === 'string' ? params.preset : undefined) : undefined;
    if (preset) sharedPreset.current = { uri: assets[0].uri, preset };
    if (assets.length >= 2 && isQuickImportAvailable()) {
      if (ownIfRoom() != null) setPhase({ kind: 'choose', assets });
    } else start(assets);
    // Nur beim Öffnen auswerten.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.images]);

  const current = queue[index];
  const counter = queue.length > 1 && phase.kind !== 'pick' && phase.kind !== 'choose' ? t('Teil {position} von {total}', { position: index + 1, total: queue.length }) : '';

  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <View style={styles.topBar}>
        <IconButton testID="add-close" icon="close" size={26} label={t('Schließen')} onPress={close} style={styles.close} />
        <Txt variant="label" style={styles.topTitle} numberOfLines={1}>
          {t('Teil hinzufügen')}
        </Txt>
        <View style={styles.counter}>
          {counter ? (
            <Txt variant="caption" testID="queue-counter" style={{ color: colors.text }}>
              {counter}
            </Txt>
          ) : null}
        </View>
      </View>

      {phase.kind === 'pick' ? (
        <PhotoSourceStep
          onCamera={pickCamera}
          onLibrary={pickLibrary}
          message={phase.message}
          busy={picking}
          onOrderMail={mailEnabled ? () => router.replace('/mail-import' as never) : undefined}
          onGroup={aiReady && hasFeature('groupPhoto') ? () => void pickGroup() : undefined}
          messageAction={
            phase.limitReached ? (
              <Button testID="limit-open-plans" variant="secondary" small label={t('Abo-Stufen ansehen')} onPress={() => router.push('/plans' as never)} />
            ) : phase.canOpenSettings && Platform.OS !== 'web' ? (
              <Button testID="open-settings" variant="secondary" small label={t('Einstellungen öffnen')} onPress={() => void Linking.openSettings()} />
            ) : null
          }
        />
      ) : null}

      {phase.kind === 'group-detect' ? <GroupDetectingStep photoUri={phase.uri} onCancel={cancelProcessing} /> : null}

      {phase.kind === 'group' ? (
        <GroupPhotoStep
          photoUri={phase.photo.previewUri}
          aspect={phase.photo.aspect}
          items={phase.photo.items}
          room={Math.min(currentRoom(useWardrobe.getState().garments.filter((g) => !g.demo).length), MAX_LIBRARY)}
          busy={saving}
          onConfirm={(items) => void confirmGroup(phase.uri, items)}
          onRetake={() => setPhase({ kind: 'pick' })}
        />
      ) : null}

      {phase.kind === 'choose' ? (
        <ImportChoiceStep
          count={phase.assets.length}
          reviewLimit={MAX_BATCH}
          onQuick={() => startQuick(phase.assets)}
          onReview={() => start(phase.assets)}
        />
      ) : null}

      {phase.kind === 'processing' && current ? <ProcessingStep photoUri={current.uri} stage={phase.stage} onCancel={cancelProcessing} /> : null}

      {phase.kind === 'error' ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1 }}>
          <EmptyState
            icon="alert-circle-outline"
            title={t('Das hat nicht geklappt')}
            text={phase.message}
            action={
              <View style={{ gap: spacing.md }}>
                <Button testID="process-retry" label={t('Erneut versuchen')} icon="refresh" onPress={() => current && void process(current)} />
                <Button
                  testID="process-skip"
                  variant="secondary"
                  label={index + 1 < queue.length ? t('Foto überspringen') : t('Anderes Foto wählen')}
                  onPress={() => advance(savedCount)}
                />
              </View>
            }
          />
        </ScrollView>
      ) : null}

      {phase.kind === 'review' ? (
        <ReviewStep
          key={index}
          draft={phase.draft}
          fields={phase.fields}
          onChange={(fields) => setPhase((p) => (p.kind === 'review' ? { ...p, fields } : p))}
          onBackChange={(back) => setPhase((p) => (p.kind === 'review' ? { ...p, draft: { ...p.draft, back } } : p))}
          onSave={save}
          onDiscard={() => {
            releaseGarmentSlot(phase.draft.id);
            advance(savedCount);
          }}
          saving={saving}
          error={saveError}
          isLast={index + 1 >= queue.length}
        />
      ) : null}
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
  counter: { minWidth: 44, alignItems: 'flex-end', paddingRight: spacing.sm },
});
