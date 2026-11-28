import { Asset } from 'expo-asset';

import { newId } from '@/domain/id';
import { fitsWardrobe } from '@/domain/gender';
import type { Garment, GarmentGender } from '@/domain/types';
import { importImage } from '@/services/storage/images';
import { useWardrobe } from '@/store/wardrobe';

import { DEMO_IMAGES, DEMO_ITEMS } from './demoData';

/**
 * Zuordnung der Demo-Teile. Alles, was hier fehlt, ist ein Damenteil
 * (der Datensatz stammt überwiegend aus Damenmode).
 */
const DEMO_GENDER: Record<string, GarmentGender> = {
  d05: 'unisex', // Rollkragenpullover
  d06: 'unisex', // Feinstrick-Pullover
  d09: 'unisex', // Bomberjacke
  d12: 'unisex', // Cargohose
  d13: 'unisex', // Jeans
  d14: 'unisex', // Stoffhose grau
  d16: 'men', // Businesshemd gestreift
  d17: 'men', // Businesshemd hellblau
  d19: 'unisex', // Pennyloafer
  d20: 'unisex', // Sneaker
  d21: 'unisex', // Slipper
  d22: 'men', // Schnürschuhe
  d27: 'unisex', // T-Shirt weiß
  d28: 'unisex', // T-Shirt schwarz
  d30: 'unisex', // Baseballcap
  d31: 'unisex', // Fischerhut
};

/**
 * Lädt den Demo-Kleiderschrank passend zum gewählten Schranktyp: bei „Herren“
 * nur Herren- und Unisex-Teile, bei „Damen“ nur Damen- und Unisex-Teile. Die Bilder werden wie echte Fotos in die
 * Bildablage kopiert, damit sich Demo-Teile überall gleich verhalten.
 */
export async function loadDemoWardrobe(onProgress?: (done: number, total: number) => void): Promise<number> {
  const existing = new Set(useWardrobe.getState().garments.filter((g) => g.demo).map((g) => g.name));
  const type = useWardrobe.getState().profile.wardrobeType;
  const tagged = DEMO_ITEMS.map((item) => ({ ...item, gender: DEMO_GENDER[item.key] ?? ('women' as GarmentGender) }));
  const todo = tagged.filter((item) => !existing.has(item.name) && fitsWardrobe(item, type));
  const garments: Garment[] = [];
  let done = 0;
  for (const item of todo) {
    const asset = Asset.fromModule(DEMO_IMAGES[item.key]);
    await asset.downloadAsync().catch(() => undefined);
    const id = newId('g_');
    const { key: _key, ...fields } = item;
    const imageUri = await importImage(`${id}.png`, asset.localUri ?? asset.uri);
    garments.push({
      id,
      createdAt: Date.now() - done * 1000,
      imageUri,
      ...fields,
      favorite: false,
      wearCount: 0,
      demo: true,
    });
    onProgress?.(++done, todo.length);
  }
  if (garments.length) useWardrobe.getState().addGarments(garments);
  return garments.length;
}
