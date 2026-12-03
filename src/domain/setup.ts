import { missingForOutfits } from './outfitEngine';
import type { Category, Garment } from './types';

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
  { count: 3, title: 'Erste Outfits', unlock: 'Du bekommst deine ersten Outfit-Vorschläge aus den eigenen Sachen.' },
  { count: 10, title: 'Vorschläge für jeden Anlass', unlock: 'Ob Büro, Abendessen oder Wochenende: Für jeden Anlass gibt es passende Vorschläge.' },
  { count: 25, title: 'Echte Abwechslung', unlock: 'Ab hier wiederholt sich kaum noch etwas, jeder Morgen bringt neue Kombinationen.' },
  { count: 50, title: 'Dein halber Schrank', unlock: 'Statistik und Ladenhüter-Erkennung werden aussagekräftig.' },
  { count: 100, title: 'Schrank komplett digital', unlock: 'Dein ganzer Schrank ist dabei, und kein Teil hängt mehr vergessen herum.' },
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
const NOUN: Record<Category, { one: string; many: string; second: string }> = {
  tops: { one: 'Oberteil', many: 'Oberteile', second: 'einem zweiten' },
  bottoms: { one: 'Hose oder Rock', many: 'Hosen und Röcke', second: 'einem zweiten Teil' },
  dresses: { one: 'Kleid', many: 'Kleider', second: 'einem zweiten' },
  outerwear: { one: 'Jacke', many: 'Jacken', second: 'einer zweiten' },
  shoes: { one: 'Paar Schuhe', many: 'Schuhe', second: 'einem zweiten Paar' },
  bags: { one: 'Tasche', many: 'Taschen', second: 'einer zweiten' },
  jewelry: { one: 'Schmuckstück', many: 'Schmuck', second: 'einem zweiten' },
  accessories: { one: 'Accessoire', many: 'Accessoires', second: 'einem zweiten' },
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
    if (!c.tops) gaps.push('Oberteile fehlen noch');
    if (!c.bottoms) gaps.push('Hosen oder Röcke fehlen noch');
  }
  if (!c.shoes) gaps.push('Schuhe fehlen noch');
  if (n >= 6 && !c.outerwear) gaps.push('Jacken fehlen noch: für kühle Tage fehlt die äußere Schicht');

  // Knappe Kategorien: ein einzelnes Teil neben gut gefüllten anderen.
  const filled = Math.max(c.tops, c.bottoms + c.dresses);
  if (filled >= 3) {
    for (const cat of CORE) {
      if (c[cat] === 1) gaps.push(`Nur 1 ${NOUN[cat].one}: mit ${NOUN[cat].second} gibt es mehr Kombinationen`);
    }
    // Starkes Ungleichgewicht zwischen Ober- und Unterteilen.
    if (c.bottoms >= 2 && c.tops >= c.bottoms * 3) {
      gaps.push(`${c.tops} Oberteile, aber nur ${c.bottoms} Hosen oder Röcke: ein, zwei mehr bringen Abwechslung`);
    } else if (c.tops >= 2 && c.bottoms >= c.tops * 3) {
      gaps.push(`${c.bottoms} Hosen und Röcke, aber nur ${c.tops} Oberteile: ein, zwei mehr bringen Abwechslung`);
    }
  }
  if (n >= 10 && !c.bags) gaps.push('Noch keine Tasche: Sie rundet jedes Outfit ab');
  else if (n >= 10 && !c.jewelry && !c.accessories) gaps.push('Noch kein Schmuck und keine Accessoires: Kette, Uhr oder Gürtel runden Outfits ab');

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
