import type { TasterLog } from './tasters';

/**
 * Zentrales Datenmodell der App. Alle Schichten (Store, KI, Outfit-Engine, UI)
 * arbeiten ausschließlich mit diesen Typen.
 */

import type { NewPriceCheck } from './newPrice';
import type { ExtraGroup, TripKind, TripLuggage } from './packing';
import type { SceneChoice } from './studioScene';
import type { DayWeather, WeatherCity } from './weather';

export const CATEGORIES = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'bags', 'jewelry', 'accessories'] as const;
export type Category = (typeof CATEGORIES)[number];

export const COLOR_NAMES = [
  'black',
  'white',
  'cream',
  'beige',
  'camel',
  'brown',
  'grey',
  'navy',
  'blue',
  'lightblue',
  'denim',
  'green',
  'olive',
  'khaki',
  'red',
  'burgundy',
  'pink',
  'rose',
  'purple',
  'yellow',
  'mustard',
  'orange',
  'teal',
  'gold',
  'silver',
] as const;
export type ColorName = (typeof COLOR_NAMES)[number];

export const PATTERNS = ['solid', 'striped', 'checked', 'floral', 'dotted', 'print', 'other'] as const;
export type Pattern = (typeof PATTERNS)[number];

export const FITS = ['slim', 'regular', 'loose', 'oversized'] as const;
export type Fit = (typeof FITS)[number];

/** Oberteile: für Reinstecken gemacht (in), zum Drüber-Tragen (out), beides (either); na = trifft nicht zu. */
export const TUCK_STYLES = ['in', 'out', 'either', 'na'] as const;
export type TuckStyle = (typeof TUCK_STYLES)[number];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export const OCCASIONS = [
  'business',
  'business_casual',
  'casual',
  'evening',
  'date',
  'festive',
  'sporty',
  'lounge',
] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** Kennung eines selbst angelegten Anlasses. */
export type CustomOccasionId = `custom_${string}`;
/** Eingebauter oder eigener Anlass. Überall, wo ein Anlass gespeichert wird, steht diese Kennung. */
export type OccasionId = Occasion | CustomOccasionId;

/** Zustand eines Teils für die Wertschätzung (von der KI aus dem Foto geschätzt, nie abgefragt). */
export const CONDITIONS = ['like_new', 'very_good', 'good', 'worn'] as const;
export type Condition = (typeof CONDITIONS)[number];

/** Preisklasse der Marke – bestimmt, wie viel ein Teil gebraucht noch wert ist. */
export const BRAND_TIERS = ['luxury', 'premium', 'mid', 'fast_fashion', 'unknown'] as const;
export type BrandTier = (typeof BRAND_TIERS)[number];

/** Taschengrößen, von der Clutch bis zum Shopper. */
export const BAG_SIZES = ['mini', 'small', 'medium', 'large'] as const;
export type BagSize = (typeof BAG_SIZES)[number];

/**
 * Selbst angelegter Anlass („Brunch mit der Familie“, „Sport“). Trägt dieselben Angaben wie die
 * eingebauten Anlässe (siehe `OccasionRule` in `occasions.ts`) und läuft durch dieselbe Engine.
 */
export interface CustomOccasion {
  id: CustomOccasionId;
  createdAt: number;
  label: string;
  /** Kurzbeschreibung unter der Auswahl. */
  hint?: string;
  /** Ionicons-Name. */
  icon: string;
  /** Erwünschter Formalitätsbereich (1–5). */
  formality: [number, number];
  /** Strenge Farbregeln wie bei Business und Festlich. */
  formal?: boolean;
  /** Eingebaute Anlässe, deren Teile automatisch auch hier passen. */
  includes: Occasion[];
  /** Ausschlüsse: Begriffe, die in Art, Name, Kategorie oder Stil-Tags nicht vorkommen dürfen. */
  excludeTerms: string[];
  /** Wünsche: Teile mit diesen Begriffen werden bevorzugt. */
  preferTerms: string[];
  /** Passende Taschengrößen; leer = egal. */
  bagSizes?: BagSize[];
  /** Nur gedeckte Farben (Schwarz, Grau, Navy, Weiß), z. B. für eine Beerdigung. */
  muted?: boolean;
  /** Nur für dieses Mal: verschwindet nach dem Tragen aus der Auswahl (siehe `currentOccasions`). */
  once?: boolean;
}

