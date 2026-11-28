import type { Garment, ImageVariant } from '@/domain/types';
import { removeBackground } from '@/services/background/remover';
import { readImageBase64, saveImage } from '@/services/storage/images';
import { useWardrobe } from '@/store/wardrobe';

import { geminiProvider } from './gemini';
import type { StudioProvider } from './types';

export { describeStudioError, StudioError } from './types';

/** Aktiver Anbieter. Wechsel = nur diese Zeile (bzw. später eine Einstellung). */
export function getStudioProvider(): StudioProvider {
  return geminiProvider;
}

export function isStudioAvailable(): boolean {
  return getStudioProvider().isConfigured();
}

/**
 * Shop-Foto für ein vorhandenes Teil: Freisteller → Gemini (Katalogbild auf
 * hellgrauem Grund) → erneut freistellen. So bleibt `imageUri` überall ein
 * transparentes, eng beschnittenes PNG (Kacheln, Mannequin, Collagen).
 */

/** Das freigestellte Ausgangsbild – auch wenn gerade das Shop-Foto angezeigt wird. */
export function cutoutOf(g: Garment): ImageVariant {
  return g.cutout ?? { uri: g.imageUri, aspect: g.aspect };
}

export async function createStudioImage(g: Garment): Promise<ImageVariant> {
  const source = cutoutOf(g);
  const base64 = await readImageBase64(source.uri);
  const mime = source.uri.endsWith('.jpg') || source.uri.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png';
  const { dataUri } = await getStudioProvider().generate({ base64, mime, category: g.category, subcategory: g.subcategory });

  // Hellgrauen Grund entfernen; scheitert das, wird das Katalogbild direkt genutzt.
  const cut = await removeBackground(dataUri).catch(() => null);
  const usable = cut && cut.coverage > 0.05 && cut.coverage < 0.95;
  const name = `${g.id}_s${Date.now().toString(36)}${usable ? '.png' : '.jpg'}`;
  const uri = await saveImage(name, usable ? cut.png : dataUri);
  const aspect = usable ? cut.width / Math.max(1, cut.height) : 3 / 4;
  const studio = { uri, aspect };

  const current = useWardrobe.getState().garments.find((x) => x.id === g.id);
  if (current) {
    useWardrobe.getState().updateGarment(g.id, {
      cutout: cutoutOf(current),
      studio,
      imageVariant: 'studio',
      imageUri: studio.uri,
      aspect: studio.aspect,
    });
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
