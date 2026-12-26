import { resolveOccasion } from './occasions';
import { scoreOutfit } from './outfitEngine';
import {
  applyPins,
  conflicts,
  defaultExtras,
  isCompleteOutfit,
  nextOutfitFor,
  tripAccessories,
  tripDayWeather,
  tripLat,
  tripPieces,
  type CapsuleOptions,
} from './trip';
import { accessoryHarmony, accessoryKind } from './tripAccessories';
import type { Garment, StylePrefs, Trip, TripDay, TripExtra } from './types';

/**
 * Koffer von Hand ändern: Teil austauschen, herausnehmen, zusätzlich einpacken, an einem Tag tragen.
 * Reine Funktionen. Grundsätze:
 *  - Was die Nutzerin wählt, gilt: Es steht als `pins` am Tag bzw. in `extraIds` und übersteht jede Neuberechnung.
 *  - So wenig wie möglich ändern: Der Rest des Outfits bleibt, außer es passt mit dem neuen Teil gar nicht mehr.
 *  - Herausgenommenes (`excludedIds`) schlägt die App für diese Reise nicht mehr vor.
 */

export interface TripEditContext {
  /** Aktive Teile, aus denen die App selbst ergänzen darf (samt den Teilen der Reise). */
  garments: Garment[];
  prefs: StylePrefs;
  /** Vergangene Reisetage bleiben, wie sie waren. */
  today: string;
  opts?: Omit<CapsuleOptions, 'seed' | 'keep' | 'exclude'>;
}

/** Erst ab diesem Vorsprung (Punkte der Engine) stellt die App die übrigen Teile eines Tages um. */
export const REFIT_MARGIN = 10;

const without = (list: readonly string[] | undefined, id: string) => (list ?? []).filter((x) => x !== id);
const mapOf = (garments: readonly Garment[]) => new Map(garments.map((g) => [g.id, g]));

/** Tage, an denen das Teil getragen wird; auf Reisen nur ab heute (sind alle vorbei: alle). */
function daysWith(trip: Trip, id: string, today: string): Set<string> {
  const all = trip.days.filter((d) => d.garmentIds.includes(id)).map((d) => d.date);
  const open = all.filter((d) => d >= today);
  return new Set(open.length ? open : all);
}

function patchDay(trip: Trip, date: string, patch: Partial<TripDay>): Trip {
  return { ...trip, days: trip.days.map((d) => (d.date === date ? { ...d, ...patch } : d)) };
}

/** Outfit für einen Tag, das alle `held` enthält; ergänzt aus `garments`. */
function outfitAround(trip: Trip, date: string, held: readonly string[], garments: Garment[], ctx: TripEditContext): string[] | undefined {
  const t = patchDay(trip, date, { garmentIds: [], pins: [...held] });
  return nextOutfitFor(garments, ctx.prefs, t, date, { ...ctx.opts, seed: trip.seed });
}

/** Neues Teil an einem Tag einsetzen: Rest behalten, fehlende Teile ergänzen, nur bei klarem Fehlgriff umstellen. */
function wearOn(trip: Trip, date: string, newId: string, oldId: string | undefined, ctx: TripEditContext): Trip {
  const byId = mapOf(ctx.garments);
  const day = trip.days.find((d) => d.date === date);
  const piece = byId.get(newId);
  if (!day || !piece) return trip;
  const keepId = (id: string) => id !== oldId;
  const pins = [
    ...(day.pins ?? []).filter((id) => {
      const g = byId.get(id);
      return keepId(id) && id !== newId && !!g && !conflicts(g, piece);
    }),
    newId,
  ];
  let ids = applyPins(day.garmentIds.filter(keepId), [newId], byId);
  if (!isCompleteOutfit(ids, byId)) {
    const full = outfitAround(trip, date, ids, ctx.garments, ctx);
    // Nur ergänzen, was zum Anziehen fehlt (Ober-/Unterteil); nicht nebenbei Schmuck oder Tasche dazulegen.
    if (full)
      ids = day.garmentIds.length
        ? applyPins(
            full.filter((id) => ids.includes(id) || ['tops', 'bottoms', 'dresses'].includes(byId.get(id)?.category ?? '')),
            [newId],
            byId,
          )
        : full;
  } else if (!day.locked) {
    // Beißt sich der Rest mit dem neuen Teil? Dann aus dem, was ohnehin im Koffer ist, umstellen.
    const packed = new Set([...tripPieces(trip).filter(keepId), newId]);
    const alt = nextOutfitFor(
      ctx.garments.filter((g) => packed.has(g.id)),
      ctx.prefs,
      patchDay(trip, date, { garmentIds: ids, pins }),
      date,
      { ...ctx.opts, seed: trip.seed },
    );
    const rule = resolveOccasion(day.occasion, ctx.opts?.customOccasions);
    const score = (list: readonly string[]) =>
      scoreOutfit(
        list.map((id) => byId.get(id)).filter((g): g is Garment => !!g),
        rule,
        ctx.prefs,
        date,
      ).score;
    if (alt && isCompleteOutfit(alt, byId) && score(alt) >= score(ids) + REFIT_MARGIN) ids = alt;
  }
  return patchDay(trip, date, { garmentIds: ids, pins });
}