/** Für wen der Schrank gedacht ist; steuert Vorschläge, Reiter und Demo-Daten. */
export const WARDROBE_TYPES = ['women', 'men', 'individual'] as const;
export type WardrobeType = (typeof WARDROBE_TYPES)[number];

/** Zuordnung eines Teils: Damen-, Herrenteil oder für alle. */
export const GARMENT_GENDERS = ['women', 'men', 'unisex'] as const;
export type GarmentGender = (typeof GARMENT_GENDERS)[number];

export interface GarmentColor {
  /** Farbfamilie – Grundlage der Kombinationsregeln. */
  name: ColorName;
  /** Tatsächlicher Farbton für Swatches. */
  hex: string;
  /** Anteil am Kleidungsstück, 0..1. Der erste Eintrag ist die Hauptfarbe. */
  share: number;
}

export interface ImageVariant {
  uri: string;
  aspect: number;
  /** Erzeugendes Bildmodell (nur Shop-Fotos). */
  model?: string;
  /** Note der KI-Qualitätsprüfung 1–10 (nur Shop-Fotos, falls geprüft). */
  score?: number;
  /** Version des Verfahrens (Prompt/Prüfung), mit der das Shop-Foto entstand. */
  version?: number;
}

/**
 * Teil, wie es am Studio-Modell sitzt: einmal per KI angezogen und freigestellt.
 * Liegt deckungsgleich auf dem Basisbild, daher lassen sich Ebenen pixelgenau kombinieren.
 */
export interface FittedLayer {
  /** Schlüssel des Basisbilds (eingebautes Modell oder persönliches Modell). */
  base: string;
  /** Transparentes PNG, eng beschnitten auf `box`. */
  uri: string;
  /** Lage im Basisbild, normiert [x0, y0, x1, y1]. */
  box: [number, number, number, number];
  version: number;
  /** Ergebnis der Bild-KI (ganzes Bild): erlaubt neues Freistellen ohne erneuten KI-Aufruf. */
  source?: string;
  /** Abdeckungen sind in der Ebene markiert (`COVER_ALPHA`) und fallen vor einer Kulisse weg. Fehlt bei älteren Ebenen. */
  marked?: boolean;
  /** Maskenbild der KI (alles außer dem Teil grün) zu `source`. */
  matte?: string;
  /** Hosen/Röcke: Oberkante des Bunds, normiert (y im Basisbild). Dort endet ein reingestecktes Oberteil. */
  waist?: number;
  /** Hosen/Röcke: Breite des Bunds, normiert [x0, x1]. Nur dort endet ein reingestecktes Oberteil (Ärmel bleiben). */
  waistSpan?: [number, number];
  /** Jacken/Sakkos: Saum aus dem KI-Bild neben dem Umriss, liegt unter der Jacke über dem Oberteil. */
  halo?: { uri: string; box: [number, number, number, number] };
}

