import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { EMPTY_AUTO_LOG, type AutoTryOnLog } from '@/domain/autoTryOn';
import type { Category, Garment } from '@/domain/types';
import { fitPhrase, stylingKey, stylingPlan, stylingPrompt, type StylingOptions, type StylingPlan } from '@/domain/styling';
import { shouldCheckWaist, WAIST_CROP } from '@/domain/tryOnCheck';
import { t } from '@/i18n';
import { checkConnection } from '@/services/network/quality';
import { deleteImage, saveImage } from '@/services/storage/images';
import { kvStorage } from '@/services/storage/kv';
import { useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

import { studioBase } from './fit';
import { describeStudioError, getStudioProvider } from './index';
import { cropForUpload, shrinkForUpload } from './shrink';
import type { ModelQuality } from './models';

/**
 * Virtuelle Anprobe: aus den Teilen eines Outfits (und dem eigenen Foto aus
 * dem Studio, falls vorhanden) ein Ganzkörperbild „angezogen“ erzeugen.
 * Ergebnisse werden je Outfit und Körperfoto zwischengespeichert, weil jede
 * Erzeugung Geld kostet.
 */

const CATEGORY_EN: Record<Category, string> = {
  tops: 'top',
  bottoms: 'bottom',
  dresses: 'dress',
  outerwear: 'outer layer',
  shoes: 'shoes',
  bags: 'bag',
  jewelry: 'jewellery',
  accessories: 'accessory',
};

/** Reihenfolge im Prompt: von außen nach innen, Schuhe und Accessoires zuletzt. */
const ORDER: Category[] = ['outerwear', 'dresses', 'tops', 'bottoms', 'shoes', 'bags', 'jewelry', 'accessories'];

/** Kurze englische Beschreibung eines Teils für Bild-Prompts. */
export function garmentLabel(g: Pick<Garment, 'category' | 'subcategory' | 'name' | 'colors'> & Partial<Pick<Garment, 'fit'>>): string {
  // Schnitt nur bei Kleidung (bei Schuhen, Taschen, Schmuck sagt er nichts).
  const fit = g.fit && WEARABLE.includes(g.category) ? `, ${fitPhrase(g.fit)}` : '';
  return `${CATEGORY_EN[g.category]}: ${g.subcategory || g.name} (${g.colors.map((c) => c.name).join(', ')})${fit}`;
}

const WEARABLE: Category[] = ['tops', 'bottoms', 'dresses', 'outerwear'];

/** `style`: aus `stylingKey` (z. B. Hemd gesteckt); leer = Standard, damit ältere Bilder gültig bleiben. */
export function tryOnKey(garmentIds: string[], bodyUri?: string, style = ''): string {
  return `${[...garmentIds].sort().join('+')}|${bodyUri ?? 'model'}${style ? `|${style}` : ''}`;
}

/**
 * Schlüsselteil der Anprobe: Tragweise plus Fassung der Regeln „nichts erfinden, Basiskleidung bleibt“.
 * Nur Outfits, die die Regel betrifft (ohne Oberteil, ohne Hose, ohne Schuhe, gesteckt), bekommen ein
 * neues Bild; vollständige Outfits behalten ihr gespeichertes Bild (kostet nichts erneut).
 */
export function tryOnStyleKey(garments: Pick<Garment, 'category'>[], plan: StylingPlan): string {
  const has = (...c: Category[]) => garments.some((g) => c.includes(g.category));
  const affected = plan.tuck === 'in' || !has('tops', 'dresses') || !has('bottoms', 'dresses') || !has('shoes');
  return [stylingKey(plan), affected ? 'base2' : ''].filter(Boolean).join('-');
}

/** Tragweise der Anprobe (Hemd rein/raus …) für diese Teile. */
export function tryOnStyling(garments: Garment[], options: StylingOptions = {}): StylingPlan {
  return stylingPlan(garments, options);
}

interface TryOnEntry {
  uri: string;
  createdAt: number;
}

interface TryOnState {
  results: Record<string, TryOnEntry>;
  /** Automatisches Foto auf „Heute“: höchstens eines am Tag, Pause ohne Hinschauen (domain/autoTryOn.ts). */
  auto: AutoTryOnLog;
  /** Laufende Erzeugungen mit Startzeit (nicht persistiert). */
  running: Record<string, number>;
  errors: Record<string, string>;
  /** Falsch gesteckte Fotos, die gerade kostenlos nachgebessert werden (nicht persistiert). */
  fixing: Record<string, boolean>;
}

export const useTryOn = create<TryOnState>()(
  persist(() => ({ results: {}, running: {}, errors: {}, fixing: {}, auto: EMPTY_AUTO_LOG }) as TryOnState, {
    name: 'tryon-v1',
    version: 1,
    storage: createJSONStorage(() => kvStorage),
    partialize: ({ results, auto }) => ({ results, auto }) as TryOnState,
    merge: (persisted, current) => ({ ...current, ...(persisted as Partial<TryOnState>), auto: (persisted as Partial<TryOnState>)?.auto ?? EMPTY_AUTO_LOG }),
  }),
);

/** Upload-Größen: Teile 512 px, Person 768 px (reicht für die feste Ausgabeauflösung). */
const ITEM_SIDE = 512;
const PERSON_SIDE = 768;
/** Fertiges Foto beim Nachbessern: volle Größe, sonst wird es weicher. */
const HEM_FIX_SIDE = 1200;

/** Erzeugt (oder erneuert) die Anprobe für diese Teile; liefert die Bild-URI. */
export async function createTryOn(garments: Garment[], options: { force?: boolean } & StylingOptions = {}): Promise<string> {
  const bodyUri = useWardrobe.getState().profile.mannequinUri;
  const plan = stylingPlan(garments, options);
  const key = tryOnKey(
    garments.map((g) => g.id),
    bodyUri,
    tryOnStyleKey(garments, plan),
  );
  const cached = useTryOn.getState().results[key];
  if (cached && !options.force) return cached.uri;
  if (useTryOn.getState().running[key]) throw new Error(t('Die Anprobe wird bereits erzeugt.'));

  useTryOn.setState((s) => ({ running: { ...s.running, [key]: Date.now() }, errors: omit(s.errors, key) }));
  // Verbindung nebenbei prüfen (höchstens alle paar Minuten), damit die Anzeige erklären kann, falls es dauert.
  void checkConnection();
  try {
    const sorted = [...garments].sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category));
    const items = await Promise.all(
      sorted.map(async (g) => ({
        ...(await shrinkForUpload(g.imageUri, ITEM_SIDE)),
        label: garmentLabel(g),
        category: g.category,
      })),
    );
    // Persönliches Modell (neutrale Pose, Basiskleidung) bevorzugt, sonst das Studio-Foto, sonst das
    // eingebaute Studio-Modell: So zeigt die Anprobe dieselbe Person wie die Ebenen im Studio.
    const personUri = useWardrobe.getState().profile.avatarUri ?? bodyUri;
    const person = personUri ? await shrinkForUpload(personUri, PERSON_SIDE) : await studioBase().load().catch(() => undefined);
    // Anprobe: Lite ist etwa doppelt so schnell bei gleicher Qualität im Test; „Immer Pro“ nimmt 2.1.
    const quality = useSettings.getState().studioQuality === 'best' ? 'fast' : 'lite';
    const { dataUri } = await getStudioProvider().tryOn({
      person,
      items,
      wardrobeType: useWardrobe.getState().profile.wardrobeType,
      quality,
      notes: stylingPrompt(plan) ?? undefined,
    });
    const uri = await storeResult(key, dataUri);
    // Das Foto steht sofort da; geprüft und nötigenfalls nachgebessert wird im Hintergrund.
    if (shouldCheckWaist(plan)) void fixWaist(key, uri, quality);
    return uri;
  } catch (e) {
    useTryOn.setState((s) => ({ errors: { ...s.errors, [key]: describeStudioError(e) } }));
    throw e;
  } finally {
    useTryOn.setState((s) => ({ running: omit(s.running, key) }));
  }
}

