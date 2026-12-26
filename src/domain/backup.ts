import type {
  CustomOccasion,
  FittedLayer,
  Garment,
  Outfit,
  OutfitFeedback,
  PlannedOutfit,
  Profile,
  StylePrefs,
  Trip,
  WearEntry,
} from './types';
import type { WeatherCity } from './weather';
import { t, tp } from '../i18n';

/**
 * Cloud-Sicherung und Handywechsel – reine Logik (App und Server).
 *
 * Gesichert wird ein kleiner JSON-Stand (`BackupSnapshot`) plus die Bilder als einzelne Dateien.
 * Im Stand stehen statt Bild-URIs Verweise `ks-file:<name>`; beim Wiederherstellen werden sie auf
 * die neuen lokalen Dateien umgebogen. Der Dateiname enthält die Bytegröße (bzw. im Web einen Hash),
 * damit eine neu geschriebene Datei mit gleichem Namen (`<id>.png`) neu hochgeladen wird.
 */

export const BACKUP_VERSION = 1;
/** Stand des Schrank-Speichers (`wardrobe-v1`), mit dem diese App-Version arbeitet. */
export const APP_WARDROBE_VERSION = 3;
export const FILE_REF = 'ks-file:';
/** Erlaubte Dateinamen (gleiche Regel wie auf dem Server). */
export const BACKUP_FILE_NAME = /^[\w.-]{1,128}$/;

/** Alles, was der Schrank-Speicher dauerhaft ablegt (entspricht `partialize` in `src/store/wardrobe.ts`). */
export interface WardrobeData {
  garments: Garment[];
  outfits: Outfit[];
  wearLog: WearEntry[];
  feedback: OutfitFeedback[];
  prefs: StylePrefs;
  profile: Profile;
  /** Selbst angelegte Anlässe. */
  customOccasions: CustomOccasion[];
  /** Letzter Tag (YYYY-MM-DD), an dem ein Teil in einem Vorschlag vorkam. */
  lastSuggested: Record<string, string>;
  /** Vorausgeplante Outfits (höchstens eines je Tag). */
  planned: PlannedOutfit[];
  /** Zuletzt geöffneter oder weggeklickter Monatsrückblick ('YYYY-MM'). */
  recapSeen?: string;
}

/** Einstellungen der Erinnerungen, die mit umziehen (ohne Geräte-Zustand wie geplante Meldungen). */
export interface BackupReminders {
  staleDays: number;
  staleNotify: boolean;
  dailyNotify: boolean;
  dailyHour: number;
}

/** Kurzinfo, die der Server neben dem Stand ablegt (ohne den Stand zu laden). */
export interface BackupMeta {
  v: number;
  savedAt: number;
  installId: string;
  /** Alle Teile (auch Aussortiertes und Demo). */
  garments: number;
  /** Eigene Teile (ohne Demo) – Grundlage der Schutzregeln. */
  own: number;
  outfits: number;
  files: number;
}

/** Vorschau einer Sicherung (Code-Vorschau liefert nur das; `garments` = eigene Teile, wenn `own` fehlt). */
export type BackupPreview = Pick<BackupMeta, 'garments' | 'outfits' | 'savedAt'> & { own?: number };

export interface BackupSnapshot {
  v: 1;
  savedAt: number;
  installId: string;
  appWardrobeVersion: number;
  counts: { garments: number; own: number; outfits: number; files: number };
  wardrobe: WardrobeData;
  trips: Trip[];
  weather?: { city?: WeatherCity };
  reminders?: BackupReminders;
}

export interface SnapshotInput {
  wardrobe: WardrobeData;
  trips: Trip[];
  weatherCity?: WeatherCity;
  reminders?: BackupReminders;
  installId: string;
  savedAt: number;
}

/** Wird diese URI als Datei gesichert? Nur eigene Bilddateien und Data-URIs (Web), keine eingebauten Bilder. */
export function isUploadable(uri: string | undefined): uri is string {
  if (!uri) return false;
  if (uri.startsWith('data:')) return true;
  return uri.startsWith('file:') && uri.includes('/wardrobe/');
}

const EXT_BY_MIME: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };

