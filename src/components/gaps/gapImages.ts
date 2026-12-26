import type { WardrobeType } from '@/domain/types';
import type { GapId } from '@/domain/wardrobeGaps';

/**
 * Beispielbilder der Basics (KI-erzeugt, markenfrei, freigestellt; keine Produkte eines Shops).
 * `aspect` = Breite/Höhe, für die Anordnung in der Collage.
 */
interface GapImageFile {
  source: number;
  aspect: number;
}

const GAP_IMAGES: Record<GapId, GapImageFile> = {
  'white-tee': { source: require('../../../assets/gaps/white-tee.webp'), aspect: 541 / 640 },
  'white-blouse': { source: require('../../../assets/gaps/white-blouse.webp'), aspect: 502 / 640 },
  'white-shirt': { source: require('../../../assets/gaps/white-shirt.webp'), aspect: 481 / 640 },
  'grey-knit': { source: require('../../../assets/gaps/grey-knit.webp'), aspect: 522 / 640 },
  jeans: { source: require('../../../assets/gaps/jeans.webp'), aspect: 232 / 640 },
  'black-trousers': { source: require('../../../assets/gaps/black-trousers.webp'), aspect: 235 / 640 },
  'beige-chino': { source: require('../../../assets/gaps/beige-chino.webp'), aspect: 246 / 640 },
  'black-dress': { source: require('../../../assets/gaps/black-dress.webp'), aspect: 344 / 640 },
  trench: { source: require('../../../assets/gaps/trench.webp'), aspect: 366 / 640 },
  blazer: { source: require('../../../assets/gaps/blazer.webp'), aspect: 482 / 640 },
  'white-sneakers': { source: require('../../../assets/gaps/white-sneakers.webp'), aspect: 640 / 333 },
  'black-boots': { source: require('../../../assets/gaps/black-boots.webp'), aspect: 640 / 460 },
  'black-bag': { source: require('../../../assets/gaps/black-bag.webp'), aspect: 574 / 640 },
};

/** Eigener Schnitt je Schranktyp, wo er sichtbar anders ist (sonst gilt das Bild oben). */
const BY_TYPE: Partial<Record<WardrobeType, Partial<Record<GapId, GapImageFile>>>> = {
  women: {
    'white-tee': { source: require('../../../assets/gaps/white-tee-women.webp'), aspect: 520 / 640 },
    'black-trousers': { source: require('../../../assets/gaps/black-trousers-women.webp'), aspect: 216 / 640 },
    blazer: { source: require('../../../assets/gaps/blazer-women.webp'), aspect: 448 / 640 },
  },
  men: {
    trench: { source: require('../../../assets/gaps/trench-men.webp'), aspect: 383 / 640 },
    'black-boots': { source: require('../../../assets/gaps/black-boots-men.webp'), aspect: 640 / 492 },
  },
};

export const gapImage = (id: GapId, type?: WardrobeType): GapImageFile => (type && BY_TYPE[type]?.[id]) ?? GAP_IMAGES[id];
