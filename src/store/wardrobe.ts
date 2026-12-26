import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { WardrobeData } from '@/domain/backup';
import { isoDate } from '@/domain/catalog';
import { newId } from '@/domain/id';
import { applyFeedback, bagSizeOf, lessOf, type LessTarget } from '@/domain/outfitEngine';
import { seedFromQuiz } from '@/domain/styleProfile';
import { feltTemperature } from '@/domain/weather';
import { allOccasions, currentOccasions, type OccasionRule } from '@/domain/occasions';
import { dropGarmentsFromPlans, upsertPlan } from '@/domain/planning';
import { activeGarments, addDays, KEEP_DAYS } from '@/domain/rotation';
import {
  EMPTY_PREFS,
  type CustomOccasion,
  type CustomOccasionId,
  type FittedLayer,
  type Garment,
  type OccasionId,
  type Outfit,
  type OutfitFeedback,
  type PlannedOutfit,
  type Profile,
  type StylePrefs,
  type StyleQuizAnswers,
  type WearEntry,
} from '@/domain/types';
import { releaseGarmentSlot } from '@/store/account';
import { useTrips } from '@/store/trips';
import { selectDay, useWeather } from '@/store/weather';
import { deleteImage, rebaseImageUri } from '@/services/storage/images';
import { track } from '@/services/metrics/bus';
import { kvStorage } from '@/services/storage/kv';

/** Arten, die als Tasche gelten (für Teile, die vor der Kategorie „Taschen“ als Accessoire angelegt wurden). */
const BAG_HINT = /tasche|clutch|shopper|rucksack|\bbag\b|tote|beutel|weekender|pochette/i;
/** Schmuck und Uhren lagen früher bei den Accessoires. */
const JEWELRY_HINT = /schmuck|kette|collier|anhänger|choker|ohrring|ohrstecker|ohrhänger|creole|\bring\b|ringe\b|siegelring|armband|armreif|armkette|brosche|uhr\b|armbanduhr|smartwatch|perle|jewel|necklace|earring|bracelet|watch/i;

interface WardrobeState extends WardrobeData {
  /** true, sobald der gespeicherte Zustand geladen ist. */
  hydrated: boolean;

  addGarment: (garment: Garment) => void;
  addGarments: (garments: Garment[]) => void;
  updateGarment: (id: string, patch: Partial<Garment>) => void;
  removeGarment: (id: string) => void;
  toggleFavorite: (id: string) => void;
  /** Aussortieren: Teil verschwindet aus Schrank, Vorschlägen und Studio, bleibt aber wiederherstellbar. */
  archiveGarment: (id: string) => void;
  restoreGarment: (id: string) => void;
  /** Saisonwechsel: Teile einlagern (`at` = Datum) oder mit `undefined` zurückholen. */
  setStored: (ids: string[], at: string | undefined) => void;
  /** „Behalten“: Ladenhüter-Erinnerung für dieses Teil eine Weile aussetzen. */
  keepGarment: (id: string) => void;
  /** Merkt, welche Teile heute vorgeschlagen wurden (für „lange nicht vorgeschlagen“). */
  markSuggested: (garmentIds: string[], day?: string) => void;

  /** Legt einen eigenen Anlass an oder aktualisiert ihn. */
  saveOccasion: (occasion: Omit<CustomOccasion, 'id' | 'createdAt'> & { id?: CustomOccasionId }) => CustomOccasion;
  removeOccasion: (id: CustomOccasionId) => void;

  /** Legt ein Outfit an (oder aktualisiert es, wenn die id existiert). */
  saveOutfit: (outfit: Omit<Outfit, 'id' | 'createdAt'> & { id?: string }) => Outfit;
  removeOutfit: (id: string) => void;

  /** „Heute tragen“: schreibt das Trage-Log und zählt die Teile hoch. */
  /** `temp`: gefühlte Temperatur; ohne Angabe für heute aus dem Wetter am Wohnort (für das Wetter-Lernen). */
  logWear: (entry: { garmentIds: string[]; outfitId?: string; occasion?: OccasionId; date?: string; temp?: number }) => void;
  removeWear: (id: string) => void;
  /** „Ist wieder sauber“: Teile kommen sofort wieder in Vorschläge. */
  markClean: (ids: readonly string[]) => void;
  /** „In die Wäsche“: Teile fehlen ab sofort ein paar Tage in Vorschlägen (`laundry.ts`). */
  markLaundry: (ids: readonly string[]) => void;

