import { t } from '../i18n';
import { CATEGORY_LABEL, COLOR_INFO, FIT_LABEL, PATTERN_LABEL } from './catalog';
import { colorPairScore } from './outfitEngine';
import type { Category, Garment } from './types';

/**
 * Shop-Anprobe: Wie passt ein Teil aus einem Online-Shop zum eigenen Schrank?
 * Reine Rechnung aus dem Bestand (ohne KI): kombinierbare Teile, Ähnliches im Schrank,
 * Stil- und Farbnähe. Die KI formuliert darauf aufbauend das Urteil; diese Zahlen
 * stehen zusätzlich als nachprüfbare Fakten auf dem Ergebnis.
 */

export type ShopCandidate = Pick<Garment, 'id' | 'category' | 'subcategory' | 'name' | 'colors' | 'pattern' | 'styleTags' | 'formality' | 'occasions'>;
type Owned = ShopCandidate & Pick<Garment, 'archivedAt'>;

/** Mit welchen Kategorien wird ein Teil kombiniert? */
const PARTNERS: Record<Category, Category[]> = {
  tops: ['bottoms', 'outerwear', 'shoes'],
  bottoms: ['tops', 'outerwear', 'shoes'],
  dresses: ['outerwear', 'shoes', 'bags'],
  outerwear: ['tops', 'bottoms', 'dresses'],
  shoes: ['bottoms', 'dresses'],
  bags: ['tops', 'dresses', 'outerwear'],
  jewelry: ['tops', 'dresses'],
  accessories: ['tops', 'dresses', 'outerwear'],
};

/** Ab diesem Farbwert gilt ein Paar als „passt“ (neutral + Akzent = 0,4). */
const GOOD_PAIR = 0.4;

const mainColor = (g: Pick<Garment, 'colors'>) => g.colors[0]?.name ?? 'grey';

/** Teile im Schrank, mit denen das neue Teil farblich gut kombinierbar ist. */
export function combinableWith<T extends Owned>(candidate: ShopCandidate, garments: readonly T[]): T[] {
  const partners = PARTNERS[candidate.category];
  const c = mainColor(candidate);
  return garments.filter((g) => !g.archivedAt && g.id !== candidate.id && partners.includes(g.category) && colorPairScore(c, mainColor(g)) >= GOOD_PAIR);
}

/** Wortstamm für den Vergleich der Art („Jeans“, „Skinny-Jeans“ → „jeans“). */
function kindWords(g: Pick<Garment, 'subcategory' | 'name'>): string[] {
  return `${g.subcategory} ${g.name}`
    .toLowerCase()
    .split(/[^a-zäöüß]+/)
    .filter((w) => w.length >= 4);
}

/** Sehr ähnliche Teile im Schrank: gleiche Kategorie, gleiche Hauptfarbe, ähnliche Art. */
export function similarOwned<T extends Owned>(candidate: ShopCandidate, garments: readonly T[]): T[] {
  const words = kindWords(candidate);
  const c = mainColor(candidate);
  return garments.filter((g) => {
    if (g.archivedAt || g.id === candidate.id || g.category !== candidate.category || mainColor(g) !== c) return false;
    if (!words.length) return true;
    const other = kindWords(g);
    return words.some((w) => other.some((o) => o.includes(w) || w.includes(o)));
  });
}

export interface StyleStats {
  /** Anteil der Stil-Tags des Teils, die im Schrank schon vorkommen (0..1); null ohne Tags. */
  tagOverlap: number | null;
  /** Abstand zur mittleren Formalität des Schranks (0 = genau gleich). */
  formalityGap: number;
  /** Anteil der Schrankteile, deren Hauptfarbe gut zur Hauptfarbe des Teils passt (0..1). */
  colorHarmony: number;
}

export function styleStats(candidate: ShopCandidate, garments: readonly Owned[]): StyleStats {
  const active = garments.filter((g) => !g.archivedAt && g.id !== candidate.id);
  if (!active.length) return { tagOverlap: null, formalityGap: 0, colorHarmony: 0 };
  const owned = new Set(active.flatMap((g) => g.styleTags.map((t) => t.toLowerCase())));
  const tags = candidate.styleTags.map((t) => t.toLowerCase());
  const tagOverlap = tags.length ? tags.filter((t) => owned.has(t)).length / tags.length : null;
  const meanFormality = active.reduce((sum, g) => sum + g.formality, 0) / active.length;
  const c = mainColor(candidate);
  const colorHarmony = active.filter((g) => colorPairScore(c, mainColor(g)) >= GOOD_PAIR).length / active.length;
  return { tagOverlap, formalityGap: Math.abs(candidate.formality - meanFormality), colorHarmony };
}

/** Urteil der Stilprüfung. */
export const SHOP_VERDICTS = ['match', 'addition', 'exotic'] as const;
export type ShopVerdict = (typeof SHOP_VERDICTS)[number];

export const SHOP_VERDICT_LABEL: Record<ShopVerdict, string> = {
  match: t('Passt zu deinem Stil'),
  addition: t('Schöne Ergänzung'),
  exotic: t('Eher ungewohnt für dich'),
};

/**
 * Rückfall-Urteil allein aus den Zahlen (wenn die KI keins liefert):
 * viele Kombinationen und bekannte Stil-Tags = passt, wenig von beidem = ungewohnt.
 */
export function localVerdict(stats: StyleStats, combinable: number): ShopVerdict {
  const tags = stats.tagOverlap ?? 0.5;
  if (combinable >= 3 && tags >= 0.5 && stats.formalityGap <= 1.2) return 'match';
  if (combinable === 0 || (tags < 0.25 && stats.formalityGap > 1.5)) return 'exotic';
  return 'addition';
}

/**
 * Kurzfassung des Schranks für die KI: eine Zeile je Teil plus Zusammenfassung.
 * Bewusst knapp (Tokens kosten Geld), höchstens `limit` Teile.
 */
export function wardrobeDigest(garments: readonly (Owned & Pick<Garment, 'fit'>)[], limit = 150): string {
  const active = garments.filter((g) => !g.archivedAt);
  if (!active.length) return 'Der Kleiderschrank ist noch leer.';
  const colorCount = new Map<string, number>();
  const tagCount = new Map<string, number>();
  for (const g of active) {
    const c = COLOR_INFO[mainColor(g)].label;
    colorCount.set(c, (colorCount.get(c) ?? 0) + 1);
    for (const t of g.styleTags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  }
  const top = (m: Map<string, number>, n: number) =>
    [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, n)
      .map(([k, v]) => `${k} (${v})`)
      .join(', ');
  const lines = active
    .slice(0, limit)
    .map((g) =>
      [
        g.id,
        CATEGORY_LABEL[g.category],
        g.name,
        g.colors.map((c) => COLOR_INFO[c.name].label).join('/'),
        g.pattern !== 'solid' ? PATTERN_LABEL[g.pattern] : '',
        FIT_LABEL[g.fit],
        g.styleTags.join(' '),
        `F${g.formality}`,
      ]
        .filter(Boolean)
        .join(' | '),
    );
  return [
    `${active.length} Teile. Häufigste Farben: ${top(colorCount, 6)}. Häufigste Stil-Tags: ${top(tagCount, 8) || 'keine'}.`,
    'Teile (ID | Kategorie | Name | Farben | Muster | Schnitt | Stil-Tags | Formalität 1–5):',
    ...lines,
  ].join('\n');
}
