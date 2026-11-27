import { Asset } from 'expo-asset';

import { newId } from '@/domain/id';
import type { Garment } from '@/domain/types';
import { importImage } from '@/services/storage/images';
import { useWardrobe } from '@/store/wardrobe';

import { DEMO_IMAGES, DEMO_ITEMS } from './demoData';

/**
 * Lädt den Demo-Kleiderschrank. Die Bilder werden wie echte Fotos in die
 * Bildablage kopiert, damit sich Demo-Teile überall gleich verhalten.
 */
export async function loadDemoWardrobe(onProgress?: (done: number, total: number) => void): Promise<number> {
  const existing = new Set(useWardrobe.getState().garments.filter((g) => g.demo).map((g) => g.name));
  const todo = DEMO_ITEMS.filter((item) => !existing.has(item.name));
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