export interface Garment {
  id: string;
  createdAt: number;
  /** Freigestelltes, eng beschnittenes PNG mit transparentem Hintergrund. */
  imageUri: string;
  /** Originalfoto (optional, für spätere Neuverarbeitung). */
  originalUri?: string;
  /** Seitenverhältnis Breite/Höhe des freigestellten Bildes. */
  aspect: number;
  /**
   * Bildvarianten. `imageUri`/`aspect` zeigen immer die gewählte Variante;
   * hier liegen beide, damit die Nutzerin zurückwechseln kann.
   */
  cutout?: ImageVariant;
  /** KI-erzeugtes Shop-Foto (gebügelt, „unsichtbare Puppe“), ebenfalls freigestellt. */
  studio?: ImageVariant;
  /** Angezeigte Variante; fehlt = Freisteller. */
  imageVariant?: 'cutout' | 'studio';
  /** Shop-Foto ist beauftragt, aber noch nicht fertig (übersteht App-Neustarts). */
  studioPending?: boolean;
  /** Letzter Fehler beim Erzeugen des Shop-Fotos. */
  studioError?: string;
  /** Auf das Studio-Modell angepasste Ebene (frontal, körpergerecht), siehe `FittedLayer`. */
  fitted?: FittedLayer;
  /** Anpassung ist beauftragt, aber noch nicht fertig (übersteht App-Neustarts). */
  fittedPending?: boolean;
  /** Letzter Fehler beim Anpassen. */
  fittedError?: string;
  /**
   * Rückseite, falls eigens fotografiert (z. B. Backprint): freigestelltes PNG.
   * Ohne eigenes Foto zeigt die Rückansicht im Studio eine von der KI erschlossene Rückseite.
   */
  back?: ImageVariant;
  /** Originalfoto der Rückseite. */
  backOriginalUri?: string;
  /** Angepasste Ebene für die Rückansicht des Studio-Modells. */
  fittedBack?: FittedLayer;
  fittedBackPending?: boolean;
  fittedBackError?: string;
  category: Category;
  /** Feinere Art, frei: „Blazer“, „Chino“, „Sneaker“ … */
  subcategory: string;
  /** Anzeigename, z. B. „Beige Chinohose“. */
  name: string;
  brand?: string;
  /** Vermutete Marke, wenn die KI unsicher war (Vorschlag zum Übernehmen, zählt nicht als Marke). */
  brandGuess?: string;
  colors: GarmentColor[];
  pattern: Pattern;
  fit: Fit;
  /** Nur Oberteile: Saum fürs Reinstecken oder Drüber-Tragen gemacht (KI); fehlt = nach Art geschätzt. */
  tuck?: Exclude<TuckStyle, 'na'>;
  /** Damen-, Herrenteil oder Unisex. Fehlt bei älteren Teilen, dann greift `garmentGender`. */
  gender?: GarmentGender;
  material?: string;
  seasons: Season[];
  /** Eingebaute und eigene Anlässe, zu denen das Teil passt. */
  occasions: OccasionId[];
  /** 1 = sehr lässig … 5 = sehr formell. */
  formality: number;
  /** Freie Stil-Tags, klein geschrieben: „minimalistisch“, „sportlich“ … */
  styleTags: string[];
  /** Nur Taschen: Größe, steuert die Auswahl je Anlass. */
  bagSize?: BagSize;
  /** Konfektions- oder Schuhgröße, frei: „M“, „38“, „W32/L32“. */
  size?: string;
  /** Zustand laut KI-Analyse des Fotos oder Korrektur der Nutzerin; fehlt bei älteren Teilen. */
  condition?: Condition;
  /** Sichtbare Mängel laut KI („leichtes Pilling“). */
  conditionNotes?: string;
  /** Preisklasse der Marke laut KI. */
  brandTier?: BrandTier;
  /** Von der KI geschätzter Neupreis in Euro (nur bei sicher erkannter Marke). */
  estNewPrice?: number;
  /** Ergebnis der Neupreis-Suche im Netz (einmal je Marke + Art, siehe `newPrice.ts`). */
  newPriceCheck?: NewPriceCheck;
  /** Erzielter Verkaufspreis in Euro, wenn das aussortierte Teil verkauft wurde. */
  soldPrice?: number;
  /** Kaufpreis in Euro (optional). */
  price?: number;
  purchaseDate?: string;
  notes?: string;
  /** Produktseite im Shop (aus Bestellmail oder geteiltem Link), angezeigt als „Im Shop ansehen“. Nur http(s). */
  sourceUrl?: string;
  favorite: boolean;
  wearCount: number;
  /** ISO-Datum (YYYY-MM-DD) des letzten Tragens. */
  lastWornAt?: string;
  /** So viele gleiche Exemplare liegen im Schrank („3 weiße Hemden“); fehlt = eins. Lesen über `quantityOf`. */
  quantity?: number;
  /** „Ist wieder sauber“ (YYYY-MM-DD): Alles, was bis zu diesem Tag getragen wurde, zählt nicht mehr für die Wäsche. */
  cleanAt?: string;
  /** „In die Wäsche“ selbst gemeldet (YYYY-MM-DD). Siehe `laundry.ts`. */
  laundryAt?: string;
  /** true, wenn das Teil aus dem Demo-Kleiderschrank stammt. */
  demo?: boolean;
  /**
   * Aussortiert (Zeitstempel): bleibt gespeichert und wiederherstellbar, taucht aber weder im
   * Schrank noch in Vorschlägen oder im Studio auf.
   */
  archivedAt?: number;
  /**
   * Eingelagert (YYYY-MM-DD) beim Saisonwechsel: bleibt im Schrank (per Schalter sichtbar), fehlt aber in
   * Heute, Woche und Studio. Koffer packen sieht es weiter. Siehe `seasonSwap.ts`.
   */
  storedAt?: string;
  /** „Behalten“ in der Ladenhüter-Liste: bis zu diesem Tag (YYYY-MM-DD) nicht erneut erinnern. */
  keepUntil?: string;
  /** true, wenn das Teil per Schnell-Import ungeprüft angelegt wurde (Angaben stammen allein von der KI). */
  needsReview?: boolean;
}