/**
 * Name der Datei in der Sicherung.
 * - Gerät: `<dateiname>-<bytes>.<endung>` (Name + Größe = Inhalt)
 * - Web (Data-URI): `d<länge>-<hash>.<endung>`
 */
export function remoteName(uri: string, size: number, hash?: string): string {
  if (uri.startsWith('data:')) {
    const mime = uri.slice(5, uri.indexOf(';') > 0 ? uri.indexOf(';') : undefined).toLowerCase();
    const ext = EXT_BY_MIME[mime] ?? 'bin';
    return `d${size}-${(hash ?? '').replace(/[^a-f0-9]/gi, '').slice(0, 24).toLowerCase()}.${ext}`;
  }
  const base = decodeURIComponent(uri.split(/[?#]/)[0].split('/').pop() ?? 'bild');
  const dot = base.lastIndexOf('.');
  const stem = (dot > 0 ? base.slice(0, dot) : base).replace(/[^\w.-]/g, '_').slice(0, 80) || 'bild';
  const ext = (dot > 0 ? base.slice(dot + 1) : 'bin').replace(/[^\w]/g, '').slice(0, 8).toLowerCase() || 'bin';
  // Schon wiederhergestellte Dateien heißen bereits „<name>-<bytes>.<endung>“: nicht noch einmal anhängen.
  return stem.endsWith(`-${size}`) ? `${stem}.${ext}` : `${stem}-${size}.${ext}`;
}

type UriFn = (uri: string) => string | undefined;

/** Wendet `fn` auf jede Bild-URI eines Teils an (inkl. Basisbild-Schlüssel der Ebenen). */
function mapLayer(l: FittedLayer | undefined, fn: UriFn, skip: boolean): FittedLayer | undefined {
  if (!l) return l;
  return {
    ...l,
    base: fn(l.base) ?? l.base,
    uri: fn(l.uri) ?? l.uri,
    halo: l.halo && { ...l.halo, uri: fn(l.halo.uri) ?? l.halo.uri },
    // Große, neu berechenbare Zwischenstände der Bild-KI werden nicht gesichert.
    source: skip ? undefined : l.source && (fn(l.source) ?? l.source),
    matte: skip ? undefined : l.matte && (fn(l.matte) ?? l.matte),
  };
}

function mapGarment(g: Garment, fn: UriFn, forBackup: boolean): Garment {
  return {
    ...g,
    imageUri: fn(g.imageUri) ?? g.imageUri,
    originalUri: forBackup ? undefined : g.originalUri && (fn(g.originalUri) ?? g.originalUri),
    backOriginalUri: forBackup ? undefined : g.backOriginalUri && (fn(g.backOriginalUri) ?? g.backOriginalUri),
    cutout: g.cutout && { ...g.cutout, uri: fn(g.cutout.uri) ?? g.cutout.uri },
    studio: g.studio && { ...g.studio, uri: fn(g.studio.uri) ?? g.studio.uri },
    back: g.back && { ...g.back, uri: fn(g.back.uri) ?? g.back.uri },
    fitted: mapLayer(g.fitted, fn, forBackup),
    fittedBack: mapLayer(g.fittedBack, fn, forBackup),
    // Laufende Aufträge gehören zum Gerät: auf dem neuen Handy neu anstoßen statt ewig „läuft“.
    ...(forBackup ? { studioPending: undefined, fittedPending: undefined, fittedBackPending: undefined } : null),
  };
}

function mapProfile(p: Profile, fn: UriFn): Profile {
  const opt = (u: string | undefined) => u && (fn(u) ?? u);
  return { ...p, mannequinUri: opt(p.mannequinUri), avatarUri: opt(p.avatarUri), avatarBackUri: opt(p.avatarBackUri), avatarBackOf: opt(p.avatarBackOf) };
}

/** Alle Bild-URIs, die als Datei in die Sicherung gehören (ohne Duplikate, ohne Übersprungenes). */
export function collectUris(w: WardrobeData): string[] {
  const out = new Set<string>();
  const add = (u: string | undefined) => {
    if (isUploadable(u)) out.add(u);
  };
  for (const g of w.garments) {
    add(g.imageUri);
    add(g.cutout?.uri);
    add(g.studio?.uri);
    add(g.back?.uri);
    add(g.fitted?.uri);
    add(g.fittedBack?.uri);
    add(g.fitted?.halo?.uri);
    add(g.fittedBack?.halo?.uri);
  }
  add(w.profile.mannequinUri);
  add(w.profile.avatarUri);
  add(w.profile.avatarBackUri);
  return [...out];
}

export function countsOf(w: WardrobeData, files: number): BackupSnapshot['counts'] {
  return { garments: w.garments.length, own: w.garments.filter((g) => !g.demo).length, outfits: w.outfits.length, files };
}

/**
 * Stand für die Sicherung. `nameOf` liefert den Dateinamen einer hochzuladenden URI (oder null,
 * wenn sie nicht gesichert wird – dann bleibt sie unverändert stehen, z. B. eingebaute Bilder).
 */
export function buildSnapshot(input: SnapshotInput, nameOf: (uri: string) => string | null): { snapshot: BackupSnapshot; files: { uri: string; name: string }[] } {
  const files = new Map<string, string>();
  for (const uri of collectUris(input.wardrobe)) {
    const name = nameOf(uri);
    if (name) files.set(uri, name);
  }
  // Nur URIs mit hochgeladener Datei werden zu Verweisen (auch Basisbild-Schlüssel und `avatarBackOf`).
  const ref: UriFn = (uri) => {
    const name = files.get(uri);
    return name ? FILE_REF + name : undefined;
  };
  const w = input.wardrobe;
  const wardrobe: WardrobeData = {
    garments: w.garments.map((g) => mapGarment(g, ref, true)),
    outfits: w.outfits,
    wearLog: w.wearLog,
    feedback: w.feedback,
    prefs: w.prefs,
    profile: mapProfile(w.profile, ref),
    customOccasions: w.customOccasions,
    lastSuggested: w.lastSuggested,
    planned: w.planned,
    recapSeen: w.recapSeen,
  };
  const unique = [...new Set(files.values())];
  return {
    snapshot: {
      v: BACKUP_VERSION,
      savedAt: input.savedAt,
      installId: input.installId,
      appWardrobeVersion: APP_WARDROBE_VERSION,
      counts: countsOf(w, unique.length),
      wardrobe,
      trips: input.trips,
      weather: input.weatherCity ? { city: input.weatherCity } : undefined,
      reminders: input.reminders,
    },
    files: [...files].map(([uri, name]) => ({ uri, name })),
  };
}

/** Meta-Angaben zum Stand (gehen als Header mit, damit der Server sie ohne den Stand kennt). */
export function metaOf(s: BackupSnapshot): BackupMeta {
  return { v: s.v, savedAt: s.savedAt, installId: s.installId, ...s.counts };
}

/** Alle Dateien, auf die ein Stand verweist. */
export function referencedFiles(s: BackupSnapshot): string[] {
  const out = new Set<string>();
  const visit = (value: unknown) => {
    if (typeof value === 'string') {
      if (value.startsWith(FILE_REF)) out.add(value.slice(FILE_REF.length));
    } else if (Array.isArray(value)) value.forEach(visit);
    else if (value && typeof value === 'object') Object.values(value).forEach(visit);
  };
  visit(s.wardrobe.garments);
  visit(s.wardrobe.profile);
  return [...out].filter((n) => BACKUP_FILE_NAME.test(n));
}

/** Leerer Wert = Datei fehlte beim Wiederherstellen (z. B. war sie zu groß für die Sicherung). */
const MISSING = '';

/**
 * Felder mit fehlender Datei weglassen statt toter Verweise: Varianten und Ebenen fallen weg
 * (Ebenen werden neu angepasst), das Hauptbild weicht auf eine vorhandene Variante aus.
 */
export function dropMissing(g: Garment): Garment {
  const variant = <T extends { uri: string }>(v: T | undefined) => (v && v.uri !== MISSING ? v : undefined);
  // Fehlender Jacken-Saum: Ebene bleibt, nur ohne Saum.
  const layer = (l: FittedLayer | undefined) => {
    const v = variant(l);
    return v?.halo && v.halo.uri === MISSING ? { ...v, halo: undefined } : v;
  };
  const out: Garment = {
    ...g,
    cutout: variant(g.cutout),
    studio: variant(g.studio),
    back: variant(g.back),
    fitted: layer(g.fitted),
    fittedBack: layer(g.fittedBack),
  };
  if (out.imageUri === MISSING) {
    const fallback = out.imageVariant === 'studio' ? (out.studio ?? out.cutout) : (out.cutout ?? out.studio);
    out.imageUri = fallback?.uri ?? MISSING;
    if (fallback) out.imageVariant = fallback === out.studio ? 'studio' : 'cutout';
  }
  // Ohne die Variante, auf die `imageVariant` zeigt, gilt die andere.
  if (out.imageVariant === 'studio' && !out.studio) out.imageVariant = out.cutout ? 'cutout' : undefined;
  return out;
}

function dropMissingProfile(p: Profile): Profile {
  const keep = (u: string | undefined) => (u === MISSING ? undefined : u);
  return { ...p, mannequinUri: keep(p.mannequinUri), avatarUri: keep(p.avatarUri), avatarBackUri: keep(p.avatarBackUri), avatarBackOf: keep(p.avatarBackOf) };
}

/**
 * Gesicherten Stand auf dieses Gerät übertragen: Verweise werden zu lokalen Dateien.
 * `localUriOf` liefert undefined für Dateien, die nicht geladen werden konnten – solche Felder fallen weg.
 */
export function applySnapshot(
  s: BackupSnapshot,
  localUriOf: (name: string) => string | undefined,
): { wardrobe: WardrobeData; trips: Trip[]; weatherCity?: WeatherCity; reminders?: BackupReminders } {
  const local: UriFn = (uri) => (uri.startsWith(FILE_REF) ? (localUriOf(uri.slice(FILE_REF.length)) ?? MISSING) : undefined);
  const w = s.wardrobe;
  return {
    wardrobe: {
      ...w,
      garments: w.garments.map((g) => dropMissing(mapGarment(g, local, false))),
      profile: dropMissingProfile(mapProfile(w.profile, local)),
    },
    trips: s.trips ?? [],
    weatherCity: s.weather?.city,
    reminders: s.reminders,
  };
}

/** Prüft einen geladenen Stand, bevor er angewendet wird. */
export function checkSnapshot(value: unknown): { ok: true; snapshot: BackupSnapshot } | { ok: false; reason: 'invalid' | 'newer-app' } {
  const s = value as Partial<BackupSnapshot> | null;
  if (!s || typeof s !== 'object' || !s.wardrobe || !Array.isArray(s.wardrobe.garments)) return { ok: false, reason: 'invalid' };
  if ((s.v ?? 0) > BACKUP_VERSION || (s.appWardrobeVersion ?? 0) > APP_WARDROBE_VERSION) return { ok: false, reason: 'newer-app' };
  return { ok: true, snapshot: s as BackupSnapshot };
}

/**
 * Was hochgeladen werden muss und was in der Cloud übrig ist.
 * `keep`: Dateien des Stands, der gerade ersetzt wird – er bleibt als `state.prev.json` eine Generation
 * liegen, also bleiben auch seine Bilder (sonst wäre der vorige Stand wertlos). Sie fallen beim nächsten Lauf weg.
 */
export function uploadPlan(needed: string[], remote: string[], keep: readonly string[] = []): { upload: string[]; orphans: string[] } {
  const have = new Set(remote);
  const want = new Set(needed);
  const held = new Set(keep);
  return { upload: [...want].filter((n) => !have.has(n)), orphans: [...have].filter((n) => !want.has(n) && !held.has(n)) };
}

export type GuardResult = 'ok' | 'restore-pending' | 'shrink' | 'foreign';

/** Ab dieser Größe der Sicherung fragt die App nach, bevor ein deutlich kleinerer Schrank sie überschreibt. */
export const SHRINK_MIN_CLOUD = 10;

/**
 * Darf die App den Stand in der Cloud jetzt überschreiben?
 * - restore-pending: Hier liegt (noch) nichts Eigenes, in der Cloud schon – oder das Konto wurde
 *   seit der letzten Sicherung gewechselt. Nie automatisch hochladen, Wiederherstellen anbieten.
 * - foreign: Ein anderes Gerät hat seit unserer letzten Sicherung geschrieben.
 * - shrink: Der Schrank ist auf weniger als die Hälfte geschrumpft (z. B. „Alles löschen“).
 */
export function uploadGuard(
  local: Pick<BackupMeta, 'garments' | 'own'>,
  cloud: Pick<BackupMeta, 'garments' | 'own' | 'installId'> | null,
  ctx: { installId: string; lastEtag?: string; cloudEtag?: string; accountChanged?: boolean },
): GuardResult {
  if (!cloud || cloud.garments === 0) return 'ok';
  if (local.own === 0 && (cloud.own ?? cloud.garments) > 0) return 'restore-pending';
  if (ctx.accountChanged) return 'restore-pending';
  if (ctx.cloudEtag !== ctx.lastEtag && cloud.installId !== ctx.installId) return 'foreign';
  if (cloud.garments >= SHRINK_MIN_CLOUD && local.garments < cloud.garments / 2) return 'shrink';
  return 'ok';
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const MONTHS = [t('Januar'), t('Februar'), t('März'), t('April'), t('Mai'), t('Juni'), t('Juli'), t('August'), t('September'), t('Oktober'), t('November'), t('Dezember')];

/** „3. Dezember“ (mit Jahr, wenn nicht das aktuelle). */
export function backupDateLabel(at: number, now: number): string {
  const d = new Date(at);
  const year = d.getFullYear() !== new Date(now).getFullYear() ? ` ${d.getFullYear()}` : '';
  // Geschütztes Leerzeichen: „9. Dezember“ bricht nicht nach dem Tag um.
  return `${d.getDate()}.\u00a0${MONTHS[d.getMonth()]}${year}`;
}

/** „Gesichert gerade eben / vor 5 Min / vor 3 Std / gestern / am 3. Dezember“. */
export function backupAgeLabel(at: number | null, now: number): string {
  if (!at) return t('Noch nicht gesichert');
  const diff = Math.max(0, now - at);
  if (diff < MINUTE) return t('Gesichert gerade eben');
  if (diff < HOUR) return t('Gesichert vor {minutes} Min', { minutes: Math.floor(diff / MINUTE) });
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.round((day(now) - day(at)) / (24 * HOUR));
  if (days === 0) return t('Gesichert vor {hours} Std', { hours: Math.floor(diff / HOUR) });
  if (days === 1) return t('Gesichert gestern');
  return t('Gesichert am {date}', { date: backupDateLabel(at, now) });
}

/** Speicherplatz der Sicherung je Abo-Stufe (App und Server). */
export function backupQuotaBytes(maxItems: number): number {
  return (50 + 4 * maxItems) * 1024 * 1024;
}

/** Wiederherstellungscode beim Tippen formatieren: XXXX-XXXX-XXXX-XXXX (ohne verwechselbare Zeichen). */
export function formatRecoveryCode(input: string): string {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16);
  return clean.match(/.{1,4}/g)?.join('-') ?? '';
}

export const isCompleteRecoveryCode = (input: string) => input.replace(/[^a-z0-9]/gi, '').length === 16;

/** Kurze Prüfsumme (FNV-1a) eines Textes – erkennt, ob sich der Stand seit der letzten Sicherung geändert hat. */
export function digestOf(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}-${text.length}`;
}

/** Zahlen in Texten: „1 Teil“ / „84 Teile“. */
export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Eigene Teile in einer Sicherung (ältere Stände kennen nur die Gesamtzahl). */
export const cloudPieces = (meta: Pick<BackupMeta, 'garments'> & { own?: number }) => meta.own ?? meta.garments;

/** Rückfrage vor dem bewussten Überschreiben: nennt beide Stände mit Zahlen und was verloren geht. */
export function overwriteWarning(cloud: (Pick<BackupMeta, 'garments'> & { own?: number }) | null, localOwn: number): string {
  const here = tp(localOwn, '{count} eigenen Teil', '{count} eigenen Teilen');
  const before = cloud ? tp(cloudPieces(cloud), 'Die Sicherung mit {count} Teil', 'Die Sicherung mit {count} Teilen') : t('Der Stand in der Cloud');
  return t('{before} wird durch den Schrank auf diesem Handy mit {here} ersetzt. Was nur in der Sicherung liegt, geht verloren.', { before, here });
}
