import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { cropRect, toPixels, type GroupItem } from '@/domain/groupPhoto';
import { newId } from '@/domain/id';
import { detectGarments } from '@/services/ai/detectGarments';
import { enqueueQuickImport } from '@/services/quickImport';

/**
 * Mehrere Teile auf einem Foto: Foto → KI findet die Teile (Rahmen) → Nutzerin wählt aus →
 * je Teil ein Ausschnitt in voller Auflösung → Schnell-Import (Teil herauslösen, erkennen, freistellen).
 */

/** Seitenlänge des Bildes, auf dem die KI die Teile sucht (mehr bringt bei Claude keine Genauigkeit). */
const DETECT_SIDE = 1568;
/** Ausschnitte werden höchstens so groß weitergegeben (die Pipeline verkleinert ohnehin auf 1280). */
const CROP_SIDE = 1600;

export interface GroupPhoto {
  /** Verkleinertes Foto (JPEG, Data-URI) für die Anzeige mit Rahmen. */
  previewUri: string;
  /** Seitenverhältnis Breite/Höhe. */
  aspect: number;
  items: GroupItem[];
}

/** Teile auf dem Foto finden. */
export async function detectGroupPhoto(uri: string): Promise<GroupPhoto> {
  const source = await ImageManipulator.manipulate(uri).renderAsync();
  const { width, height } = source;
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > DETECT_SIDE) context.resize(width >= height ? { width: DETECT_SIDE } : { height: DETECT_SIDE });
  const image = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  const base64 = image.base64 ?? '';
  const items = await detectGarments({ base64, ref: newId('grp_') });
  return { previewUri: `data:image/jpeg;base64,${base64}`, aspect: image.width / Math.max(1, image.height), items };
}

/** Ausschnitt um ein Teil in voller Auflösung des Ausgangsfotos. */
async function cropItem(uri: string, width: number, height: number, item: GroupItem): Promise<{ uri: string; width: number; height: number }> {
  const rect = toPixels(cropRect(item.box), width, height);
  const context = ImageManipulator.manipulate(uri).crop(rect);
  if (Math.max(rect.width, rect.height) > CROP_SIDE) context.resize(rect.width >= rect.height ? { width: CROP_SIDE } : { height: CROP_SIDE });
  const result = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.92 });
  return { uri: result.uri, width: result.width, height: result.height };
}

/** Gewählte Teile zuschneiden und im Hintergrund importieren. Liefert die Zahl der übergebenen Teile. */
export async function importGroupItems(uri: string, items: readonly GroupItem[]): Promise<number> {
  if (!items.length) return 0;
  const source = await ImageManipulator.manipulate(uri).renderAsync();
  const crops = await Promise.all(items.map((item) => cropItem(uri, source.width, source.height, item)));
  enqueueQuickImport(crops.map((c, i) => ({ ...c, extract: { label: items[i].label, category: items[i].category } })));
  return crops.length;
}