/** Position eines Teils auf dem Mannequin, normiert auf die Canvas (0..1). */
export interface Placement {
  /** Mittelpunkt. */
  x: number;
  y: number;
  /** Breite relativ zur Canvas-Breite. */
  width: number;
}

export interface Outfit {
  id: string;
  createdAt: number;
  name?: string;
  /** Höchstens ein Teil je Kategorie, Accessoires dürfen mehrere sein. */
  garmentIds: string[];
  occasion?: OccasionId;
  source: 'manual' | 'suggestion';
  /** Individuelle Platzierungen aus dem Outfit-Studio. */
  placements?: Record<string, Placement>;
  favorite?: boolean;
}

export interface WearEntry {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  garmentIds: string[];
  outfitId?: string;
  occasion?: OccasionId;
}

/** Vorausgeplantes Outfit für einen Tag (höchstens eines je Tag). */
export interface PlannedOutfit {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  garmentIds: string[];
  occasion?: OccasionId;
  createdAt: number;
}

export type FeedbackVerdict = 'like' | 'dislike' | 'worn';
export type DislikeReason = 'colors' | 'style' | 'occasion' | 'other';

export interface OutfitFeedback {
  at: number;
  garmentIds: string[];
  verdict: FeedbackVerdict;
  reason?: DislikeReason;
  occasion?: OccasionId;
  /** Herkunft (Trage-Eintrag oder gespeichertes Outfit): Wird sie gelöscht, wird das Gelernte zurückgenommen. */
  ref?: string;
  /** Gefühlte Temperatur des Tages in °C (nur „getragen“, nur wenn das Wetter bekannt war). */
  temp?: number;
}

/** Laufender Mittelwert der Temperaturen, bei denen ein Teil getragen wurde (n höchstens `TEMP_MEMORY`). */
export interface TempStat {
  n: number;
  mean: number;
}

/** Antworten des Stil-Quiz: Stil-Wörter (IDs aus `styleWords.ts`), Farben, Alltag lässig/schick. */
export interface StyleQuizAnswers {
  at: number;
  likes: string[];
  dislikes: string[];
  colors: ColorName[];
  avoidColors: ColorName[];
  everyday?: 'casual' | 'mixed' | 'smart';
}

/** Stand des Stilprofils zu einem Zeitpunkt, für „Was sich verändert hat“. */
export interface StyleSnapshot {
  at: number;
  styleTag: Record<string, number>;
  color: Record<string, number>;
}

/**
 * Gelerntes Stilprofil. Werte sind additive Gewichte (positiv = mag sie,
 * negativ = mag sie nicht), die die Outfit-Engine in die Bewertung einrechnet.
 */
export interface StylePrefs {
  garment: Record<string, number>;
  /** Schlüssel: zwei ColorNames alphabetisch sortiert, mit „|“ verbunden. */
  colorPair: Record<string, number>;
  styleTag: Record<string, number>;
  /** Je Anlass: Verschiebung der gewünschten Formalität (−1 lässiger … +1 schicker). */
  formalityBias: Partial<Record<OccasionId, number>>;
  feedbackCount: number;
  /** Einzelne Hauptfarben (ColorName → Gewicht), u. a. aus dem Stil-Quiz. */
  color?: Record<string, number>;
  /** Je Anlass: Gewicht je Teil („trägt sie gern ins Büro“). */
  occasionGarment?: Partial<Record<OccasionId, Record<string, number>>>;
  /** Je Teil: bei welcher Temperatur es getragen wird. */
  tempWorn?: Record<string, TempStat>;
  /** Zeitpunkt der letzten Änderung (Grundlage für das langsame Vergessen). */
  updatedAt?: number;
  /** Frühere Stände (höchstens drei, etwa monatlich). */
  history?: StyleSnapshot[];
}

export const EMPTY_PREFS: StylePrefs = {
  garment: {},
  colorPair: {},
  styleTag: {},
  formalityBias: {},
  feedbackCount: 0,
};

/** Körper-Ankerpunkte im Mannequin-Foto, normiert 0..1 (y nach unten). */
export interface BodyAnchors {
  shoulderY: number;
  waistY: number;
  hipY: number;
  kneeY: number;
  ankleY: number;
  /** Horizontale Körpermitte. */
  centerX: number;
  /** Schulterbreite relativ zur Bildbreite. */
  shoulderWidth: number;
}

