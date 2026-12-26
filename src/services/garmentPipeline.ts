import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { nearestColorName } from '@/domain/color';
import { brandHintLine, canonicalBrand, wardrobeBrands } from '@/domain/brands';
import { bagSizeOf } from '@/domain/outfitEngine';
import { newId } from '@/domain/id';
import { seasonOf } from '@/domain/catalog';
import type { Category, Garment, GarmentColor } from '@/domain/types';
import { t } from '@/i18n';
import { analyzeGarment, type GarmentAnalysis } from '@/services/ai/analyzeGarment';
import { describeAiError } from '@/services/ai/client';
import { removeBackground, type CutoutResult } from '@/services/background/remover';
import { saveImage } from '@/services/storage/images';
import { getStudioProvider, isStudioAvailable } from '@/services/studio';
import { isAiConfigured } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Verarbeitung eines Fotos zum Kleiderschrank-Eintrag:
 * verkleinern → (parallel) KI-Analyse + Freistellen → Entwurf zur Kontrolle.
 */

export type PipelineStage = 'prepare' | 'analyze' | 'done';

export interface GarmentDraft {
  /** ID, unter der das Teil gespeichert wird (steht schon bei der Analyse fest, für das Kontingent). */
  id: string;
  /** Freigestelltes PNG (Data-URI) – oder das verkleinerte Original, falls Freistellen scheiterte. */
  imageDataUri: string;
  aspect: number;
  /** Verkleinertes Originalfoto (JPEG, Data-URI). */
  originalDataUri: string;
  cutoutOk: boolean;
  aiOk: boolean;
  /** Hinweis für die Nutzerin, wenn ein Schritt nicht geklappt hat. */
  warning?: string;
  /** Nur ohne Erkennung: verständlicher Grund (deutsch), z. B. „Kontingent aufgebraucht.“ */
  aiError?: string;
  /** Vorbelegte, editierbare Felder. */
  fields: GarmentFields;
  /** Rückseite (z. B. Backprint), beim Prüfen ergänzt. */
  back?: BackSideDraft;
}

/** Foto der Rückseite: freigestellt wie die Vorderseite, ohne KI-Erkennung (kostenlos). */
export interface BackSideDraft {
  imageDataUri: string;
  aspect: number;
  originalDataUri: string;
  cutoutOk: boolean;
}

export type GarmentFields = Pick<
  Garment,
  | 'category'
  | 'subcategory'
  | 'name'
  | 'brand'
  | 'brandGuess'
  | 'colors'
  | 'pattern'
  | 'fit'
  | 'tuck'
  | 'gender'
  | 'material'
  | 'seasons'
  | 'occasions'
  | 'formality'
  | 'styleTags'
  | 'bagSize'
  | 'size'
  | 'condition'
  | 'conditionNotes'
  | 'brandTier'
  | 'estNewPrice'
  | 'price'
  | 'quantity'
  | 'notes'
>;

const MAX_SIDE = 1280;

async function normalizePhoto(uri: string, width?: number, height?: number): Promise<{ dataUri: string; base64: string; aspect: number }> {
  const context = ImageManipulator.manipulate(uri);
  if (width && height) {
    if (Math.max(width, height) > MAX_SIDE) {
      context.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    }
  } else {
    context.resize({ width: 1024 });
  }
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  const base64 = result.base64 ?? '';
  return { dataUri: `data:image/jpeg;base64,${base64}`, base64, aspect: result.width / Math.max(1, result.height) };
}

