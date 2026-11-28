import type { Category } from '@/domain/types';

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
}

export interface StudioInput {
  base64: string;
  mime: 'image/jpeg' | 'image/png';
  category: Category;
  subcategory: string;
  /** Qualitätsstufe des Bildmodells: „fast“ (Standard) oder „best“ (Pro). */
  quality: 'fast' | 'best';
  /** Bekannte Eigenschaften (Farben, Muster, Material) für mehr Detailtreue. */
  facts?: StudioFacts;
}

export class StudioError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'StudioError';
  }
}

export function describeStudioError(e: unknown): string {
  return e instanceof Error ? e.message : 'Unbekannter Fehler beim Erzeugen des Shop-Fotos.';
}
