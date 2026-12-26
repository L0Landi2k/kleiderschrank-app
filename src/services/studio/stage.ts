import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';
import { create } from 'zustand';

import type { SceneId } from '@/domain/studioScene';
import type { FittedLayer } from '@/domain/types';
import { composeOutfit, cutPerson } from '@/services/background/remover';
import { deleteImage, readImageBase64, rebaseImageUri, saveImage } from '@/services/storage/images';
import { kvStorage } from '@/services/storage/kv';

import type { StudioBase } from './fit';

/**
 * Bilder für die Studio-Bühne: Modell, Outfit und Anprobe-Foto ohne Studiohintergrund, damit sie vor einer Kulisse
 * stehen können. Alles rechnet das Gerät (Freisteller-Worker), nichts davon kostet KI-Aufrufe.
 */

export const SCENE_IMAGES: Record<Exclude<SceneId, 'wall'>, { full: number; thumb: number }> = {
  morning: { full: require('../../../assets/studio/stage/morning.jpg') as number, thumb: require('../../../assets/studio/stage/morning-thumb.jpg') as number },
  closet: { full: require('../../../assets/studio/stage/closet.jpg') as number, thumb: require('../../../assets/studio/stage/closet-thumb.jpg') as number },
  evening: { full: require('../../../assets/studio/stage/evening.jpg') as number, thumb: require('../../../assets/studio/stage/evening-thumb.jpg') as number },
  mirror: { full: require('../../../assets/studio/stage/mirror.jpg') as number, thumb: require('../../../assets/studio/stage/mirror-thumb.jpg') as number },
};

type Box = [number, number, number, number];

/** Freigestelltes Studio-Modell, deckungsgleich zum Basisbild. */
export interface ModelCut {
  key: string;
  source: number | { uri: string };
  box: Box;
}

/** Eingebaute Modelle: fertig freigestellt in der App (`box` = Lage des Körpers im Bild). */
const BUNDLED: Record<string, ModelCut> = {
  'model-women-v1': { key: 'model-women-v1', source: require('../../../assets/studio/cut-women.webp') as number, box: [0.2943, 0.0574, 0.7044, 0.9484] },
  'model-men-v1': { key: 'model-men-v1', source: require('../../../assets/studio/cut-men.webp') as number, box: [0.2682, 0.0574, 0.7409, 0.939] },
  'model-women-back-v1': { key: 'model-women-back-v1', source: require('../../../assets/studio/cut-women-back.webp') as number, box: [0.3008, 0.0589, 0.7096, 0.9484] },
  'model-men-back-v1': { key: 'model-men-back-v1', source: require('../../../assets/studio/cut-men-back.webp') as number, box: [0.2682, 0.0567, 0.7396, 0.9397] },
};

/** Freigestellte persönliche Modelle (vorn und hinten), damit die Bühne beim nächsten Start sofort steht. */
const CUTS_KEY = 'studio-cuts-v1';
interface SavedCut {
  key: string;
  uri: string;
  box: Box;
}

interface StageState {
  models: Record<string, ModelCut | 'failed'>;
  outfits: Record<string, string>;
  photos: Record<string, string | 'failed'>;
}

const useStage = create<StageState>(() => ({ models: {}, outfits: {}, photos: {} }));

/** So viele fertige Bilder bleiben im Speicher (je etwa 1 MB). */
const KEEP = 12;
function keepLast<T>(all: Record<string, T>, key: string, value: T): Record<string, T> {
  const entries = Object.entries(all).filter(([k]) => k !== key);
  return Object.fromEntries([...entries.slice(-(KEEP - 1)), [key, value]]);
}

const running = new Set<string>();

function once(id: string, job: () => Promise<void>, fail: () => void): void {
  if (running.has(id)) return;
  running.add(id);
  job()
    .catch(fail)
    .finally(() => running.delete(id));
}

