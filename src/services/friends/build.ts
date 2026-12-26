import { layoutCollage } from '@/domain/collage';
import { FRIENDS, validateAsk, type AskInput, type AskOption, type AskView } from '@/domain/friends';
import type { Category, Garment } from '@/domain/types';
import { layerOrderFor } from '@/components/studio/layout';
import { t } from '@/i18n';
import { BackendError } from '@/services/backend/api';
import { shrinkForUpload } from '@/services/studio/shrink';
import { hasFit, studioBase } from '@/services/studio/fit';

/** Seitenverhältnis der Collage (Breite/Höhe), in der App und auf der Seite ohne App gleich. */
export const ASK_ASPECT = 0.8;

export interface Look {
  title: string;
  garments: Garment[];
}

/** Ansicht am Modell, wenn jedes Teil dort schon angepasst ist: eingebautes Modell oder das eigene (nach dem Foto der Nutzerin). */
export function modelView(garments: Garment[]): 'model' | 'own' | null {
  const base = studioBase();
  if (!garments.length || !garments.every((g) => hasFit(g, base.key))) return null;
  return typeof base.source === 'number' ? 'model' : 'own';
}

type Load = () => Promise<{ base64: string; mime: string }>;

/**
 * Outfits für den Upload vorbereiten: jedes Bild einmal, dazu die Positionen. Collage = freigestellte Teile,
 * am Modell = Basisbild und Ebenen übereinander. Namen, Preise und Marken gehen nie mit.
 */
export async function buildAsk(question: string, view: AskView, looks: Look[]): Promise<AskInput & { images: { mime: string; data: string }[] }> {
  const index = new Map<string, number>();
  const loads: Load[] = [];
  const image = (key: string, load: Load): number => {
    let n = index.get(key);
    if (n === undefined) {
      n = loads.length;
      index.set(key, n);
      loads.push(load);
    }
    return n;
  };
  const small = (uri: string) => image(uri, () => shrinkForUpload(uri, FRIENDS.imageMaxSide));
  const base = studioBase();
  const actual: AskView = view === 'collage' || looks.length > 1 || modelView(looks[0].garments) !== view ? 'collage' : view;

  const options: AskOption[] = looks.map(({ title, garments }) => {
    const parts = garments.map((g) => ({ category: g.category, garmentId: g.id }));
    const partOf = (g: Garment) => garments.indexOf(g);
    if (actual === 'collage') {
      return { title, parts, slots: layoutCollage(garments, ASK_ASPECT).map((s) => ({ img: small(s.garment.imageUri), left: s.left, top: s.top, width: s.width, height: s.height, part: partOf(s.garment) })) };
    }
    const byCategory: Partial<Record<Category, Garment>> = {};
    for (const g of garments) byCategory[g.category] = g;
    const box = ([x0, y0, x1, y1]: [number, number, number, number]) => ({ left: x0 * 100, top: y0 * 100, width: (x1 - x0) * 100, height: (y1 - y0) * 100 });
    const slots: AskOption['slots'] = [{ img: image(base.key, () => (typeof base.source === 'number' ? base.load() : shrinkForUpload(base.source.uri, FRIENDS.imageMaxSide))), left: 0, top: 0, width: 100, height: 100 }];
    for (const category of layerOrderFor(byCategory)) {
      const g = byCategory[category];
      if (!g?.fitted) continue;
      if (g.fitted.halo) slots.push({ img: small(g.fitted.halo.uri), ...box(g.fitted.halo.box) });
      slots.push({ img: small(g.fitted.uri), ...box(g.fitted.box), part: partOf(g) });
    }
    return { title, parts, slots };
  });

  const input = { question, view: actual, aspect: actual === 'collage' ? ASK_ASPECT : base.aspect, options };
  const check = validateAsk(input, loads.length);
  if (!check.ok) throw new BackendError(t('Dieses Outfit lässt sich so nicht schicken.'), 400);
  const images = await Promise.all(loads.map((load) => load().then(({ base64, mime }) => ({ mime, data: base64 }))));
  return { ...check.value, images };
}
