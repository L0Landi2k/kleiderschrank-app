import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { brandHintLine, canonicalBrand, wardrobeBrands } from '@/domain/brands';
import { readGarmentLabel } from '@/services/ai/analyzeGarment';
import { useWardrobe } from '@/store/wardrobe';

/** Ergebnis des Etikett-Fotos, fertig für das Formular. */
export interface LabelScanResult {
  /** Sicher gelesene Marke (medium/high). */
  brand?: string;
  /** Nur vermutet (low): als Vorschlag anzeigen. */
  brandGuess?: string;
  size?: string;
  material?: string;
  /** Was die KI gelesen hat (für die Anzeige, wenn keine Marke dabei war). */
  evidence: string;
}

/** Etiketten sind klein: 1024 px reichen zum Lesen und halten das Bild günstig (ca. 0,5 Cent je Foto). */
const LABEL_SIDE = 1024;

/** Foto vom Etikett lesen (zweites Foto, nur auf Wunsch). `ref` = ID des Teils (gleiches Kontingent wie die Erkennung). */
export async function scanGarmentLabel(uri: string, ref: string, size?: { width?: number; height?: number }): Promise<LabelScanResult> {
  const context = ImageManipulator.manipulate(uri);
  const w = size?.width ?? 0;
  const h = size?.height ?? 0;
  if (!w || !h) context.resize({ width: LABEL_SIDE });
  else if (Math.max(w, h) > LABEL_SIDE) context.resize(w >= h ? { width: LABEL_SIDE } : { height: LABEL_SIDE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  const garments = useWardrobe.getState().garments;
  const reading = await readGarmentLabel({ base64: saved.base64 ?? '', ref, knownBrands: brandHintLine(garments) || undefined });
  const name = reading.brand.trim();
  const brand = name && reading.confidence !== 'none' ? canonicalBrand(name, wardrobeBrands(garments)).slice(0, 60) : undefined;
  return {
    ...(brand ? (reading.confidence === 'low' ? { brandGuess: brand } : { brand }) : {}),
    size: reading.size.trim().slice(0, 20) || undefined,
    material: reading.material.trim().slice(0, 60) || undefined,
    evidence: reading.evidence.trim(),
  };
}
