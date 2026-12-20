import { isoDate } from '@/domain/catalog';
import {
  draftUseful,
  looksLikeTrip,
  sanitizeTripDraft,
  travelSource,
  tripFromPage,
  tripFromShareText,
  type PrefillCity,
  type TripDraft,
  type TripPlaceDraft,
  type TripPrefill,
} from '@/domain/tripShare';
import { extractUrl } from '@/domain/sharedLink';
import { t } from '@/i18n';
import { searchCity } from '@/services/weather';

/**
 * Reise teilen → Koffer packen (App-Seite): Buchungslink auf dem Gerät laden (kein Server, wie bei
 * Produktlinks), Ort und Daten lesen, Orte für das Wetter in Koordinaten übersetzen (Open-Meteo-Ortssuche).
 * Das Ergebnis ist nur eine Vorbelegung: Die Nutzerin prüft alles im Reise-Formular.
 */

const TIMEOUT_MS = 8000;
const MAX_BYTES = 3 * 1024 * 1024;

/** Ist ein geteilter Link bzw. Text eine Reise? (Dann zeigt die Teilen-Ansicht „Koffer packen“.) */
export function isTripShare(url: string | undefined, text: string | undefined): boolean {
  if (travelSource(url)) return true;
  return !!text && looksLikeTrip(text, isoDate());
}

async function loadPage(url: string): Promise<{ html: string; finalUrl: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.5' },
    });
    const finalUrl = res.url || url;
    const type = res.headers.get('content-type') ?? '';
    // Auch ohne lesbare Seite zählt die Zieladresse (Kurzlink → Adresse mit checkin/checkout).
    if (!res.ok || (type && !/html|xml/i.test(type))) return { html: '', finalUrl };
    return { html: (await res.text()).slice(0, MAX_BYTES), finalUrl };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Liest eine geteilte Reise (Link und/oder Text). Liefert null, wenn weder Ort noch Datum erkennbar sind. */
export async function readSharedTrip(input: { url?: string; text?: string }): Promise<TripDraft | null> {
  const today = isoDate();
  const url = input.url ?? extractUrl(input.text);
  const fromText = tripFromShareText(input.text ?? '', url, today);
  let draft: TripDraft = fromText;
  if (url) {
    const page = await loadPage(url);
    if (page) {
      const fromPage = tripFromPage(page.html, page.finalUrl, url);
      draft = {
        places: fromPage.places.length ? fromPage.places : fromText.places,
        start: fromPage.start ?? fromText.start,
        end: fromPage.end ?? fromText.end,
        source: fromPage.source ?? fromText.source,
      };
    }
  }
  const clean = sanitizeTripDraft(draft, today);
  return draftUseful(clean) ? clean : null;
}

async function geocode(place: TripPlaceDraft): Promise<PrefillCity | undefined> {
  if (place.lat != null && place.lon != null) {
    return { name: place.name || t('Reiseziel'), lat: place.lat, lon: place.lon, ...(place.country ? { country: place.country } : {}) };
  }
  if (!place.name) return undefined;
  try {
    const hits = await searchCity(place.name);
    // Land aus der Buchung bevorzugen (Valencia in Spanien, nicht in Venezuela).
    const country = place.country?.toLowerCase();
    const best = (country && hits.find((h) => h.country?.toLowerCase() === country)) || hits[0];
    return best
      ? {
          name: best.name,
          lat: best.lat,
          lon: best.lon,
          ...(best.admin ? { admin: best.admin } : {}),
          ...(best.country ? { country: best.country } : {}),
        }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Entwurf → Vorbelegung des Formulars: Orte nachschlagen (Koordinaten fürs Wetter). */
export async function prefillFromDraft(draft: TripDraft): Promise<TripPrefill> {
  const [first, ...rest] = draft.places;
  const city = first ? await geocode(first) : undefined;
  const end = draft.start ? draft.end : undefined;
  const stops: { city: PrefillCity; from: string }[] = [];
  if (city && draft.start && end) {
    for (const p of rest) {
      if (!p.from || p.from > end) continue;
      const c = await geocode(p);
      if (c) stops.push({ city: c, from: p.from });
    }
  }
  return {
    ...(city ? { city } : first?.name ? { placeHint: first.name } : {}),
    ...(stops.length ? { stops } : {}),
    ...(draft.start ? { start: draft.start } : {}),
    ...(end ? { end } : {}),
    ...(draft.source ? { source: draft.source } : {}),
  };
}

/** Adresse des Reise-Formulars mit Vorbelegung. */
export function tripFormHref(prefill: TripPrefill): { pathname: '/trip/new'; params: { prefill: string } } {
  return { pathname: '/trip/new', params: { prefill: JSON.stringify(prefill) } };
}