function clampInt(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function fieldsFromAnalysis(a: GarmentAnalysis, cutout: CutoutResult | null): GarmentFields {
  let colors: GarmentColor[] = a.colors
    .filter((c) => /^#[0-9a-fA-F]{6}$/.test(c.hex))
    .slice(0, 3)
    .map((c) => ({ name: c.name, hex: c.hex.toUpperCase(), share: Math.min(1, Math.max(0, c.share)) }));
  if (colors.length === 0) colors = colorsFromCutout(cutout);
  return {
    category: a.category,
    subcategory: a.subcategory.trim(),
    name: a.name.trim() || a.subcategory.trim(),
    ...brandFields(a),
    colors,
    pattern: a.pattern,
    fit: a.fit,
    tuck: TUCKABLE.includes(a.category) && a.tuck !== 'na' ? a.tuck : undefined,
    gender: a.gender,
    material: a.material.trim() || undefined,
    seasons: a.seasons.length ? a.seasons : [seasonOf()],
    occasions: a.occasions.length ? a.occasions : ['casual'],
    formality: clampInt(a.formality, 1, 5),
    styleTags: a.style_tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 6),
    condition: a.condition,
    // Nur echte Mängel behalten („Keine Gebrauchsspuren“ ist keine Notiz für die Anzeige).
    conditionNotes: a.condition_notes && !/^(keine|kein|ohne|nicht)\b/i.test(a.condition_notes.trim()) ? a.condition_notes.trim().slice(0, 80) || undefined : undefined,
    brandTier: a.brand_tier,
    estNewPrice: a.est_new_price_eur && a.est_new_price_eur > 0 ? Math.round(a.est_new_price_eur) : undefined,
    bagSize: a.category === 'bags' ? (a.bag_size ?? bagSizeOf({ subcategory: a.subcategory, name: a.name })) : undefined,
  };
}

/** Nur bei Oberteilen und Kleidern sinnvoll (Kleider: Gürtel/Rock-Optik bleibt bei der KI). */
const TUCKABLE: Category[] = ['tops'];

/**
 * Sichere Marke (medium/high) wird übernommen, eine Vermutung (low) nur als Vorschlag, den die Nutzerin
 * mit einem Tipp übernimmt. Schreibweise wie im eigenen Schrank bzw. wie die Marke sich schreibt.
 */
function brandFields(a: Pick<GarmentAnalysis, 'brand' | 'brand_confidence'>): Pick<Garment, 'brand' | 'brandGuess'> {
  const name = a.brand.trim();
  if (!name || a.brand_confidence === 'none') return {};
  const own = wardrobeBrands(useWardrobe.getState().garments);
  const brand = canonicalBrand(name, own).slice(0, 60);
  return a.brand_confidence === 'low' ? { brandGuess: brand } : { brand };
}

function colorsFromCutout(cutout: CutoutResult | null): GarmentColor[] {
  const list = (cutout?.colors ?? []).slice(0, 3).map((c) => ({ name: nearestColorName(c.hex), hex: c.hex, share: c.share }));
  return list.length ? list : [{ name: 'grey', hex: '#8E9196', share: 1 }];
}

function fallbackFields(cutout: CutoutResult | null, category: Category = 'tops'): GarmentFields {
  return {
    category,
    subcategory: '',
    name: t('Neues Teil'),
    colors: colorsFromCutout(cutout),
    pattern: 'solid',
    fit: 'regular',
    seasons: ['spring', 'summer', 'autumn', 'winter'],
    occasions: ['casual'],
    formality: 3,
    styleTags: [],
  };
}

export interface ProcessOptions {
  width?: number;
  height?: number;
  /**
   * Ausschnitt aus einem Gruppenfoto: Das Teil wird zuerst per Bild-KI herausgelöst (nur dieses Teil
   * auf hellem Grund), Erkennung und Freisteller laufen dann auf diesem Bild. Ohne Bild-KI oder bei
   * einem Fehler geht es mit dem Ausschnitt selbst weiter.
   */
  extract?: { label: string; category: Category };
  onStage?: (stage: PipelineStage) => void;
}

export async function processGarmentPhoto(sourceUri: string, options: ProcessOptions = {}): Promise<GarmentDraft> {
  options.onStage?.('prepare');
  const photo = await normalizePhoto(sourceUri, options.width, options.height);

  options.onStage?.('analyze');
  const id = newId('g_');
  const aiConfigured = isAiConfigured();
  // Gruppenfoto: Teil herauslösen. `work` ist das Bild, auf dem Erkennung und Freisteller laufen.
  let work: { dataUri: string; base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' } = { dataUri: photo.dataUri, base64: photo.base64, mediaType: 'image/jpeg' };
  let extractFailed = false;
  if (options.extract && isStudioAvailable()) {
    try {
      const out = await getStudioProvider().extract({ crop: { base64: photo.base64, mime: 'image/jpeg' }, aspect: photo.aspect, ...options.extract, ref: id });
      const m = /^data:(image\/(?:png|jpeg|webp));base64,/.exec(out.dataUri);
      if (m) work = { dataUri: out.dataUri, base64: out.dataUri.slice(m[0].length), mediaType: m[1] as 'image/jpeg' | 'image/png' | 'image/webp' };
      else extractFailed = true;
    } catch {
      extractFailed = true;
    }
  }
  const [aiResult, cutResult] = await Promise.allSettled([
    aiConfigured ? analyzeGarment({ base64: work.base64, mediaType: work.mediaType, ref: id, knownBrands: brandHintLine(useWardrobe.getState().garments) || undefined }) : Promise.reject(new Error('KI nicht eingerichtet')),
    removeBackground(work.dataUri),
  ]);

  const analysis = aiResult.status === 'fulfilled' ? aiResult.value : null;
  let cutout = cutResult.status === 'fulfilled' ? cutResult.value : null;

  // Zweiter Versuch mit dem von der KI erkannten Rahmen, wenn die Maske
  // unplausibel klein/groß ist oder das Freistellen ganz scheiterte.
  const box = analysis?.bounding_box;
  if (box && (!cutout || cutout.coverage < 0.04 || cutout.coverage > 0.92)) {
    const retry = await removeBackground(work.dataUri, { bbox: [box.x0, box.y0, box.x1, box.y1] }).catch(() => null);
    if (retry && (!cutout || (retry.coverage >= 0.04 && retry.coverage <= 0.95))) cutout = retry;
  }

  const warnings: string[] = [];
  const aiError = !analysis && aiConfigured ? describeAiError((aiResult as PromiseRejectedResult).reason) : undefined;
  if (!analysis) {
    warnings.push(
      aiConfigured
        ? t('Die automatische Erkennung hat nicht geklappt – bitte die Angaben kurz selbst ergänzen. {aiError}', { aiError })
        : t('Ohne API-Schlüssel gibt es keine automatische Erkennung. Bitte die Angaben von Hand ergänzen.'),
    );
  } else if (!analysis.is_garment) {
    warnings.push(t('Auf dem Foto wurde kein Kleidungsstück erkannt. Bitte Angaben prüfen.'));
  }
  if (!cutout) warnings.push(t('Das Freistellen hat nicht geklappt, das Originalfoto wird verwendet.'));
  if (extractFailed) warnings.push(t('Das Teil konnte nicht sauber vom Gruppenfoto gelöst werden. Bitte Bild prüfen oder einzeln fotografieren.'));

  options.onStage?.('done');
  return {
    id,
    imageDataUri: cutout?.png ?? work.dataUri,
    aspect: cutout ? cutout.width / Math.max(1, cutout.height) : photo.aspect,
    originalDataUri: photo.dataUri,
    cutoutOk: !!cutout,
    aiOk: !!analysis,
    warning: warnings.length ? warnings.join(' ') : undefined,
    ...(aiError ? { aiError } : {}),
    fields: analysis ? fieldsFromAnalysis(analysis, cutout) : fallbackFields(cutout),
  };
}

/** Rückseite vorbereiten: verkleinern und freistellen (läuft auf dem Gerät, keine KI-Kosten). */
export async function processBackPhoto(sourceUri: string, options: Pick<ProcessOptions, 'width' | 'height'> = {}): Promise<BackSideDraft> {
  const photo = await normalizePhoto(sourceUri, options.width, options.height);
  const cutout = await removeBackground(photo.dataUri).catch(() => null);
  const ok = !!cutout && cutout.coverage >= 0.04 && cutout.coverage <= 0.95;
  return {
    imageDataUri: ok ? cutout.png : photo.dataUri,
    aspect: ok ? cutout.width / Math.max(1, cutout.height) : photo.aspect,
    originalDataUri: photo.dataUri,
    cutoutOk: ok,
  };
}

/** Rückseite dauerhaft speichern; liefert die Felder fürs Teil. */
export async function saveBackSide(id: string, back: BackSideDraft): Promise<Pick<Garment, 'back' | 'backOriginalUri'>> {
  const stamp = Date.now().toString(36);
  const uri = await saveImage(`${id}_back${stamp}${back.cutoutOk ? '.png' : '.jpg'}`, back.imageDataUri);
  const backOriginalUri = back.cutoutOk ? await saveImage(`${id}_backo${stamp}.jpg`, back.originalDataUri).catch(() => undefined) : undefined;
  return { back: { uri, aspect: back.aspect }, backOriginalUri };
}

/** Speichert die Bilder dauerhaft und baut den fertigen Kleiderschrank-Eintrag. */
export async function draftToGarment(draft: GarmentDraft, fields: GarmentFields): Promise<Garment> {
  const id = draft.id;
  const imageUri = await saveImage(`${id}${draft.cutoutOk ? '.png' : '.jpg'}`, draft.imageDataUri);
  const originalUri = draft.cutoutOk ? await saveImage(`${id}_o.jpg`, draft.originalDataUri).catch(() => undefined) : undefined;
  const back = draft.back ? await saveBackSide(id, draft.back) : {};
  return {
    ...back,
    id,
    createdAt: Date.now(),
    imageUri,
    originalUri,
    aspect: draft.aspect,
    ...fields,
    favorite: false,
    wearCount: 0,
  };
}
