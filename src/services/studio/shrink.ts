import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { readImageBase64 } from '@/services/storage/images';

/** Ausschnitt (Anteile von Breite und Höhe) für eine Bildprüfung. */
export async function cropForUpload(uri: string, part: { x0: number; y0: number; x1: number; y1: number }, maxSide: number): Promise<{ base64: string; mime: string }> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const rect = {
    originX: Math.round(probe.width * part.x0),
    originY: Math.round(probe.height * part.y0),
    width: Math.round(probe.width * (part.x1 - part.x0)),
    height: Math.round(probe.height * (part.y1 - part.y0)),
  };
  const context = ImageManipulator.manipulate(uri).crop(rect);
  if (Math.max(rect.width, rect.height) > maxSide) context.resize(rect.width >= rect.height ? { width: maxSide } : { height: maxSide });
  const result = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  if (!result.base64) throw new Error('Ausschnitt ohne Bilddaten');
  return { base64: result.base64, mime: 'image/jpeg' };
}

/**
 * Bilder vor dem Hochladen verkleinern: Das Bildmodell rechnet ohnehin mit
 * fester Auflösung, aber 2 MB statt 100 KB kosten im Mobilfunk mehrere Sekunden.
 * PNG bleibt PNG (Transparenz der Teile), Fotos werden JPEG.
 */
export async function shrinkForUpload(uri: string, maxSide: number): Promise<{ base64: string; mime: string }> {
  const png = uri.startsWith('data:image/png') || /\.png$/i.test(uri);
  try {
    const context = ImageManipulator.manipulate(uri);
    const probe = await context.renderAsync();
    if (Math.max(probe.width, probe.height) > maxSide) {
      context.resize(probe.width >= probe.height ? { width: maxSide } : { height: maxSide });
    }
    const image = await context.renderAsync();
    const result = await image.saveAsync({ format: png ? SaveFormat.PNG : SaveFormat.JPEG, compress: 0.85, base64: true });
    if (result.base64) return { base64: result.base64, mime: png ? 'image/png' : 'image/jpeg' };
  } catch {
    // Verkleinern ist nur eine Beschleunigung – im Fehlerfall das Original senden.
  }
  return { base64: await readImageBase64(uri), mime: png ? 'image/png' : 'image/jpeg' };
}