/** Neues Foto ablegen und das bisherige dieses Outfits ersetzen. */
async function storeResult(key: string, dataUri: string): Promise<string> {
  const uri = await saveImage(`tryon_${Date.now().toString(36)}${dataUri.startsWith('data:image/png') ? '.png' : '.jpg'}`, dataUri);
  const old = useTryOn.getState().results[key];
  if (old) void deleteImage(old.uri);
  useTryOn.setState((s) => ({ results: { ...s.results, [key]: { uri, createdAt: Date.now() } } }));
  return uri;
}

/**
 * „Drüber getragen“ gewählt, aber das Foto zeigt den Hosenbund: genau einmal kostenlos den Saum im Foto korrigieren.
 * Neu erzeugen hilft kaum: Bei denselben Teilen macht das Bildmodell oft denselben Fehler noch einmal.
 * Fehler bleiben still, das erste Foto steht dann einfach weiter da.
 */
async function fixWaist(key: string, uri: string, quality: ModelQuality): Promise<void> {
  const current = () => useTryOn.getState().results[key]?.uri === uri && !useTryOn.getState().running[key];
  try {
    const provider = getStudioProvider();
    if ((await provider.waistVisible(await cropForUpload(uri, WAIST_CROP, 768))) !== true || !current()) return;
    useTryOn.setState((s) => ({ fixing: { ...s.fixing, [key]: true } }));
    const { dataUri } = await provider.fixHem(await shrinkForUpload(uri, HEM_FIX_SIDE), quality);
    if (current()) await storeResult(key, dataUri);
  } catch {
    // Prüfung oder zweiter Versuch nicht möglich (Netz, Grenze erreicht): erstes Foto behalten.
  } finally {
    useTryOn.setState((s) => ({ fixing: omit(s.fixing, key) }));
  }
}

/** Erwartete Dauer einer Anprobe in Sekunden (für die Fortschrittsanzeige). */
export function expectedTryOnSeconds(): number {
  return useSettings.getState().studioQuality === 'best' ? 14 : 9;
}

function omit<T>(record: Record<string, T>, key: string): Record<string, T> {
  const { [key]: _drop, ...rest } = record;
  return rest;
}