  /** Plant ein Outfit für einen Tag; ein vorhandener Plan für denselben Tag wird ersetzt. */
  planOutfit: (plan: { date: string; garmentIds: string[]; occasion?: OccasionId }) => PlannedOutfit;
  removePlan: (id: string) => void;

  /** Monatsrückblick gesehen (geöffnet oder Hinweis weggeklickt): Hinweis verschwindet. */
  markRecapSeen: (month: string) => void;

  /** Bewertung eines Vorschlags; passt das gelernte Stilprofil an. */
  recordFeedback: (feedback: Omit<OutfitFeedback, 'at'>) => void;
  /** „Weniger davon“ (Teil, Farbkombi, Stil). */
  lessOf: (target: Pick<LessTarget, 'kind' | 'key'>) => void;
  /** Stil-Quiz übernehmen (ersetzt die Startwerte eines früheren Quiz). */
  applyStyleQuiz: (answers: Omit<StyleQuizAnswers, 'at'>) => void;
  /** Stilprofil komplett zurücksetzen (Bewertungen und Quiz). */
  resetStyle: () => void;

  setProfile: (patch: Partial<Profile>) => void;
  removeDemoData: () => void;
  resetAll: () => void;
  /** Ganzen Schrank ersetzen (Wiederherstellen aus der Cloud-Sicherung). Bilddateien räumt der Aufrufer auf. */
  replaceAll: (data: WardrobeData) => void;
}

const EMPTY: WardrobeData = {
  garments: [],
  outfits: [],
  wearLog: [],
  feedback: [],
  prefs: EMPTY_PREFS,
  profile: {},
  customOccasions: [],
  lastSuggested: {},
  planned: [],
  recapSeen: undefined,
};

/** Alle Bilddateien eines Teils (ohne Duplikate). */
/** Ebene nach App-Update auf den aktuellen Dokumentenordner umbiegen. Der Schlüssel des Basisbilds
 * (Pfad des persönlichen Modells) wird mit umgebogen, sonst passt die Ebene nicht mehr. */
function rebaseLayer(l: FittedLayer | undefined): FittedLayer | undefined {
  if (!l) return l;
  return {
    ...l,
    base: rebaseImageUri(l.base) ?? l.base,
    uri: rebaseImageUri(l.uri) ?? l.uri,
    source: rebaseImageUri(l.source),
    matte: rebaseImageUri(l.matte),
    halo: l.halo && { ...l.halo, uri: rebaseImageUri(l.halo.uri) ?? l.halo.uri },
  };
}

function imageFiles(g: Garment): string[] {
  const layers = [g.fitted, g.fittedBack].flatMap((l) => (l ? [l.uri, l.source, l.matte, l.halo?.uri] : []));
  return [...new Set([g.imageUri, g.originalUri, g.cutout?.uri, g.studio?.uri, g.back?.uri, g.backOriginalUri, ...layers].filter((u): u is string => !!u))];
}

/** Gespeicherten Schrank älterer Stände auf den aktuellen bringen (auch für Sicherungen älterer App-Versionen). */
export function migrateWardrobe(persisted: unknown, version: number): unknown {
  const state = persisted as { garments?: Garment[] };
  // v2: Kleine Teile (Taschen, Accessoires, Schmuck) scheiterten beim Anpassen an einer zu
  // strengen Mindestgröße. Einmalig neu versuchen lassen.
  if (version < 2 && state?.garments) {
    state.garments = state.garments.map((g) =>
      g.fittedError && (g.category === 'accessories' || g.category === 'bags') && !g.fitted ? { ...g, fittedError: undefined } : g,
    );
  }
  // v3: Verbindungsfehler wurden dauerhaft am Teil vermerkt (Studio zeigte dann nur noch Einzelfotos bzw. „Keine
  // Verbindung zu Google“). Vermerke einmalig löschen; echte Fehler tauchen beim nächsten Gebrauch wieder auf.
  if (version < 3 && state?.garments) {
    state.garments = state.garments.map((g) =>
      g.fittedError || g.fittedBackError ? { ...g, fittedError: undefined, fittedBackError: undefined } : g,
    );
  }
  return persisted;
}

