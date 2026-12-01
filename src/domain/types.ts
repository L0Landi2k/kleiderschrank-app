/**
 * Zentrales Datenmodell der App. Alle Schichten (Store, KI, Outfit-Engine, UI)
 * arbeiten ausschließlich mit diesen Typen.
 */

export const CATEGORIES = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes', 'accessories'] as const;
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
  /** Maskenbild der KI (alles außer dem Teil grün) zu `source`. */
  matte?: string;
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
  category: Category;
  /** Feinere Art, frei: „Blazer“, „Chino“, „Sneaker“ … */
  subcategory: string;
  /** Anzeigename, z. B. „Beige Chinohose“. */
  name: string;
  brand?: string;
  colors: GarmentColor[];
  pattern: Pattern;
  fit: Fit;
  /** Damen-, Herrenteil oder Unisex. Fehlt bei älteren Teilen, dann greift `garmentGender`. */
  gender?: GarmentGender;
  material?: string;
  seasons: Season[];
  occasions: Occasion[];
  /** 1 = sehr lässig … 5 = sehr formell. */
  formality: number;
  /** Freie Stil-Tags, klein geschrieben: „minimalistisch“, „sportlich“ … */
  styleTags: string[];
  /** Kaufpreis in Euro (optional). */
  price?: number;
  purchaseDate?: string;
  notes?: string;
  favorite: boolean;
  wearCount: number;
  /** ISO-Datum (YYYY-MM-DD) des letzten Tragens. */
  lastWornAt?: string;
  /** true, wenn das Teil aus dem Demo-Kleiderschrank stammt. */
  demo?: boolean;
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
  occasion?: Occasion;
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
  occasion?: Occasion;
}

export type FeedbackVerdict = 'like' | 'dislike' | 'worn';
export type DislikeReason = 'colors' | 'style' | 'occasion' | 'other';

export interface OutfitFeedback {
  at: number;
  garmentIds: string[];
  verdict: FeedbackVerdict;
  reason?: DislikeReason;
  occasion?: Occasion;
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
  formalityBias: Partial<Record<Occasion, number>>;
  feedbackCount: number;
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
  anchors?: BodyAnchors;
}

/** Ergebnis eines Outfit-Vorschlags der Engine. */
export interface OutfitSuggestion {
  /** Stabiler Schlüssel: sortierte Garment-IDs mit „+“ verbunden. */
  key: string;
  garmentIds: string[];
  occasion: Occasion;
  /** 0..100 */
  score: number;
  /** Kurze deutsche Begründungen, z. B. „Navy und Beige: klassische Kombination“. */
  reasons: string[];
  /** Überschrift, z. B. „Ton in Ton“ oder „Klassisch mit Akzent“. */
  title: string;
}
