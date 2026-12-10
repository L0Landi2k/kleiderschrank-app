import { missingForOutfits } from './outfitEngine';
import type { Category, Garment } from './types';
import { t } from '../i18n';

/**
 * Schrank-Aufbau: Meilensteine nach Anzahl der Teile und Hinweise, welche
 * Kategorien noch fehlen. Reine Logik; die Aufrufer übergeben nur aktive Teile
 * (Demo-Teile zählen mit).
 */

export interface SetupStage {
  /** Ab dieser Anzahl Teile ist die Stufe erreicht. */
  count: number;
  title: string;
  /** Was die Stufe bringt (ganzer deutscher Satz). */
  unlock: string;
}

export const SETUP_STAGES: readonly SetupStage[] = [
  { count: 3, title: t('Erste Outfits'), unlock: t('Du bekommst deine ersten Outfit-Vorschläge aus den eigenen Sachen.') },
  { count: 10, title: t('Vorschläge für jeden Anlass'), unlock: t('Ob Büro, Abendessen oder Wochenende: Für jeden Anlass gibt es passende Vorschläge.') },
  { count: 25, title: t('Echte Abwechslung'), unlock: t('Ab hier wiederholt sich kaum noch etwas, jeder Morgen bringt neue Kombinationen.') },
  { count: 50, title: t('Dein halber Schrank'), unlock: t('Statistik und Ladenhüter-Erkennung werden aussagekräftig.') },
  { count: 100, title: t('Schrank komplett digital'), unlock: t('Dein ganzer Schrank ist dabei, und kein Teil hängt mehr vergessen herum.') },
];

export interface SetupProgress {
  count: number;
  /** Zuletzt erreichte Stufe oder null (noch keine). */
  stage: SetupStage | null;
  /** Nächste Stufe oder null (alle erreicht). */
  next: SetupStage | null;
  /** Fehlende Teile bis zur nächsten Stufe (0, wenn alle erreicht). */
  toNext: number;
  /** Fortschritt 0..1 von der vorigen zur nächsten Stufe. */
  progress: number;
  /** true, sobald die Outfit-Engine aus den Teilen Outfits bilden kann. */
  outfitsReady: boolean;
  /** Höchstens zwei kurze Hinweise auf fehlende oder zu knappe Kategorien. */
  gaps: string[];
}

/** Einzahl/Mehrzahl je Kategorie für die Hinweise. */
const NOUN: Record<Category, { one: string; many: string; second: string; onlyOne: string }> = {
  tops: { one: t('Oberteil'), many: t('Oberteile'), second: 'einem zweiten', onlyOne: t('Nur 1 Oberteil: mit einem zweiten gibt es mehr Kombinationen') },
  bottoms: { one: t('Hose oder Rock'), many: t('Hosen und Röcke'), second: 'einem zweiten Teil', onlyOne: t('Nur 1 Hose oder Rock: mit einem zweiten Teil gibt es mehr Kombinationen') },
  dresses: { one: t('Kleid'), many: t('Kleider'), second: 'einem zweiten', onlyOne: t('Nur 1 Kleid: mit einem zweiten gibt es mehr Kombinationen') },
  outerwear: { one: t('Jacke'), many: t('Jacken'), second: 'einer zweiten', onlyOne: t('Nur 1 Jacke: mit einer zweiten gibt es mehr Kombinationen') },
  shoes: { one: t('Paar Schuhe'), many: t('Schuhe'), second: 'einem zweiten Paar', onlyOne: t('Nur 1 Paar Schuhe: mit einem zweiten Paar gibt es mehr Kombinationen') },
  bags: { one: t('Tasche'), many: t('Taschen'), second: 'einer zweiten', onlyOne: t('Nur 1 Tasche: mit einer zweiten gibt es mehr Kombinationen') },
  jewelry: { one: t('Schmuckstück'), many: t('Schmuck'), second: 'einem zweiten', onlyOne: t('Nur 1 Schmuckstück: mit einem zweiten gibt es mehr Kombinationen') },
  accessories: { one: t('Accessoire'), many: t('Accessoires'), second: 'einem zweiten', onlyOne: t('Nur 1 Accessoire: mit einem zweiten gibt es mehr Kombinationen') },
};

/** Kategorien, bei denen ein einzelnes Teil die Kombinationen spürbar begrenzt. */
const CORE: Category[] = ['tops', 'bottoms', 'shoes', 'outerwear'];

function countByCategory(garments: Garment[]): Record<Category, number> {
  const c: Record<Category, number> = { tops: 0, bottoms: 0, dresses: 0, outerwear: 0, shoes: 0, bags: 0, jewelry: 0, accessories: 0 };
  for (const g of garments) if (g.category in c) c[g.category]++;
  return c;
}

/** Hinweise auf fehlende oder knappe Kategorien, wichtigste zuerst. */
export function setupGaps(garments: Garment[]): string[] {
  const n = garments.length;
  if (n === 0) return [];
  const c = countByCategory(garments);
  const gaps: string[] = [];

  // Grundausstattung für Outfits: Oberteil + Hose/Rock oder ein Kleid.
  if (!c.dresses) {
    if (!c.tops) gaps.push(t('Oberteile fehlen noch'));
    if (!c.bottoms) gaps.push(t('Hosen oder Röcke fehlen noch'));
  }
  if (!c.shoes) gaps.push(t('Schuhe fehlen noch'));
  if (n >= 6 && !c.outerwear) gaps.push(t('Jacken fehlen noch: für kühle Tage fehlt die äußere Schicht'));

  // Knappe Kategorien: ein einzelnes Teil neben gut gefüllten anderen.
  const filled = Math.max(c.tops, c.bottoms + c.dresses);
  if (filled >= 3) {
    for (const cat of CORE) {
      if (c[cat] === 1) gaps.push(NOUN[cat].onlyOne);
    }
    // Starkes Ungleichgewicht zwischen Ober- und Unterteilen.
    if (c.bottoms >= 2 && c.tops >= c.bottoms * 3) {
      gaps.push(t('{tops} Oberteile, aber nur {bottoms} Hosen oder Röcke: ein, zwei mehr bringen Abwechslung', { tops: c.tops, bottoms: c.bottoms }));
    } else if (c.tops >= 2 && c.bottoms >= c.tops * 3) {
      gaps.push(t('{bottoms} Hosen und Röcke, aber nur {tops} Oberteile: ein, zwei mehr bringen Abwechslung', { bottoms: c.bottoms, tops: c.tops }));
    }
  }
  if (n >= 10 && !c.bags) gaps.push(t('Noch keine Tasche: Sie rundet jedes Outfit ab'));
  else if (n >= 10 && !c.jewelry && !c.accessories) gaps.push(t('Noch kein Schmuck und keine Accessoires: Kette, Uhr oder Gürtel runden Outfits ab'));

  return gaps.slice(0, 2);
}

/** Stand des Schrank-Aufbaus für die übergebenen (aktiven) Teile. */
export function setupProgress(garments: Garment[]): SetupProgress {
  const count = garments.length;
  let stage: SetupStage | null = null;
  let next: SetupStage | null = null;
  for (const s of SETUP_STAGES) {
    if (count >= s.count) stage = s;
    else {
      next = s;
      break;
    }
  }
  const from = stage?.count ?? 0;
  const progress = next ? Math.min(1, Math.max(0, (count - from) / (next.count - from))) : 1;
  return {
    count,
    stage,
    next,
    toNext: next ? next.count - count : 0,
    progress,
    outfitsReady: missingForOutfits(garments) === null,
    gaps: setupGaps(garments),
  };
}
