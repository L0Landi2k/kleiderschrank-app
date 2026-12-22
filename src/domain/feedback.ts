/**
 * Fehlermeldungen und Ideen aus der App (App **und** Server): Arten, Grenzen und die technischen Angaben, die
 * mitgeschickt werden. Alles, was nicht in `FeedbackContext` steht, wird vom Server verworfen.
 */

export const FEEDBACK_KINDS = ['bug', 'idea', 'praise'] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const FEEDBACK_MAX_TEXT = 4000;
export const FEEDBACK_MIN_TEXT = 3;
export const FEEDBACK_MAX_IMAGES = 3;
/** Höchstgröße je Bild (Bytes, nach dem Verkleinern in der App). */
export const FEEDBACK_MAX_IMAGE_BYTES = 1_500_000;
export const FEEDBACK_PER_DAY = 40;
/** So lange bleiben Meldungen gespeichert. */
export const FEEDBACK_KEEP_DAYS = 180;

/** Technische Angaben zur Meldung. Keine Namen, keine Inhalte aus dem Schrank. */
export interface FeedbackContext {
  /** App-Version, z. B. 0.3.0. */
  app?: string;
  /** Stand des geladenen Updates (ISO-Zeit) bzw. „eingebaut“. */
  update?: string;
  platform?: string;
  os?: string;
  device?: string;
  language?: string;
  /** Bereich, in dem die Meldung entstand, und die Bereiche davor (neueste zuerst). */
  screen?: string;
  trail?: string;
  garments?: string;
}

const CONTEXT_KEYS = ['app', 'update', 'platform', 'os', 'device', 'language', 'screen', 'trail', 'garments'] as const satisfies readonly (keyof FeedbackContext)[];

/** Nur bekannte Felder, kurze einzeilige Texte. */
export function sanitizeFeedbackContext(raw: unknown): FeedbackContext {
  const out: FeedbackContext = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const key of CONTEXT_KEYS) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    const clean = String(v).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (clean) out[key] = clean;
  }
  return out;
}

export function isFeedbackKind(v: unknown): v is FeedbackKind {
  return FEEDBACK_KINDS.includes(v as FeedbackKind);
}

/** Bereich ohne Kennungen: „/garment/g_12ab“ → „/garment/…“. */
export function screenName(path: string): string {
  return (
    path
      .replace(/[?#].*$/, '')
      .split('/')
      .map((part) => (/^[a-z]+(-[a-z]+)*$/.test(part) || /^\d{4}-\d{2}$/.test(part) || part === '' ? part : '…'))
      .join('/') || '/'
  );
}

/** Verlauf der Bereiche fortschreiben (neueste zuerst, ohne direkte Wiederholung). */
export function pushTrail(trail: readonly string[], path: string, max = 8): string[] {
  const name = screenName(path);
  return trail[0] === name ? [...trail] : [name, ...trail].slice(0, max);
}
