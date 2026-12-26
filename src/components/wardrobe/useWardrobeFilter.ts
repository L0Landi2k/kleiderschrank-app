import { useState } from 'react';

import { CATEGORY_LABEL, COLOR_INFO } from '@/domain/catalog';
import { isExcluded, matchesOccasion, resolveOccasion } from '@/domain/occasions';
import { CATEGORIES, COLOR_NAMES, type Category, type ColorName, type CustomOccasion, type Garment, type OccasionId } from '@/domain/types';
import { locale, t } from '@/i18n';

export type SortKey = 'newest' | 'mostWorn' | 'longestUnworn';
export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: 'newest', label: t('Neueste') },
  { value: 'mostWorn', label: t('Am meisten getragen') },
  { value: 'longestUnworn', label: t('Lange nicht getragen') },
];

export interface WardrobeFilter {
  query: string;
  category: Category | 'all';
  color: ColorName | null;
  occasion: OccasionId | null;
  favorites: boolean;
  sort: SortKey;
}

const INITIAL: WardrobeFilter = { query: '', category: 'all', color: null, occasion: null, favorites: false, sort: 'newest' };

function normalize(s: string): string {
  return s.toLocaleLowerCase(locale()).normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function matchesQuery(g: Garment, words: string[]): boolean {
  if (!words.length) return true;
  const hay = normalize(
    [g.name, g.brand ?? '', g.subcategory, CATEGORY_LABEL[g.category], g.material ?? '', ...g.styleTags, ...g.colors.map((c) => COLOR_INFO[c.name]?.label ?? '')].join(' '),
  );
  return words.every((w) => hay.includes(w));
}

function compare(sort: SortKey) {
  return (a: Garment, b: Garment): number => {
    if (sort === 'mostWorn') return b.wearCount - a.wearCount || b.createdAt - a.createdAt;
    if (sort === 'longestUnworn') {
      // Nie getragene Teile zuerst (älteste zuerst), dann nach letztem Tragen.
      const la = a.lastWornAt ?? '';
      const lb = b.lastWornAt ?? '';
      return la === lb ? a.createdAt - b.createdAt : la < lb ? -1 : 1;
    }
    return b.createdAt - a.createdAt;
  };
}

/** Reine Filterlogik für die Kleiderschrank-Ansicht. */
export function applyFilter(garments: Garment[], f: WardrobeFilter, customOccasions: readonly CustomOccasion[] = []) {
  const words = normalize(f.query.trim()).split(/\s+/).filter(Boolean);
  // Derselbe Maßstab wie in den Vorschlägen: getaggt (auch über eingeschlossene Anlässe) und nicht ausgeschlossen.
  const rule = f.occasion ? resolveOccasion(f.occasion, customOccasions) : null;
  const base = garments.filter(
    (g) =>
      matchesQuery(g, words) &&
      (!f.color || g.colors.some((c) => c.name === f.color)) &&
      (!rule || (matchesOccasion(g, rule) && !isExcluded(g, rule))) &&
      (!f.favorites || g.favorite),
  );
  const counts = { all: base.length } as Record<Category | 'all', number>;
  for (const c of CATEGORIES) counts[c] = 0;
  for (const g of base) counts[g.category]++;
  const items = (f.category === 'all' ? base : base.filter((g) => g.category === f.category)).sort(compare(f.sort));
  return { items, counts };
}

/** Farbfamilien, die im Kleiderschrank vorkommen (in Katalogreihenfolge). */
export function presentColors(garments: Garment[]): ColorName[] {
  const set = new Set<ColorName>();
  for (const g of garments) for (const c of g.colors) set.add(c.name);
  return COLOR_NAMES.filter((n) => set.has(n));
}

export function useWardrobeFilter(start?: Partial<WardrobeFilter>) {
  const [filter, setFilter] = useState<WardrobeFilter>({ ...INITIAL, ...start });
  const update = (patch: Partial<WardrobeFilter>) => setFilter((f) => ({ ...f, ...patch }));
  const activeCount = (filter.color ? 1 : 0) + (filter.occasion ? 1 : 0) + (filter.favorites ? 1 : 0);
  const reset = () => setFilter((f) => ({ ...INITIAL, sort: f.sort }));
  return { filter, update, activeCount, reset };
}
