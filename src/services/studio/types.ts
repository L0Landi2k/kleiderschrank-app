import type { Category, WardrobeType } from '@/domain/types';
import { t } from '@/i18n';

import type { ModelQuality } from './models';
import type { StudioFacts } from './prompt';

/**
 * Austauschbarer Baustein für Shop-Fotos. Heute Google Gemini; später z. B.
 * ein anderer Dienst oder ein eigenes Modell auf eigenem Server – die App
 * kennt nur diese Schnittstelle.
 */
export interface StudioProvider {
  id: string;
  label: string;
  isConfigured: () => boolean;
  /** Liefert das Katalogbild als Data-URI (heller, einfarbiger Grund). */
  generate: (input: StudioInput) => Promise<{ dataUri: string; model: string }>;
  /** Virtuelle Anprobe: Ganzkörperbild der Person (oder eines Modells) im Outfit. */
  tryOn: (input: TryOnInput) => Promise<{ dataUri: string; model: string }>;
  /** Prüft den Taillen-Ausschnitt einer Anprobe: true = Hosenbund sichtbar, null = nicht zu beurteilen. */
  waistVisible: (crop: { base64: string; mime: string }) => Promise<boolean | null>;
  /** Korrigiert nur den Saum im fertigen Foto (Oberteil über den Bund); geht nicht vom Kontingent ab, der Server begrenzt die Zahl. */
  fixHem: (photo: { base64: string; mime: string }, quality: ModelQuality) => Promise<{ dataUri: string; model: string }>;
  /** Persönliches Modell aus einem eigenen Foto (gleiche Person, neutrale Pose). */
  avatar: (photo: { base64: string; mime: string }) => Promise<{ dataUri: string; model: string }>;
  /**
   * Rückansicht des persönlichen Modells (gleiche Person, gleiche Bildaufteilung, von hinten).
   * `backPhoto`: echtes Foto der Person von hinten (genauer); ohne erschließt die KI die Rückseite.
   */
  avatarBack: (
    avatar: { base64: string; mime: string },
    aspect: number,
    backPhoto?: { base64: string; mime: string },
  ) => Promise<{ dataUri: string; model: string }>;
  /** Studio-Modell mit genau diesem einen Teil angezogen, sonst unverändert (gleiche Bildaufteilung). */
  fit: (input: FitInput) => Promise<{ dataUri: string; model: string }>;
  /** Maskenbild zu einem angezogenen Bild: alles außer dem Teil reines Grün. */
  matte: (input: MatteInput) => Promise<{ dataUri: string; model: string }>;
  /** Ein Teil aus dem Ausschnitt eines Gruppenfotos lösen (nur dieses Teil auf hellgrauem Grund). */
  extract: (input: ExtractInput) => Promise<{ dataUri: string; model: string }>;
}

export interface ExtractInput {
  /** Ausschnitt um das Teil (JPEG). */
  crop: { base64: string; mime: string };
  /** Seitenverhältnis des Ausschnitts (Breite/Höhe). */
  aspect: number;
  category: Category;
  /** Name laut Gruppenfoto-Erkennung, z. B. „Schwarzer Blazer“. */
  label: string;
  /** ID des künftigen Teils (Kontingent, Kosten-Protokoll). */
  ref: string;
}

export interface MatteInput {
  /** Ergebnis von `fit` (Studio-Modell mit dem Teil). */
  dressed: { base64: string; mime: string };
  aspect: number;
  category: Category;
  label: string;
  /** Art und Name (deutsch), steuert z. B. wie eine Tasche getragen wird. */
  hint?: string;
  /** Rückansicht des Modells. */
  view?: 'front' | 'back';
  ref: string;
}

export interface FitInput {
  /** Basisbild: Studio-Modell in Basiskleidung. */
  base: { base64: string; mime: string };
  /** Bild des Teils (Shop-Foto oder Freisteller). */
  item: { base64: string; mime: string };
  /** Seitenverhältnis des Basisbilds (Breite/Höhe). */
  aspect: number;
  category: Category;
  /** Kurze englische Beschreibung, z. B. „white t-shirt“. */
  label: string;
  /** Art und Name (deutsch), steuert z. B. wie eine Tasche getragen wird. */
  hint?: string;
  /** Rückansicht des Modells. */
  view?: 'front' | 'back';
  /** Das Teilbild zeigt die Rückseite (eigenes Foto). */
  itemBack?: boolean;
  /** Korrektur aus der Prüfung eines früheren Versuchs (`fitCorrection`). */
  correction?: string;
  /** ID des Teils (Kontingent, Kosten-Protokoll). */
  ref: string;
}

export interface TryOnInput {
  /** Foto der Person (Ganzkörper). Fehlt es, erzeugt die KI ein neutrales Modell. */
  person?: { base64: string; mime: string };
  /** Einzelteile mit kurzer englischer Beschreibung für den Prompt. */
  items: { base64: string; mime: string; label: string; category?: Category }[];
  wardrobeType?: WardrobeType;
  quality: ModelQuality;
  /** Zusätzliche Anweisung (z. B. Shop-Anprobe: Passform laut Shop, Model im Screenshot ignorieren). */
  notes?: string;
  /** Bezug für das Kosten-Protokoll (z. B. ID der Shop-Anprobe). */
  ref?: string;
}

export interface StudioInput {
  base64: string;
  mime: 'image/jpeg' | 'image/png';
  category: Category;
  subcategory: string;
  /** Qualitätsstufe des Bildmodells: „fast“ (Standard) oder „best“ (Pro). */
  quality: ModelQuality;
  /** Bekannte Eigenschaften (Farben, Muster, Material) für mehr Detailtreue. */
  facts?: StudioFacts;
  /** ID des Teils, nur für das Kosten-Protokoll. */
  ref?: string;
}

export class StudioError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    /** Verbindung abgebrochen oder Zeit abgelaufen: liegt nicht am Teil, später geht es meist. */
    readonly connection?: 'lost' | 'timeout',
    /** Das Modell hat ohne Grund kein Bild geliefert (kein Inhaltsfilter): Ein zweiter Versuch klappt fast immer. */
    readonly noImage = false,
  ) {
    super(message);
    this.name = 'StudioError';
  }
}

/** Vorübergehender Fehler (Netz, Bilddienst gestört): kein Mangel am Teil, also nie am Teil vermerken. */
export function isTemporary(e: unknown): boolean {
  return e instanceof StudioError && (!!e.connection || (e.status ?? 0) >= 500);
}

/** Aufruf bei kurzem Verbindungsabbruch oder gestörtem Dienst bis zu zweimal wiederholen (nicht nach Zeitablauf). */
export async function withRetry<T>(call: () => Promise<T>, waits: readonly number[] = [1500, 5000]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await call();
    } catch (e) {
      const again = isTemporary(e) && (e as StudioError).connection !== 'timeout';
      if (!again || attempt >= waits.length) throw e;
      await new Promise((resolve) => setTimeout(resolve, waits[attempt]));
    }
  }
}

/** Leere Antwort des Bildmodells einmal sofort wiederholen (der Server gibt die Anprobe ohne Bild zurück). */
export async function retryNoImage<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (e) {
    if (e instanceof StudioError && e.noImage) return call();
    throw e;
  }
}

export function describeStudioError(e: unknown): string {
  return e instanceof Error ? e.message : t('Unbekannter Fehler beim Erzeugen des Shop-Fotos.');
}
