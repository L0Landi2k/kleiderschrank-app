/**
 * Rechtliches und Einwilligungen (reine Logik, ohne React/Expo).
 *
 * Die Texte selbst liegen auf tuckly.de (Landingpage). Ändert sich etwas, das eine neue
 * Einwilligung braucht (z. B. ein neuer KI-Dienst), CONSENT_VERSION erhöhen: Dann fragt die App
 * beim nächsten Start erneut. Reine Textkorrekturen brauchen keinen Sprung.
 */

export const LEGAL_URLS = {
  privacy: 'https://tuckly.de/datenschutz',
  terms: 'https://tuckly.de/nutzungsbedingungen',
  imprint: 'https://tuckly.de/impressum',
  deleteAccount: 'https://tuckly.de/konto-loeschen',
} as const;

/** Kontakt für Fragen, Datenschutz und Meldungen (DSA-Kontaktstelle). */
export const SUPPORT_EMAIL = 'support@tuckly.de';

export type AiImageKind = 'try-on' | 'shop-photo' | 'model';

/** Mail-Link zum Melden eines KI-Bildes (Play-Richtlinie für generative KI). Ohne Bild: das hängt die Nutzerin selbst an, wenn sie mag. */
export function aiReportMailto(kind: AiImageKind, subject: string, body: string): string {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`${subject} (${kind})`)}&body=${encodeURIComponent(body)}`;
}

export type LegalPage = keyof typeof LEGAL_URLS;

/** Stand der Einwilligung beim ersten Start (KI-Weitergabe, Mindestalter, Texte). */
export const CONSENT_VERSION = 1;

/** Mindestalter für die Nutzung (DSGVO Art. 8 in Deutschland: 16). */
export const MIN_AGE = 16;

/** KI-Dienste, an die Fotos gehen (für den Dialog; Namen nicht übersetzen). */
export const AI_PROCESSORS = ['Anthropic (Claude)', 'Google (Gemini)'] as const;

export interface ConsentRecord {
  /** Version, der zugestimmt wurde; 0 = noch nie. */
  version: number;
  /** Zeitpunkt der Zustimmung (ms), als Nachweis. */
  acceptedAt: number | null;
  /** Eigenes Körperfoto fürs persönliche Studio-Modell (eigene Einwilligung, erst beim Hochladen). */
  bodyPhotoAt: number | null;
  /** Absturzberichte senden (berechtigtes Interesse, abschaltbar; Standard an). */
  crashReports: boolean;
  /** Nutzung anonym auswerten (eigener Server, keine Werbe-Tracker; berechtigtes Interesse, abschaltbar; Standard an). Fehlt bei älteren Einträgen = an. */
  usageStats?: boolean;
}

export const EMPTY_CONSENT: ConsentRecord = { version: 0, acceptedAt: null, bodyPhotoAt: null, crashReports: true, usageStats: true };

/** Muss der Einwilligungsdialog (wieder) erscheinen? */
export function needsConsent(record: ConsentRecord, current: number = CONSENT_VERSION): boolean {
  return !record.acceptedAt || record.version < current;
}

/** Zustimmung zum Dialog: Version und Zeitpunkt festhalten, Körperfoto bleibt wie es ist. */
export function acceptConsent(record: ConsentRecord, crashReports: boolean, now: number = Date.now(), version: number = CONSENT_VERSION, usageStats: boolean = record.usageStats !== false): ConsentRecord {
  return { ...record, version, acceptedAt: now, crashReports, usageStats };
}

/** Widerruf der KI-Einwilligung: Dialog erscheint wieder; das Körperfoto hängt daran und fällt mit weg. */
export function withdrawConsent(record: ConsentRecord): ConsentRecord {
  return { ...record, version: 0, acceptedAt: null, bodyPhotoAt: null };
}