/** Der dauerhaft gespeicherte Teil des Zustands (auch Grundlage der Cloud-Sicherung). */
export function wardrobeData({ garments, outfits, wearLog, feedback, prefs, profile, customOccasions, lastSuggested, planned, recapSeen }: WardrobeData): WardrobeData {
  return { garments, outfits, wearLog, feedback, prefs, profile, customOccasions, lastSuggested, planned, recapSeen };
}

/** Geladenen Schrank aufbereiten: fehlende Felder, alte Kategorien, Pfade nach App-Update. */
function normalizeWardrobe(input: WardrobeData): WardrobeData {
  const state = { ...input };
  state.customOccasions ??= [];
  state.lastSuggested ??= {};
  state.planned ??= [];
  state.outfits ??= [];
  state.wearLog ??= [];
  state.feedback ??= [];
  state.prefs ??= EMPTY_PREFS;
  state.profile ??= {};
  state.garments = (state.garments ?? []).map((g) => ({
    ...g,
    // Taschen lagen früher bei den Accessoires.
    ...(g.category === 'accessories' && BAG_HINT.test(`${g.subcategory} ${g.name}`)
      ? { category: 'bags' as const, bagSize: g.bagSize ?? bagSizeOf(g) }
      : g.category === 'accessories' && JEWELRY_HINT.test(`${g.subcategory} ${g.name}`) && !/gürtel|schal|tuch/i.test(`${g.subcategory} ${g.name}`)
        ? { category: 'jewelry' as const }
        : null),
    // Pfade nach App-Update auf den aktuellen Dokumentenordner umbiegen.
    imageUri: rebaseImageUri(g.imageUri) ?? g.imageUri,
    originalUri: rebaseImageUri(g.originalUri),
    cutout: g.cutout && { ...g.cutout, uri: rebaseImageUri(g.cutout.uri) ?? g.cutout.uri },
    studio: g.studio && { ...g.studio, uri: rebaseImageUri(g.studio.uri) ?? g.studio.uri },
    back: g.back && { ...g.back, uri: rebaseImageUri(g.back.uri) ?? g.back.uri },
    backOriginalUri: rebaseImageUri(g.backOriginalUri),
    fitted: rebaseLayer(g.fitted),
    fittedBack: rebaseLayer(g.fittedBack),
  }));
  state.profile = {
    ...state.profile,
    mannequinUri: rebaseImageUri(state.profile.mannequinUri),
    avatarUri: rebaseImageUri(state.profile.avatarUri),
    avatarBackUri: rebaseImageUri(state.profile.avatarBackUri),
    avatarBackOf: rebaseImageUri(state.profile.avatarBackOf),
  };
  return state;
}

/** Alle Bilddateien des Schranks (z. B. um nach dem Wiederherstellen alte Dateien wegzuräumen). */
/** Gefühlte Temperatur am Wohnort für einen Tag, falls das Wetter geladen ist (nur heute und gestern sinnvoll). */
function homeTemp(day: string): number | undefined {
  if (day < addDays(isoDate(), -1)) return undefined;
  const w = selectDay(useWeather.getState(), day);
  return w ? feltTemperature(w) : undefined;
}

type LearnState = Pick<WardrobeData, 'feedback' | 'prefs' | 'garments' | 'customOccasions'>;

/** Bewertung merken und ins Stilprofil einrechnen. */
function learn(s: LearnState, input: Omit<OutfitFeedback, 'at'>): Pick<WardrobeData, 'feedback' | 'prefs'> {
  const feedback: OutfitFeedback = { ...input, at: Date.now() };
  return {
    feedback: [feedback, ...s.feedback].slice(0, 500),
    prefs: applyFeedback(s.prefs, feedback, s.garments, s.customOccasions),
  };
}