async function dataUri(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  const mime = /\.png(\?|$)/i.test(uri) ? 'image/png' : /\.webp(\?|$)/i.test(uri) ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${await readImageBase64(uri)}`;
}

async function sourceUri(source: number | { uri: string }): Promise<string> {
  if (typeof source !== 'number') return dataUri(source.uri);
  const asset = await Asset.fromModule(source).downloadAsync();
  return `data:image/${asset.type === 'webp' ? 'webp' : 'jpeg'};base64,${await readImageBase64(asset.localUri ?? asset.uri)}`;
}

async function readCuts(): Promise<SavedCut[]> {
  try {
    const list = JSON.parse((await kvStorage.getItem(CUTS_KEY)) ?? '[]') as SavedCut[];
    return Array.isArray(list) ? list.filter((c) => c && typeof c.key === 'string' && typeof c.uri === 'string' && Array.isArray(c.box)).map((c) => ({ ...c, key: rebaseImageUri(c.key) ?? c.key, uri: rebaseImageUri(c.uri) ?? c.uri })) : [];
  } catch {
    return [];
  }
}

async function cutModel(base: StudioBase): Promise<void> {
  const set = (cut: ModelCut | 'failed') => useStage.setState((s) => ({ models: { ...s.models, [base.key]: cut } }));
  const saved = await readCuts();
  const known = saved.find((c) => c.key === base.key);
  if (known && (await readImageBase64(known.uri).catch(() => ''))) {
    set({ key: base.key, source: { uri: known.uri }, box: known.box });
    return;
  }
  const image = await base.load();
  const result = await cutPerson(`data:${image.mime};base64,${image.base64}`);
  if (!result.reliable || !result.box) {
    set('failed');
    return;
  }
  const uri = await saveImage(`studio_cut_${Date.now().toString(36)}.png`, result.png);
  set({ key: base.key, source: { uri }, box: result.box });
  // Vorder- und Rückseite des aktuellen Modells behalten, ältere wegräumen.
  const list = [{ key: base.key, uri, box: result.box }, ...saved.filter((c) => c.key !== base.key)];
  await kvStorage.setItem(CUTS_KEY, JSON.stringify(list.slice(0, 2)));
  for (const old of list.slice(2)) void deleteImage(old.uri);
}

/** Freigestelltes Modell: `undefined` = wird noch gerechnet, `null` = nicht möglich (dann bleibt der graue Grund). */
export function useModelCut(base: StudioBase, enabled: boolean): ModelCut | null | undefined {
  const bundled = BUNDLED[base.key];
  const state = useStage((s) => s.models[base.key]);
  const needed = enabled && !bundled && !state;
  useEffect(() => {
    if (!needed) return;
    once(`model|${base.key}`, () => cutModel(base), () => useStage.setState((s) => ({ models: { ...s.models, [base.key]: 'failed' } })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, base.key]);
  if (bundled) return bundled;
  return state === 'failed' ? null : state;
}

/** Ebene in Zeichenreihenfolge, beim reingesteckten Oberteil mit Bundlinie. */
export interface StageLayer {
  layer: FittedLayer;
  clip?: { line: number; span: readonly [number, number] };
}

export function outfitKey(baseKey: string, layers: readonly StageLayer[]): string {
  return [baseKey, ...layers.map((l) => `${l.layer.uri}${l.clip ? `@${l.clip.line.toFixed(4)}` : ''}`)].join('|');
}

/** Kurz warten, damit schnelles Durchwischen nichts rechnet. */
const COMPOSE_DELAY_MS = 140;

/** Ganzes Outfit als ein freigestelltes Bild: `undefined` = wird gerechnet, `null` = nicht möglich (Ebenen zeigen). */
export function useOutfitCut(base: StudioBase, model: ModelCut | null | undefined, layers: readonly StageLayer[]): string | null | undefined {
  const key = outfitKey(base.key, layers);
  const image = useStage((s) => s.outfits[key]);
  const [failed, setFailed] = useState<string>();
  const needed = !!model && layers.length > 0 && !image && failed !== key;
  useEffect(() => {
    if (!needed || !model) return;
    const timer = setTimeout(
      () =>
        once(
          `outfit|${key}`,
          async () => {
            const parts = await Promise.all(
              layers.map(async ({ layer, clip }) => ({
                png: await dataUri(layer.uri),
                box: layer.box,
                halo: layer.halo ? { png: await dataUri(layer.halo.uri), box: layer.halo.box } : undefined,
                clip,
              })),
            );
            const load = async () => {
              const [image, cut] = await Promise.all([base.load(), sourceUri(model.source)]);
              return { base: `data:${image.mime};base64,${image.base64}`, model: cut };
            };
            const { png } = await composeOutfit(base.key, load, parts);
            useStage.setState((s) => ({ outfits: keepLast(s.outfits, key, png) }));
          },
          () => setFailed(key),
        ),
      COMPOSE_DELAY_MS,
    );
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, key]);
  if (!model || failed === key) return null;
  return image;
}

/** Anprobe-Foto ohne Hintergrund: `undefined` = wird gerechnet, `null` = nicht möglich (Foto im Ganzen zeigen). */
export function usePhotoCut(uri: string | undefined, model: ModelCut | null | undefined, aspect: number): string | null | undefined {
  const image = useStage((s) => (uri ? s.photos[uri] : undefined));
  const needed = !!uri && !!model && !image;
  useEffect(() => {
    if (!needed || !uri || !model) return;
    const set = (value: string | 'failed') => useStage.setState((s) => ({ photos: keepLast(s.photos, uri, value) }));
    once(
      `photo|${uri}`,
      async () => {
        const result = await cutPerson(await dataUri(uri), { aspect, box: model.box });
        set(result.reliable ? result.png : 'failed');
      },
      () => set('failed'),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, uri]);
  if (!uri || model === null || image === 'failed') return null;
  return image;
}
