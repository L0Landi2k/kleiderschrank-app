import { create } from 'zustand';

import { applyPreset, type GarmentPreset } from '@/domain/mailImport';
import type { Category } from '@/domain/types';
import { t } from '@/i18n';

import { draftToGarment, processGarmentPhoto, type GarmentDraft, type GarmentFields } from '@/services/garmentPipeline';
import { isStudioAvailable } from '@/services/studio';
import { enqueueStudio } from '@/services/studio/queue';
import { canAddGarment, releaseGarmentSlot, shopPhotosLeft, useAccount } from '@/store/account';
import { isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Schnell-Import: mehrere Fotos ohne Einzelprüfung im Hintergrund verarbeiten.
 * Jedes Foto läuft nacheinander durch dieselbe Pipeline wie beim manuellen
 * Hinzufügen und wird mit `needsReview` gespeichert, damit die Nutzerin später
 * nachbessern kann. Der Stand liegt nur im Speicher (nicht persistiert).
 */

export interface QuickImportAsset {
  uri: string;
  width?: number;
  height?: number;
  /** Angaben, die die Erkennung überschreiben (z. B. Name, Marke, Größe, Kaufpreis aus einer Bestellmail). */
  preset?: GarmentPreset;
  /** Ausschnitt aus einem Gruppenfoto: Teil zuerst herauslösen (siehe processGarmentPhoto). */
  extract?: { label: string; category: Category };
  /** Teil angelegt. */
  onImported?: (garmentId: string) => void;
  /** Nicht angelegt (Fehler, abgebrochen oder Schrank voll). */
  onFailed?: () => void;
}

export interface QuickImportState {
  /** Fotos dieses Durchgangs insgesamt (inkl. übersprungener). */
  total: number;
  /** Erfolgreich angelegte Teile. */
  done: number;
  /** Fotos, die nicht verarbeitet oder nicht erkannt werden konnten. */
  failed: number;
  running: boolean;
  lastError?: string;
  /** Fotos, die wegen der Schrankgröße der Abo-Stufe nicht mehr importiert wurden. */
  skippedForLimit: number;
}

const INITIAL: QuickImportState = { total: 0, done: 0, failed: 0, running: false, skippedForLimit: 0 };

export const useQuickImport = create<QuickImportState>(() => ({ ...INITIAL }));

/** Nach so vielen Fehlschlägen in Folge wird abgebrochen (z. B. Kontingent leer, kein Netz). */
const MAX_FAILS_IN_A_ROW = 3;

let pending: QuickImportAsset[] = [];
let active = false;

/** Schnell-Import ist nur sinnvoll, wenn die KI die Angaben erkennen kann. */
export function isQuickImportAvailable(): boolean {
  return isAiConfigured();
}

/** true, wenn ein Ergebnis oder ein laufender Import angezeigt werden soll. */
export function hasQuickImportStatus(s: QuickImportState): boolean {
  return s.running || s.total > 0;
}

export function enqueueQuickImport(assets: QuickImportAsset[]): void {
  if (!assets.length) return;
  const s = useQuickImport.getState();
  // Neuer Durchgang: altes Ergebnis verwerfen; sonst an den laufenden anhängen.
  if (!s.running && !active) useQuickImport.setState({ ...INITIAL });
  pending = [...pending, ...assets];
  useQuickImport.setState((st) => ({ total: st.total + assets.length, running: true }));
  void run();
}

/** Bricht ab: das gerade laufende Foto wird noch fertig, der Rest entfällt. */
export function cancelQuickImport(): void {
  const dropped = pending.length;
  dropAll(pending);
  pending = [];
  useQuickImport.setState((s) => ({ total: s.total - dropped }));
}

/** Ergebnis ausblenden. */
export function resetQuickImport(): void {
  if (active) return;
  dropAll(pending);
  pending = [];
  useQuickImport.setState({ ...INITIAL });
}

function dropAll(assets: QuickImportAsset[]): void {
  for (const a of assets) a.onFailed?.();
}

function ownCount(): number {
  return useWardrobe.getState().garments.filter((g) => !g.demo).length;
}

async function importOne(asset: QuickImportAsset): Promise<string> {
  let draft: GarmentDraft | undefined;
  try {
    draft = await processGarmentPhoto(asset.uri, { width: asset.width || undefined, height: asset.height || undefined, extract: asset.extract });
    if (!draft.aiOk) {
      // Ohne Erkennung wären alle Angaben leer: lieber nicht ungeprüft anlegen.
      throw new Error(t('Die automatische Erkennung hat nicht geklappt.') + (draft.aiError ? ` ${draft.aiError}` : ''));
    }
    // Kaufdatum und Shop-Link sind keine Formularfelder: direkt am Teil setzen.
    const { purchaseDate, sourceUrl, ...preset } = asset.preset ?? {};
    const merged: GarmentFields = applyPreset(draft.fields, preset);
    const fields: GarmentFields = { ...merged, name: merged.name.trim() || merged.subcategory.trim() || t('Neues Teil') };
    const garment = await draftToGarment(draft, fields);
    useWardrobe.getState().addGarment({ ...garment, ...(purchaseDate ? { purchaseDate } : {}), ...(sourceUrl ? { sourceUrl } : {}), needsReview: true });
  } catch (e) {
    if (draft) releaseGarmentSlot(draft.id);
    throw e;
  }
  // Wie beim manuellen Speichern: Shop-Foto im Hintergrund, Kontostand auffrischen.
  if (useSettings.getState().studioAuto && isStudioAvailable() && shopPhotosLeft() > 0) enqueueStudio([draft.id]);
  void useAccount.getState().refresh();
  return draft.id;
}

async function run(): Promise<void> {
  if (active) return;
  active = true;
  let failsInARow = 0;
  try {
    for (;;) {
      const next = pending.shift();
      if (!next) break;
      // Schrankgröße der Abo-Stufe vor jedem Teil prüfen.
      if (!canAddGarment(ownCount()).ok) {
        const rest = pending.length + 1;
        dropAll([next, ...pending]);
        pending = [];
        useQuickImport.setState((s) => ({ skippedForLimit: s.skippedForLimit + rest }));
        break;
      }
      try {
        const id = await importOne(next);
        failsInARow = 0;
        useQuickImport.setState((s) => ({ done: s.done + 1 }));
        next.onImported?.(id);
      } catch (e) {
        failsInARow++;
        next.onFailed?.();
        const message = e instanceof Error && e.message ? e.message : t('Das Foto konnte nicht verarbeitet werden.');
        useQuickImport.setState((s) => ({ failed: s.failed + 1, lastError: message }));
        if (failsInARow >= MAX_FAILS_IN_A_ROW && pending.length) {
          // Vermutlich ein grundsätzliches Problem: keine weiteren Anfragen verschwenden.
          const rest = pending.length;
          dropAll(pending);
          pending = [];
          useQuickImport.setState((s) => ({ failed: s.failed + rest }));
        }
      }
    }
  } finally {
    active = false;
    useQuickImport.setState({ running: false });
  }
}