/** Automatik ohne festen Tag, die mit diesem Teil abgelehnt wird. */
function slotOf(trip: Trip, id: string, g: Garment | undefined): string | undefined {
  if (trip.layerIds?.includes(id)) return 'layer';
  return g && accessoryKind(g);
}

/** Nimmt ein Teil aus allen Listen ohne festen Tag. */
function dropLoose(trip: Trip, id: string): Trip {
  return {
    ...trip,
    layerIds: without(trip.layerIds, id),
    reserveIds: without(trip.reserveIds, id),
    accessoryIds: without(trip.accessoryIds, id),
    extraIds: without(trip.extraIds, id),
  };
}

/** Nach jeder Änderung: Accessoires neu abstimmen, Checkliste nachziehen, Haken nur für das, was mitkommt. */
export function finish(before: Trip, after: Trip, ctx: TripEditContext): Trip {
  const accessoryIds = tripAccessories(after, ctx.garments, ctx.prefs);
  const next = { ...after, accessoryIds };
  const pieces = new Set(tripPieces(next));
  return {
    ...next,
    extras: shiftExtras(before.extras, checklist(before, ctx.garments), checklist(next, ctx.garments)),
    packed: next.packed.filter((id) => pieces.has(id)),
  };
}

function checklist(trip: Trip, garments: readonly Garment[]): TripExtra[] {
  const byId = mapOf(garments);
  return defaultExtras(trip.days, tripLat(trip), {
    kinds: trip.kinds,
    luggage: trip.luggage,
    pieces: tripPieces(trip)
      .map((id) => byId.get(id))
      .filter((g): g is Garment => !!g),
    skipped: trip.slotsSkipped,
  });
}

/**
 * Checkliste nach einer Änderung: nur der Unterschied zählt. Was jetzt als Teil im Koffer liegt, fällt weg, was
 * nun fehlt, kommt dazu. Von Hand gelöschte Einträge kommen nicht zurück, Abgehaktes bleibt.
 */
export function shiftExtras(current: readonly TripExtra[], before: readonly TripExtra[], after: readonly TripExtra[]): TripExtra[] {
  const had = new Set(before.map((e) => e.id));
  const has = new Set(after.map((e) => e.id));
  const kept = current.filter((e) => e.packed || !had.has(e.id) || has.has(e.id));
  const ids = new Set(kept.map((e) => e.id));
  return [...kept, ...after.filter((e) => !had.has(e.id) && !ids.has(e.id))];
}

/**
 * Teil durch ein beliebiges anderes aus dem Schrank ersetzen: an allen Reisetagen (das alte bleibt dann zu Hause)
 * oder mit `date` nur an einem Tag.
 */
