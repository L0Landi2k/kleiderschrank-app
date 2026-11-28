import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { readImageBase64 } from '@/services/storage/images';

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