export interface Profile {
  /** Gewählter Schranktyp. Fehlt, solange noch nicht gewählt wurde. */
  wardrobeType?: WardrobeType;
  /** Eigenes Ganzkörperfoto als Mannequin (optional). */
  mannequinUri?: string;
  mannequinAspect?: number;
  /**
   * Persönliches Modell (KI aus dem eigenen Foto: gleiche Person, neutrale
   * Pose, Basiskleidung, hellgrauer Grund). Grundlage der Anprobe; freigestellt
   * steht es zusätzlich als `mannequinUri` im Studio.
   */
  avatarUri?: string;
  /** Rückansicht des persönlichen Modells (einmal per KI aus `avatarUri`, für Backprints im Studio). */
  avatarBackUri?: string;
  /** `avatarUri`, aus dem `avatarBackUri` entstand (wechselt das Modell, wird neu erzeugt). */
  avatarBackOf?: string;
  anchors?: BodyAnchors;
  /** Körpergröße in cm (für Größenhinweise bei der Shop-Anprobe). */
  heightCm?: number;
  /** Übliche Konfektionsgröße, z. B. „M“ oder „38“. */
  usualSize?: string;
  /** Kurze Tour durch die Reiter gesehen oder übersprungen (kommt dann nie mehr von selbst). */
  tourSeen?: boolean;
  /** Hinweis „Tagebuch liegt jetzt im Planer“ bestätigt. */
  navHintSeen?: boolean;
  /** Kulisse im Studio (fehlt = Start-Kulisse, siehe `studioScene.ts`). */
  studioScene?: SceneChoice;
  /** Wisch-Hinweis im Studio gesehen. */
  studioHintSeen?: boolean;
  /** Antworten des Stil-Quiz (beim Wiederholen werden die alten Startwerte ersetzt). */
  styleQuiz?: StyleQuizAnswers;
  /** Waschrhythmus in Tagen: so lange pausiert Getragenes in Vorschlägen (Standard `LAUNDRY_DAYS`). */
  laundryDays?: number;
  /** Hinweis auf das Stil-Quiz unter „Heute“ weggeklickt. */
  styleQuizDismissed?: boolean;
  /** Zuletzt beantwortete Saisonwechsel-Nachfrage (Kennung wie „2026-winter“). */
  seasonPromptDone?: string;
  /** Genutzte Kostproben von Abo-Funktionen (kostenlose Stufe, je einmal), siehe `tasters.ts`. */
  tasters?: TasterLog;
  /** Jahresabo-Angebote (Stufe 1 bzw. 3), die schon gezeigt und weggeklickt wurden. */
  yearlyOfferSeen?: number[];
  /** „Was dir fehlt“: ausgeblendete Basics („Habe ich schon“, „Kein Interesse“), siehe `wardrobeGaps.ts`. */
  gapsHidden?: Record<string, 'owned' | 'no'>;
  /** „Was dir fehlt“: gemerkte Basics, stehen in der Übersicht vorn. */
  gapsSaved?: string[];
}

/** Ergebnis eines Outfit-Vorschlags der Engine. */
export interface OutfitSuggestion {
  /** Stabiler Schlüssel: sortierte Garment-IDs mit „+“ verbunden. */
  key: string;
  garmentIds: string[];
  occasion: OccasionId;
  /** 0..100 */
  score: number;
  /** Kurze deutsche Begründungen, z. B. „Navy und Beige: klassische Kombination“. */
  reasons: string[];
  /** Überschrift, z. B. „Ton in Ton“ oder „Klassisch mit Akzent“. */
  title: string;
  /** Alle Begründungen für „Warum dieser Vorschlag?“ (wichtigste zuerst). */
  why?: string[];
  /** Was die App dafür von der Nutzerin gelernt hat. */
  learned?: string[];
}

/**
 * Woher das Wetter eines Reisetags stammt: echte Vorhersage (bis 16 Tage im Voraus) oder,
 * weiter weg bzw. offline, nur die Jahreszeit am Ziel.
 */
export type TripWeatherSource = 'forecast' | 'season';

