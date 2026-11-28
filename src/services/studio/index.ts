import type { Garment, ImageVariant } from '@/domain/types';
import { passes, verifyStudioImage } from '@/services/ai/verifyStudio';
import { removeBackground } from '@/services/background/remover';
import { deleteImage, readImageBase64, saveImage } from '@/services/storage/images';
import { isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

import { generateWithQuality, type Candidate, type Check } from './autoQuality';
import { geminiProvider } from './gemini';
import type { StudioProvider } from './types';

export { describeStudioError, StudioError } from './types';

/**
 * Version des Verfahrens. Erhöhen, wenn Prompt/Prüfung deutlich besser werden:
 * Teile mit älterer Version lassen sich dann im Profil gesammelt neu erzeugen.
 * 1 = erster Prompt, 2 = Farben/Muster aus der Erkennung, kategoriegenaue Posen, strengere Prüfung.
 */
export const STUDIO_VERSION = 2;

/** Braucht das Teil (noch) ein aktuelles Shop-Foto? */
export function needsStudio(g: Garment): boolean {
  return !g.studio || (g.studio.version ?? 1) < STUDIO_VERSION;
}

/** Aktiver Anbieter. Wechsel = nur diese Zeile (bzw. später eine Einstellung). */
export function getStudioProvider(): StudioProvider {
  return geminiProvider;
}

export function isStudioAvailable(): boolean {
  return getStudioProvider().isConfigured();
}

/**
 * Shop-Foto für ein vorhandenes Teil: Freisteller → Bild-KI (Katalogbild auf
 * hellgrauem Grund) → [Claude prüft Detailtreue, ggf. neu mit Pro] → erneut
 * freistellen. So bleibt `imageUri` überall ein transparentes, eng
 * beschnittenes PNG (Kacheln, Mannequin, Collagen).
 */

/** Das freigestellte Ausgangsbild – auch wenn gerade das Shop-Foto angezeigt wird. */
export function cutoutOf(g: Garment): ImageVariant {
  return g.cutout ?? { uri: g.imageUri, aspect: g.aspect };
}

type Mime = 'image/jpeg' | 'image/png';

function mimeOfUri(uri: string): Mime {
  if (uri.startsWith('data:')) return uri.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png';
  return /\.jpe?g$/i.test(uri) ? 'image/jpeg' : 'image/png';
}

function splitDataUri(dataUri: string): { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' } {
  const m = /^data:(image\/[a-z]+);base64,/.exec(dataUri);
  const type = m?.[1];
  return {
    base64: dataUri.slice(dataUri.indexOf('base64,') + 7),
    mediaType: type === 'image/jpeg' || type === 'image/webp' ? type : 'image/png',
  };
}

export async function createStudioImage(g: Garment): Promise<ImageVariant> {
  const source = cutoutOf(g);
  const base64 = await readImageBase64(source.uri);
  const input = {
    base64,
    mime: mimeOfUri(source.uri),
    category: g.category,
    subcategory: g.subcategory,
    facts: { colors: g.colors, pattern: g.pattern, material: g.material },
    ref: g.id,
  };
  const mode = useSettings.getState().studioQuality;
  const provider = getStudioProvider();

  const generate = (quality: 'fast' | 'best') => provider.generate({ ...input, quality });

  // Automatik: Claude vergleicht mit dem Originalfoto; fällt das Bild durch, neu mit Pro.
  let check: ((c: Candidate) => Promise<Check | undefined>) | undefined;
  if (mode === 'auto' && isAiConfigured()) {
    const fallback = { base64, mediaType: input.mime };
    const originalUri = g.originalUri;
    const reference = originalUri
      ? await readImageBase64(originalUri)
          .then((b64) => ({ base64: b64, mediaType: mimeOfUri(originalUri) }))
          .catch(() => fallback)
      : fallback;
    check = (c) =>
      verifyStudioImage(reference, splitDataUri(c.dataUri), g.id)
        .then((r) => ({ score: r.score, passed: passes(r) }))
        .catch(() => undefined);
  }
  const best = await generateWithQuality(mode, generate, check);

  // Hellgrauen Grund entfernen; scheitert das, wird das Katalogbild direkt genutzt.
  const cut = await removeBackground(best.dataUri).catch(() => null);
  const usable = cut && cut.coverage > 0.05 && cut.coverage < 0.95;
  const name = `${g.id}_s${Date.now().toString(36)}${usable ? '.png' : '.jpg'}`;
  const uri = await saveImage(name, usable ? cut.png : best.dataUri);
  const aspect = usable ? cut.width / Math.max(1, cut.height) : 3 / 4;
  const studio: ImageVariant = { uri, aspect, model: best.model, score: best.check?.score, version: STUDIO_VERSION };

  const current = useWardrobe.getState().garments.find((x) => x.id === g.id);
  if (current) {
    useWardrobe.getState().updateGarment(g.id, {
      cutout: cutoutOf(current),
      studio,
      imageVariant: 'studio',
      imageUri: studio.uri,
      aspect: studio.aspect,
      studioPending: undefined,
      studioError: undefined,
    });
    // Altes Shop-Foto-Datei aufräumen.
    if (current.studio && current.studio.uri !== studio.uri) void deleteImage(current.studio.uri);
  }
  return studio;
}

/** Wechselt die angezeigte Variante (Original-Freisteller ↔ Shop-Foto). */
export function showImageVariant(g: Garment, variant: 'cutout' | 'studio'): void {
  const target = variant === 'studio' ? g.studio : cutoutOf(g);
  if (!target) return;
  useWardrobe.getState().updateGarment(g.id, {
    cutout: cutoutOf(g),
    imageVariant: variant,
    imageUri: target.uri,
    aspect: target.aspect,
  });
}