export function swapPiece(trip: Trip, oldId: string, newId: string, ctx: TripEditContext, date?: string): Trip {
  const byId = mapOf(ctx.garments);
  if (oldId === newId || !byId.has(newId)) return trip;
  let next: Trip = { ...trip, excludedIds: without(trip.excludedIds, newId) };
  const days = date ? new Set([date]) : daysWith(trip, oldId, ctx.today);
  if (!date) {
    const loose = [trip.layerIds, trip.reserveIds, trip.accessoryIds, trip.extraIds].some((l) => l?.includes(oldId));
    const slot = slotOf(trip, oldId, byId.get(oldId));
    next = dropLoose(next, oldId);
    next.excludedIds = [...without(next.excludedIds, oldId), oldId];
    if (loose) {
      next.extraIds = [...without(next.extraIds, newId), newId];
      // Ersetzt durch etwas anderer Art (Schal → Tasche): nicht gleich den nächsten Schal nachlegen.
      if (slot && slot !== accessoryKind(byId.get(newId)!)) next.slotsSkipped = [...new Set([...(next.slotsSkipped ?? []), slot])];
    }
  }
  // Schon Umgestelltes zählt für die weiteren Tage mit (Oberteil vom Vortag, Teile im Koffer).
  for (const d of trip.days) if (days.has(d.date)) next = wearOn(next, d.date, newId, oldId, ctx);
  return finish(trip, next, ctx);
}

/**
 * Teil nicht mitnehmen (Wäsche, verliehen): Es kommt auf dieser Reise nicht mehr vor. Wo ein Outfit ohne es nicht
 * vollständig wäre, sucht die App das Nächstbeste, am liebsten aus dem Koffer; der Rest des Outfits bleibt.
 */
export function removePiece(trip: Trip, id: string, ctx: TripEditContext): Trip {
  const byId = mapOf(ctx.garments);
  const g = byId.get(id);
  const days = daysWith(trip, id, ctx.today);
  const slot = slotOf(trip, id, g);
  const reserve = trip.reserveIds?.includes(id);
  let next = dropLoose({ ...trip, excludedIds: [...without(trip.excludedIds, id), id] }, id);
  if (slot) next.slotsSkipped = [...new Set([...(trip.slotsSkipped ?? []), slot])];
  if (reserve) {
    const kinds = g?.category === 'shoes' ? ['shoes'] : g?.category === 'outerwear' ? ['rain', 'warm'] : ['warm'];
    next.reserveSkipped = [...new Set([...(trip.reserveSkipped ?? []), ...kinds])];
  }
  for (const d of trip.days) {
    if (!days.has(d.date)) continue;
    const rest = without(d.garmentIds, id);
    const pins = without(d.pins, id);
    let ids = rest;
    if (g && ['tops', 'bottoms', 'dresses', 'shoes', 'outerwear'].includes(g.category)) {
      const found = outfitAround(next, d.date, rest, ctx.garments, ctx);
      const filled = found?.filter((x) => rest.includes(x) || (byId.has(x) && conflicts(g, byId.get(x)!)));
      if (filled && isCompleteOutfit(filled, byId)) ids = filled;
      else if (!isCompleteOutfit(rest, byId)) ids = outfitAround(next, d.date, pins, ctx.garments, ctx) ?? (pins.length ? rest : []);
    }
    next = patchDay(next, d.date, { garmentIds: ids, pins });
  }
  return finish(trip, next, ctx);
}

/** Teil an einem bestimmten Tag tragen; was sich ausschließt (anderer Pullover), weicht an diesem Tag. */
export function planPiece(trip: Trip, id: string, date: string, ctx: TripEditContext): Trip {
  if (!mapOf(ctx.garments).has(id)) return trip;
  const next = { ...trip, excludedIds: without(trip.excludedIds, id) };
  return finish(trip, wearOn(next, date, id, undefined, ctx), ctx);
}

/**
 * Zusätzliches Teil einpacken. Passt es an einem Tag ins Outfit, ohne dass dafür etwas anderes ganz aus dem Koffer
 * fällt, wird es dort gleich eingeplant; sonst kommt es ohne festen Tag mit.
 */