/** Ein Tag einer Reise mit seinem Outfit. */
export interface TripDay {
  /** YYYY-MM-DD */
  date: string;
  occasion: OccasionId;
  /** Leer = für diesen Tag fand sich nichts Passendes (Lücke). */
  garmentIds: string[];
  /** Vorhersage, falls vorhanden (nur bei `source: 'forecast'`). */
  weather?: DayWeather;
  source: TripWeatherSource;
  /** Von Hand gewählt („Anderes Outfit“, anderer Anlass): Neu mischen und Anpassen lassen den Tag stehen. */
  locked?: boolean;
  /** Teile, die die Nutzerin für diesen Tag selbst gewählt hat: bleiben bei jeder Neuberechnung im Outfit. */
  pins?: string[];
  /**
   * Ortswechsel an diesem Tag (z. B. München → Salzburg): Wetter je Ort für die Anzeige. `weather`
   * ist dann die vorsichtige Mischung aus beiden (kühlere Temperatur, Regen, wenn es irgendwo regnet).
   */
  legs?: TripLeg[];
}

/** Wetter an einem Ort eines Reisetags (nur an Tagen mit Ortswechsel gespeichert). */
export interface TripLeg {
  name: string;
  weather: DayWeather;
}

/** Weiterer Ort einer Reise mit mehreren Stationen: ab `from` (YYYY-MM-DD) ist man dort. */
export interface TripStop {
  city: WeatherCity;
  from: string;
}

/** Zusätzliche Dinge auf der Packliste (Unterwäsche, Kulturbeutel, Eigenes). */
export interface TripExtra {
  id: string;
  label: string;
  packed: boolean;
  /** Abschnitt der Checkliste (fehlt = eigener Eintrag). */
  group?: ExtraGroup;
  /** Geschätzter Platz im Gepäck (Liter); fehlt bei eigenen Einträgen. */
  liters?: number;
}

/** Eine geplante Reise: Ziel, Zeitraum, Outfits je Tag und Packliste. */
export interface Trip {
  id: string;
  createdAt: number;
  city: WeatherCity;
  /** Erster und letzter Reisetag (YYYY-MM-DD, eingeschlossen). */
  start: string;
  end: string;
  occasions: OccasionId[];
  /** Geplante Tage (höchstens `TRIP_MAX_DAYS`). */
  days: TripDay[];
  /** Abgehakte Teile (Garment-IDs). */
  packed: string[];
  extras: TripExtra[];
  /** Gepäck und Platz für Kosmetik & Co.; fehlt bei älteren Reisen (dann ohne Packmaß). */
  luggage?: TripLuggage;
  /** Reiseart (Strand, Wellness, Berge …): steuert Anlässe und Checkliste. */
  kinds?: TripKind[];
  /** Extra-Schicht zum Drüberziehen (Strick), ohne festen Tag – gehört zum Koffer. */
  layerIds?: string[];
  /** Letzter erfolgreicher Wetterabruf (ms). */
  weatherAt?: number;
  /** Startwert der Zusammenstellung („Neu mischen“ zählt hoch). */
  seed: number;
  /** Outfits wurden in den Kalender übernommen (ms): spätere Änderungen ziehen die Pläne nach. */
  adoptedAt?: number;
  /** Tag (YYYY-MM-DD), an dem zuletzt „Koffer anpassen?“ gefragt wurde – höchstens einmal täglich. */
  askedOn?: string;
  /** Weitere Stationen nach `city` (aufsteigend nach `from`); fehlt = nur ein Ort. */
  stops?: TripStop[];
  /** „Für alle Fälle“ eingepackte Teile (Regenjacke, feste Schuhe, Strick) ohne festen Tag. */
  reserveIds?: string[];
  /** Abgelehnte „Für alle Fälle“-Vorschläge (Art, z. B. `rain`), damit sie nicht wiederkommen. */
  reserveSkipped?: string[];
  /** Mütze, Schal, Sonnenbrille …: vom Wetter nahegelegt, farblich zu den Outfits gewählt (ohne festen Tag). */
  accessoryIds?: string[];
  /** Von der Nutzerin zusätzlich eingepackte Teile: bleiben immer im Koffer. */
  extraIds?: string[];
  /** Für diese Reise ausgetauschte oder herausgenommene Teile (Wäsche, verliehen): werden nicht mehr vorgeschlagen. */
  excludedIds?: string[];
  /** Abgelehnte Automatik ohne festen Tag: `layer` (Extra-Schicht) oder eine Accessoire-Art (`scarf` …). */
  slotsSkipped?: string[];
}