/** Bewertung zu einer gelöschten Quelle (Trage-Eintrag, Outfit) zurücknehmen. */
function unlearn(s: LearnState, ref: string): Partial<Pick<WardrobeData, 'feedback' | 'prefs'>> {
  const old = s.feedback.find((f) => f.ref === ref);
  if (!old) return {};
  return {
    feedback: s.feedback.filter((f) => f !== old),
    prefs: applyFeedback(s.prefs, old, s.garments, s.customOccasions, -1),
  };
}

export function wardrobeImageFiles(data: WardrobeData): string[] {
  const p = data.profile;
  return [...new Set([...data.garments.flatMap(imageFiles), p.mannequinUri, p.avatarUri, p.avatarBackUri].filter((u): u is string => !!u))];
}

export const useWardrobe = create<WardrobeState>()(
  persist(
    (set, get) => ({
      ...EMPTY,
      hydrated: false,

      addGarment: (garment) => {
        set((s) => ({ garments: [garment, ...s.garments] }));
        if (!garment.demo) track('garment_added');
      },
      addGarments: (garments) => {
        set((s) => ({ garments: [...garments, ...s.garments] }));
        for (const g of garments) if (!g.demo) track('garment_added', 'batch');
      },

      updateGarment: (id, patch) => {
        set((s) => ({ garments: s.garments.map((g) => (g.id === id ? { ...g, ...patch } : g)) }));
        if (patch.quantity != null) track('garment_count');
      },

      removeGarment: (id) => {
        const g = get().garments.find((x) => x.id === id);
        if (g) {
          for (const uri of imageFiles(g)) void deleteImage(uri);
          releaseGarmentSlot(g.id);
        }
        set((s) => ({
          garments: s.garments.filter((x) => x.id !== id),
          lastSuggested: Object.fromEntries(Object.entries(s.lastSuggested).filter(([k]) => k !== id)),
          outfits: s.outfits
            .map((o) => ({ ...o, garmentIds: o.garmentIds.filter((x) => x !== id) }))
            .filter((o) => o.garmentIds.length > 0),
          planned: dropGarmentsFromPlans(s.planned, new Set([id])),
        }));
        useTrips.getState().dropGarments(new Set([id]));
      },

      toggleFavorite: (id) =>
        set((s) => ({ garments: s.garments.map((g) => (g.id === id ? { ...g, favorite: !g.favorite } : g)) })),

      archiveGarment: (id) =>
        set((s) => ({ garments: s.garments.map((g) => (g.id === id ? { ...g, archivedAt: Date.now(), keepUntil: undefined } : g)) })),

      restoreGarment: (id) =>
        set((s) => ({
          garments: s.garments.map((g) =>
            // Frisch zurückgeholt: nicht sofort wieder als Ladenhüter melden.
            g.id === id ? { ...g, archivedAt: undefined, keepUntil: addDays(isoDate(), KEEP_DAYS) } : g,
          ),
        })),

      keepGarment: (id) =>
        set((s) => ({ garments: s.garments.map((g) => (g.id === id ? { ...g, keepUntil: addDays(isoDate(), KEEP_DAYS) } : g)) })),

      markSuggested: (garmentIds, day) => {
        const d = day ?? isoDate();
        const current = get().lastSuggested;
        if (garmentIds.every((id) => current[id] === d)) return;
        const next = { ...current };
        for (const id of garmentIds) next[id] = d;
        set({ lastSuggested: next });
      },

      saveOccasion: (input) => {
        const existing = input.id ? get().customOccasions.find((o) => o.id === input.id) : undefined;
        const occasion: CustomOccasion = existing
          ? { ...existing, ...input, id: existing.id, createdAt: existing.createdAt }
          : { ...input, id: `custom_${newId('')}`, createdAt: Date.now() };
        set((s) => ({
          customOccasions: existing ? s.customOccasions.map((o) => (o.id === occasion.id ? occasion : o)) : [...s.customOccasions, occasion],
        }));
        track('occasion_custom', existing ? 'edit' : 'new');
        return occasion;
      },

      removeOccasion: (id) =>
        set((s) => ({
          customOccasions: s.customOccasions.filter((o) => o.id !== id),
          // Tags an Teilen entfernen; Outfits und Tagebuch behalten die Kennung (wird leer angezeigt).
          garments: s.garments.map((g) => (g.occasions.includes(id) ? { ...g, occasions: g.occasions.filter((o) => o !== id) } : g)),
        })),

      saveOutfit: (input) => {
        const existing = input.id ? get().outfits.find((o) => o.id === input.id) : undefined;
        const outfit: Outfit = existing
          ? { ...existing, ...input, id: existing.id, createdAt: existing.createdAt }
          : { ...input, id: newId('o_'), createdAt: Date.now() };
        set((s) => ({
          outfits: existing ? s.outfits.map((o) => (o.id === outfit.id ? outfit : o)) : [outfit, ...s.outfits],
          // Ein neu gespeichertes Outfit ist ein „Gefällt mir“ für das Stilprofil.
          ...(existing ? {} : learn(s, { garmentIds: outfit.garmentIds, verdict: 'like', occasion: outfit.occasion, ref: outfit.id })),
        }));
        if (!existing) track('outfit_saved');
        return outfit;
      },

      removeOutfit: (id) => set((s) => ({ outfits: s.outfits.filter((o) => o.id !== id), ...unlearn(s, id) })),

      logWear: ({ garmentIds, outfitId, occasion, date, temp }) => {
        const day = date ?? isoDate();
        temp ??= homeTemp(day);
        const entry: WearEntry = { id: newId('w_'), date: day, garmentIds, outfitId, occasion };
        set((s) => ({
          // Jeder Trage-Weg (Heute, Tagebuch, Studio, Abstimmung) lernt mit; Löschen nimmt es zurück.
          ...learn(s, { garmentIds, verdict: 'worn', occasion, ref: entry.id, temp }),
          wearLog: [entry, ...s.wearLog],
          garments: s.garments.map((g) =>
            garmentIds.includes(g.id)
              ? {
                  ...g,
                  wearCount: g.wearCount + 1,
                  lastWornAt: !g.lastWornAt || g.lastWornAt < day ? day : g.lastWornAt,
                  // Heute sauber gemeldet und danach getragen: Dieses Tragen zählt wieder für die Wäsche.
                  cleanAt: g.cleanAt === day ? addDays(day, -1) : g.cleanAt,
                }
              : g,
          ),
        }));
        track('wear_logged', date && date !== isoDate() ? 'past' : 'today');
      },

      markClean: (ids) => {
        set((s) => ({ garments: s.garments.map((g) => (ids.includes(g.id) ? { ...g, cleanAt: isoDate(), laundryAt: undefined } : g)) }));
        track('laundry', 'clean');
      },

      markLaundry: (ids) => {
        set((s) => ({ garments: s.garments.map((g) => (ids.includes(g.id) ? { ...g, laundryAt: isoDate() } : g)) }));
        track('laundry', 'in');
      },

      removeWear: (id) => {
        const entry = get().wearLog.find((w) => w.id === id);
        if (!entry) return;
        set((s) => {
          const wearLog = s.wearLog.filter((w) => w.id !== id);
          return {
            ...unlearn(s, id),
            wearLog,
            garments: s.garments.map((g) => {
              if (!entry.garmentIds.includes(g.id)) return g;
              const last = wearLog
                .filter((w) => w.garmentIds.includes(g.id))
                .reduce<string | undefined>((m, w) => (!m || w.date > m ? w.date : m), undefined);
              return { ...g, wearCount: Math.max(0, g.wearCount - 1), lastWornAt: last };
            }),
          };
        });
      },

      planOutfit: ({ date, garmentIds, occasion }) => {
        const plan: PlannedOutfit = { id: newId('p_'), date, garmentIds, occasion, createdAt: Date.now() };
        set((s) => ({ planned: upsertPlan(s.planned, plan, isoDate()) }));
        track('plan_outfit');
        return plan;
      },

      removePlan: (id) => set((s) => ({ planned: s.planned.filter((p) => p.id !== id) })),

      recordFeedback: (input) => set((s) => learn(s, input)),

      lessOf: (target) => set((s) => ({ prefs: lessOf(s.prefs, target, Date.now()) })),

      applyStyleQuiz: (input) =>
        set((s) => {
          const answers: StyleQuizAnswers = { ...input, at: Date.now() };
          return {
            prefs: seedFromQuiz(s.prefs, answers, s.profile.styleQuiz),
            profile: { ...s.profile, styleQuiz: answers },
          };
        }),

      resetStyle: () =>
        set((s) => {
          const { styleQuiz: _quiz, ...profile } = s.profile;
          return { prefs: EMPTY_PREFS, feedback: [], profile };
        }),

      setProfile: (patch) => set((s) => ({ profile: { ...s.profile, ...patch } })),

      removeDemoData: () => {
        const demo = get().garments.filter((g) => g.demo);
        const demoIds = new Set(demo.map((g) => g.id));
        for (const g of demo) for (const uri of imageFiles(g)) void deleteImage(uri);
        set((s) => ({
          garments: s.garments.filter((g) => !g.demo),
          outfits: s.outfits
            .map((o) => ({ ...o, garmentIds: o.garmentIds.filter((id) => !demoIds.has(id)) }))
            .filter((o) => o.garmentIds.length > 0),
          wearLog: s.wearLog
            .map((w) => ({ ...w, garmentIds: w.garmentIds.filter((id) => !demoIds.has(id)) }))
            .filter((w) => w.garmentIds.length > 0),
          planned: dropGarmentsFromPlans(s.planned, demoIds),
        }));
        useTrips.getState().dropGarments(demoIds);
      },

      setStored: (ids, at) => {
        const set_ = new Set(ids);
        set((s) => ({ garments: s.garments.map((g) => (set_.has(g.id) ? { ...g, storedAt: at } : g)) }));
      },

      markRecapSeen: (month) => {
        const seen = get().recapSeen;
        if (!seen || seen < month) set({ recapSeen: month });
      },

      resetAll: () => {
        for (const g of get().garments) for (const uri of imageFiles(g)) void deleteImage(uri);
        void deleteImage(get().profile.mannequinUri);
        void deleteImage(get().profile.avatarUri);
        void deleteImage(get().profile.avatarBackUri);
        set({ ...EMPTY });
        useTrips.getState().reset();
      },

      replaceAll: (data) => set({ ...EMPTY, ...normalizeWardrobe(data) }),
    }),
    {
      name: 'wardrobe-v1',
      version: 3,
      migrate: (persisted, version) => migrateWardrobe(persisted, version) as never,
      storage: createJSONStorage(() => kvStorage),
      partialize: (s) => wardrobeData(s),
      onRehydrateStorage: () => (state) => {
        if (state) Object.assign(state, normalizeWardrobe(state));
        useWardrobe.setState({ hydrated: true });
      },
    },
  ),
);

/** Bequemer Zugriff außerhalb von React (Services, Tests). */
export const wardrobe = () => useWardrobe.getState();

/** Teile im Schrank, ohne Aussortiertes – Grundlage für Schrank, Vorschläge und Studio. */
export function useActiveGarments(): Garment[] {
  const garments = useWardrobe((s) => s.garments);
  return activeGarments(garments);
}

/** Alle wählbaren Anlässe (eigene zuerst) als einheitliche Regeln. */
export function useOccasions(): OccasionRule[] {
  return allOccasions(useCurrentCustoms());
}

/** Eigene Anlässe zur Auswahl (ohne erledigte einmalige). Zum Auflösen gespeicherter Kennungen `customOccasions` nehmen. */
export function useCurrentCustoms(): CustomOccasion[] {
  const customs = useWardrobe((s) => s.customOccasions);
  const wearLog = useWardrobe((s) => s.wearLog);
  const planned = useWardrobe((s) => s.planned);
  return currentOccasions(customs, wearLog, planned);
}

export function useGarment(id: string | undefined): Garment | undefined {
  return useWardrobe((s) => (id ? s.garments.find((g) => g.id === id) : undefined));
}
