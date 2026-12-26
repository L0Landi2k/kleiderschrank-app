import { router } from 'expo-router';

import { outfitKey } from '@/domain/outfitEngine';
import type { Garment } from '@/domain/types';
import type { Look } from '@/services/friends/build';

/** Outfit für „Freunde fragen“, per Route übergeben: Teil-IDs und Titel. */
export interface LookParam {
  ids: string[];
  title?: string;
}

/**
 * „Freunde fragen“ öffnen: `looks[0]` ist gewählt, die übrigen stehen als „noch eins zur Wahl“ bereit.
 * Ohne Outfits beginnt die Seite mit der Auswahl.
 */
export function openAskFriends(looks: LookParam[] = [], to?: { userId?: string; groupId?: string }) {
  router.push({ pathname: '/friends/new', params: { ...(looks.length ? { looks: JSON.stringify(looks.slice(0, 8)) } : {}), ...to } } as never);
}

/** Route-Parameter lesen; Unbekanntes fällt weg. */
export function parseLooks(raw: unknown): LookParam[] {
  if (typeof raw !== 'string' || raw.length > 6000) return [];
  try {
    const list = JSON.parse(raw) as unknown;
    if (!Array.isArray(list)) return [];
    return list
      .filter((c): c is LookParam => !!c && Array.isArray((c as LookParam).ids))
      .map((c) => ({ ids: c.ids.filter((id) => typeof id === 'string').slice(0, 9), title: typeof c.title === 'string' ? c.title : undefined }));
  } catch {
    return [];
  }
}

export interface Candidate extends Look {
  key: string;
}

/** Teile zu den Kennungen suchen, Doppeltes und Unvollständiges weglassen. */
export function resolveCandidates(params: LookParam[], garments: Garment[]): Candidate[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const out = new Map<string, Candidate>();
  for (const p of params) {
    const items = p.ids.flatMap((id) => byId.get(id) ?? []);
    const key = outfitKey(p.ids);
    if (items.length && items.length === p.ids.length && !out.has(key)) out.set(key, { key, title: p.title?.trim() ?? '', garments: items });
  }
  return [...out.values()];
}