export function addPiece(trip: Trip, id: string, ctx: TripEditContext): { trip: Trip; date?: string } {
  const byId = mapOf(ctx.garments);
  const g = byId.get(id);
  if (!g) return { trip };
  const next: Trip = {
    ...trip,
    excludedIds: without(trip.excludedIds, id),
    extraIds: [...without(trip.extraIds, id), id],
  };
  if (accessoryKind(g) || trip.days.some((d) => d.garmentIds.includes(id))) return { trip: finish(trip, next, ctx) };
  let best: { date: string; ids: string[]; gain: number } | undefined;
  for (const d of trip.days) {
    if (d.date < ctx.today || d.locked || !d.garmentIds.length) continue;
    if ((d.pins ?? []).some((p) => byId.has(p) && conflicts(byId.get(p)!, g))) continue;
    const weather = tripDayWeather(d, tripLat(trip));
    if (g.category === 'outerwear' && weather.outer === 'none') continue;
    if (g.seasons.length && !g.seasons.includes(weather.season)) continue;
    const ids = applyPins(d.garmentIds, [id], byId);
    if (!isCompleteOutfit(ids, byId)) continue;
    const elsewhere = new Set(trip.days.filter((x) => x.date !== d.date).flatMap((x) => x.garmentIds));
    if (d.garmentIds.some((x) => !ids.includes(x) && !elsewhere.has(x))) continue;
    const rule = resolveOccasion(d.occasion, ctx.opts?.customOccasions);
    const score = (list: readonly string[]) => scoreOutfit(list.map((x) => byId.get(x)!).filter(Boolean), rule, ctx.prefs, d.date).score;
    const gain = score(ids) - score(d.garmentIds);
    if (gain >= -4 && (!best || gain > best.gain)) best = { date: d.date, ids, gain };
  }
  if (!best) return { trip: finish(trip, next, ctx) };
  const day = trip.days.find((d) => d.date === best!.date)!;
  return { trip: finish(trip, patchDay(next, best.date, { garmentIds: best.ids, pins: [...(day.pins ?? []), id] }), ctx), date: best.date };
}

/** Accessoires für Reisen nachtragen, die vor dieser Funktion angelegt wurden (Outfits bleiben unberührt). */
export function withAccessories(trip: Trip, ctx: TripEditContext): Trip {
  return finish(trip, trip, ctx);
}

/**
 * Wie gut passt jedes Teil als Ersatz für `oldId`? Punkte je Teil derselben Kategorie (höher = besser), für die
 * Reihenfolge in der Auswahl. Die Auswahl selbst bleibt frei: Alles aus dem Schrank ist erlaubt.
 */
export function swapScores(trip: Trip, oldId: string, ctx: TripEditContext, date?: string): Map<string, number> {
  const byId = mapOf(ctx.garments);
  const old = byId.get(oldId);
  const out = new Map<string, number>();
  if (!old) return out;
  const dates = date ? new Set([date]) : daysWith(trip, oldId, ctx.today);
  const days = trip.days.filter((d) => dates.has(d.date));
  const kind = accessoryKind(old);
  const outfit = (d: TripDay) => d.garmentIds.map((id) => byId.get(id)).filter((g): g is Garment => !!g);
  for (const g of ctx.garments) {
    if (g.id === oldId || g.archivedAt || g.category !== old.category) continue;
    if (kind) {
      if (accessoryKind(g) !== kind) continue;
      const worn = trip.days.filter((d) => d.garmentIds.length);
      out.set(g.id, worn.length ? (worn.reduce((a, d) => a + accessoryHarmony(g, outfit(d)), 0) / worn.length) * 100 : 0);
      continue;
    }
    if (!days.length) continue;
    let sum = 0;
    for (const d of days) {
      const season = tripDayWeather(d, tripLat(trip)).season;
      const ids = applyPins(without(d.garmentIds, oldId), [g.id], byId);
      const items = ids.map((id) => byId.get(id)).filter((x): x is Garment => !!x);
      sum += scoreOutfit(items, resolveOccasion(d.occasion, ctx.opts?.customOccasions), ctx.prefs, d.date).score;
      if (g.seasons.length && !g.seasons.includes(season)) sum -= 20;
    }
    out.set(g.id, sum / days.length);
  }
  return out;
}

/** Änderung zurücknehmen; Haken, die seitdem gesetzt oder entfernt wurden, bleiben. */
export function undoEdit(before: Trip, current: Trip): Trip {
  const now = new Set(tripPieces(current));
  const checked = new Map(current.extras.map((e) => [e.id, e.packed]));
  return {
    ...before,
    packed: tripPieces(before).filter((id) => (now.has(id) ? current.packed.includes(id) : before.packed.includes(id))),
    extras: [
      ...before.extras.map((e) => ({ ...e, packed: checked.get(e.id) ?? e.packed })),
      // Seitdem selbst Ergänztes nicht verlieren.
      ...current.extras.filter((e) => !e.group && !before.extras.some((x) => x.id === e.id)),
    ],
  };
}
