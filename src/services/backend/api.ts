import type { BackupMeta, BackupPreview } from '@/domain/backup';
import type { MailLogEntry } from '@/domain/mailImport';
import type { ExtrasStatus, GiftId } from '@/domain/extras';
import type { FeedbackContext, FeedbackKind } from '@/domain/feedback';
import type { Plan, PlanId, BillingPeriod, QuotaStatus } from '@/domain/plans';
import type { StoreReleases } from '@/domain/storeRelease';
import { t } from '@/i18n';
import { getSecret, setSecret } from '@/services/storage/secret';
import { useBackup } from '@/store/backup';

import { deviceId } from './device';

/**
 * Verbindung zum eigenen Backend (`/server`, Cloudflare Worker).
 *
 * Ist EXPO_PUBLIC_API_URL gesetzt, laufen alle KI-Aufrufe über den Server:
 * Die Anbieter-Schlüssel liegen nur dort, Kontingente werden dort gezählt.
 * Ohne URL arbeitet die App wie bisher mit eigenen Schlüsseln (Prototyp).
 */
export const BACKEND_URL: string = (process.env.EXPO_PUBLIC_API_URL ?? '').replace(/\/+$/, '');

export function isBackendMode(): boolean {
  return !!BACKEND_URL;
}

const KEY_TOKEN = 'backend_token';

let tokenPromise: Promise<string> | null = null;

async function createAccount(): Promise<string> {
  // Geräte-Kennung: Ein Gerät bekommt nur einmal eine Testphase.
  const device = await deviceId().catch(() => null);
  const res = await fetch(`${BACKEND_URL}/v1/auth/anonymous`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(device ? { device } : {}),
  });
  if (!res.ok) throw new BackendError(t('Konto konnte nicht angelegt werden ({status}).', { status: res.status }), res.status);
  const { token } = (await res.json()) as { token: string };
  await setSecret(KEY_TOKEN, token);
  return token;
}

/** Token des Kontos; legt beim ersten Mal ein anonymes Konto an. */
export function getToken(): Promise<string> {
  tokenPromise ??= (async () => (await getSecret(KEY_TOKEN).catch(() => null)) || createAccount())();
  // Fehlschlag nicht zwischenspeichern, damit der nächste Versuch neu anfängt.
  tokenPromise.catch(() => (tokenPromise = null));
  return tokenPromise;
}

/**
 * Konto ist übertragbar (Wiederherstellungscode erstellt oder eingelöst). Meldet der Server dann 401,
 * wurde es auf ein anderes Handy geholt: Dieses Gerät gilt als abgemeldet und legt nicht still ein
 * neues, leeres Konto an.
 */
const KEY_TRANSFERABLE = 'backend_transferable';
let signedOutListener: (() => void) | null = null;

/** Meldung für alles, was ein abgemeldetes Handy nicht mehr darf (KI, Abo, Shop-Eingang). */
export const SIGNED_OUT_TEXT = t('Dieses Handy ist abgemeldet, weil dein Konto auf ein anderes Handy umgezogen ist. Im Profil unter „Sicherung“ geht es weiter.');

/**
 * Abgemeldet (Konto auf ein anderes Handy geholt)? Dann ruft die App den Server nicht mehr im
 * Hintergrund an – bis die Nutzerin wiederherstellt oder neu beginnt (Profil → Sicherung).
 */
export function isSignedOut(): boolean {
  return isBackendMode() && useBackup.getState().signedOut;
}

/** Fehler für Aufrufe, die ein abgemeldetes Handy gar nicht erst stellt. */
export const signedOutError = () => new BackendError(SIGNED_OUT_TEXT, 401, undefined, 'signed_out');

/** Wird aufgerufen, wenn das Konto auf ein anderes Gerät umgezogen ist (siehe `src/store/backup.ts`). */
export function setSignedOutListener(fn: (() => void) | null): void {
  signedOutListener = fn;
}

export async function markTransferable(on: boolean): Promise<void> {
  await setSecret(KEY_TRANSFERABLE, on ? '1' : '').catch(() => undefined);
}

async function isTransferable(): Promise<boolean> {
  return (await getSecret(KEY_TRANSFERABLE).catch(() => null)) === '1';
}

/** Nach dem Umzug: auf diesem Gerät bewusst mit einem neuen, leeren Konto weitermachen. */
export async function startFreshAccount(): Promise<void> {
  await markTransferable(false);
  await resetToken();
}

/** Token verwerfen (z. B. nach 401 oder Kontolöschung); das nächste getToken legt neu an. */
export async function resetToken(token?: string): Promise<void> {
  tokenPromise = null;
  if (token) await setSecret(KEY_TOKEN, token);
  else await setSecret(KEY_TOKEN, '');
}

export class BackendError extends Error {
  constructor(
    message: string,
    public status?: number,
    /** Bei 402: welches Kontingent aufgebraucht ist. */
    public quota?: string,
    /** Fehlerart des Servers (z. B. `backup_conflict`, `backup_full`) und ggf. Grund. */
    public type?: string,
    public reason?: string,
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

/** Fehlermeldung aus einer Server-Antwort (Format wie bei der Anthropic-API). */
export async function errorFrom(res: Response): Promise<BackendError> {
  let message = t('Serverfehler ({status}).', { status: res.status });
  let quota: string | undefined;
  let type: string | undefined;
  let reason: string | undefined;
  try {
    const body = (await res.json()) as { error?: { message?: string; quota?: string; type?: string; reason?: string } };
    if (body.error?.message) message = body.error.message;
    quota = body.error?.quota;
    type = body.error?.type;
    reason = body.error?.reason;
  } catch {
    // keine JSON-Antwort
  }
  return new BackendError(message, res.status, quota, type, reason);
}

/** Authentifizierter Aufruf; bei abgelaufener Anmeldung wird einmal ein neues Konto angelegt. */
export async function apiFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  if (isSignedOut()) throw signedOutError();
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } });
  } catch {
    throw new BackendError(t('Keine Verbindung zum Server. Bitte Internet prüfen.'));
  }
  if (res.status === 401) {
    if (await isTransferable()) {
      // Konto wurde auf ein anderes Handy geholt: abgemeldet bleiben statt Geisterkonto.
      signedOutListener?.();
      return res;
    }
    if (retry) {
      await resetToken();
      return apiFetch(path, init, false);
    }
  }
  return res;
}

async function apiJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, init);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

export interface AccountStatus {
  user: {
    id: string;
    plan: PlanId;
    billingPeriod: BillingPeriod | null;
    planExpiresAt: number | null;
    createdAt: number;
    /** Testphase: Ende (nur ohne Abo). Fehlt bei Antworten älterer Server. */
    trialEndsAt?: number | null;
    trialExpired?: boolean;
    hasDevice?: boolean;
    /** Gratis-Probezeit im Store läuft (kleinere Probe-Kontingente). */
    storeTrial?: boolean;
    /** Einstiegs-Probezeit ohne Store: endet von selbst in der kostenlosen Stufe (kein Abo folgt). */
    introTrial?: boolean;
    /** Gebuchte Kinderprofile (Familie). */
    familyChildren?: number;
    /** Familie läuft über das Abo des Partners im Haushalt (dessen Konto-ID). */
    sharedFrom?: string;
    /** Geschenkmonat (Einladung, Partner): Plus mit Probezeit-Mengen bis hier. Fehlt bei älteren Servern. */
    giftUntil?: number | null;
    giftKind?: 'invitee' | 'inviter' | 'partner' | null;
    /** Erste Zahlung des laufenden Abos (Jahresabo-Angebot). */
    paidSince?: number | null;
    /** Ende des letzten bezahlten Abos (Rückhol-Angebot). */
    paidEndedAt?: number | null;
    /** Pilottest: Tester-Zugang bis hier (zeigt den Knopf „Fehler melden“ am Rand). */
    testerUntil?: number | null;
  };
  /** Zusatzkäufe sichtbar (Anproben-Paket/Modell-Wechsel bzw. Abo verschenken). Fehlt bei älteren Servern = aus. */
  extras?: ExtrasStatus;
  /** Neueste Fassungen in den Stores (Hinweis „Neue Version verfügbar“). Fehlt bei älteren Servern. */
  releases?: StoreReleases;
  /** Gratismonate aus Einladungen: erhalten bzw. noch offen (werden nach Abo-Ende eingelöst). */
  rewards?: { months: number; owed: number };
  plan: Plan;
  quotas: QuotaStatus[];
  resetAt: number;
}

/** Kontostand; meldet dabei die Geräte-Kennung, damit ältere Konten ihrem Gerät zugeordnet werden. */
export async function fetchAccount(): Promise<AccountStatus> {
  const device = await deviceId().catch(() => null);
  return apiJson<AccountStatus>('/v1/me', device ? { headers: { 'x-ks-device': device } } : {});
}

/** Schrank abgleichen; `forSale` = Zahl aussortierter, unverkaufter Teile (nur die Zahl, für die Marktplatz-Freischaltung). */
export const syncGarments = (ids: string[], forSale?: number) =>
  apiJson<{ released: number }>('/v1/garments/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(forSale == null ? { ids } : { ids, forSale }) });

export const releaseGarment = (id: string) => apiJson<{ ok: boolean }>(`/v1/garments/${encodeURIComponent(id)}`, { method: 'DELETE' });

export async function createRecoveryCode(): Promise<{ code: string }> {
  const result = await apiJson<{ code: string }>('/v1/auth/recovery-code', { method: 'POST' });
  await markTransferable(true);
  return result;
}

/**
 * Code einlösen: Gutschein (verschenktes Abo, `gift: true`) oder Prüfer-Code (Store-Prüfung, Premium für 30 Tage).
 * Falscher Code = BackendError mit type `invalid_code`; laufendes Abo = `already_subscribed`; zu viele Versuche = 429.
 */
export const redeemCode = (code: string) =>
  apiJson<{ ok: boolean; plan: PlanId; expiresAt: number; gift?: boolean }>('/v1/redeem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });

/** Fehlermeldung oder Idee senden (Bilder als Base64, siehe `src/services/feedback`). */
export const postFeedback = (body: { kind: FeedbackKind; text: string; context: FeedbackContext; images: string[] }) =>
  apiJson<{ ok: boolean; id: string }>('/v1/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export interface GiftCodeInfo {
  code: string;
  gift: GiftId | null;
  plan: PlanId;
  months: number;
  createdAt: number;
  expiresAt: number;
  status: 'open' | 'redeemed' | 'expired' | 'revoked';
}

/** Gekaufte Gutscheine dieses Kontos (Abo verschenken). */
export const fetchExtras = () => apiJson<ExtrasStatus & { giftCodes: GiftCodeInfo[] }>('/v1/extras');

/** Konto mit Wiederherstellungscode auf dieses Gerät holen. */
export async function recoverAccount(code: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/v1/auth/recover`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  } catch {
    throw new BackendError(t('Keine Verbindung zum Server. Bitte Internet prüfen.'));
  }
  if (!res.ok) throw await errorFrom(res);
  const { token } = (await res.json()) as { token: string };
  await resetToken(token);
  await markTransferable(true);
}

export async function deleteAccount(): Promise<void> {
  await apiJson<{ deleted: boolean }>('/v1/me', { method: 'DELETE' });
  await markTransferable(false);
  await resetToken();
}

// ---------------------------------------------------------------------------
// Cloud-Sicherung (Server: server/src/backup.ts). Nie mit automatischem Neuanlegen des Kontos:
// Ein 401 heißt hier „abgemeldet“, nicht „neu anfangen“.

export interface BackupInfo {
  exists: boolean;
  etag: string | null;
  meta: BackupMeta | null;
  bytesUsed: number;
  bytesLimit: number;
}

async function backupJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await apiFetch(path, init, false);
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as T;
}

export const fetchBackupInfo = () => backupJson<BackupInfo>('/v1/backup');

export const listBackupFiles = () => backupJson<{ files: string[] }>('/v1/backup/files');

export async function fetchBackupState(): Promise<unknown> {
  return backupJson<unknown>('/v1/backup/state');
}

/** Stand hochladen. `ifMatch` = ETag des zuletzt gesehenen Stands; `force` überschreibt auch einen volleren Stand. */
export const putBackupState = (body: string, meta: BackupMeta, options: { ifMatch?: string | null; force?: boolean } = {}) =>
  backupJson<{ ok: boolean; etag: string; bytes: number }>('/v1/backup/state', {
    method: 'PUT',
    body,
    headers: {
      'content-type': 'application/json',
      'x-ks-backup-meta': JSON.stringify(meta),
      ...(options.ifMatch ? { 'if-match': options.ifMatch } : {}),
      ...(options.force ? { 'x-ks-force': '1' } : {}),
    },
  });

export const deleteBackupFile = (name: string) => backupJson<{ deleted: boolean }>(`/v1/backup/files/${encodeURIComponent(name)}`, { method: 'DELETE' });

export const deleteBackup = () => backupJson<{ deleted: boolean }>('/v1/backup', { method: 'DELETE' });

/** Vorschau mit dem Code (ohne das Konto zu übernehmen). */
export async function peekBackup(code: string): Promise<{ exists: boolean; meta: BackupPreview | null }> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/v1/backup/peek`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  } catch {
    throw new BackendError(t('Keine Verbindung zum Server. Bitte Internet prüfen.'));
  }
  if (!res.ok) throw await errorFrom(res);
  return (await res.json()) as { exists: boolean; meta: BackupPreview | null };
}

/** Für Datei-Übertragungen außerhalb von fetch (FileSystem.uploadAsync). Legt kein Konto an. */
export async function currentToken(): Promise<string | null> {
  return (await getSecret(KEY_TOKEN).catch(() => null)) || null;
}

/**
 * 401 bei einem Aufruf außerhalb von apiFetch (z. B. KI über das SDK): War das Konto übertragbar,
 * ist es umgezogen – dann gilt dieses Handy als abgemeldet. Liefert, ob das so ist.
 */
export async function noteUnauthorized(): Promise<boolean> {
  if (!isBackendMode()) return false;
  if (isSignedOut()) return true;
  if (!(await isTransferable())) return false;
  signedOutListener?.();
  return true;
}

/** Meldet einer Übertragung außerhalb von apiFetch, dass das Konto weg ist. */
export function reportSignedOut(): void {
  signedOutListener?.();
}

// ---------------------------------------------------------------------------
// Browser-Erweiterung „An Anprobe senden“ (Server: server/src/inbox.ts)

/** 8-stelliger Kopplungscode, 10 Minuten gültig. */
export const createExtensionCode = () => apiJson<{ code: string; expiresAt: number }>('/v1/extension/pair-code', { method: 'POST' });

export const fetchExtensionStatus = () => apiJson<{ paired: number; lastUsedAt: number | null }>('/v1/extension');

export const unpairExtensions = () => apiJson<{ paired: number }>('/v1/extension', { method: 'DELETE' });

export interface InboxItem {
  id: string;
  createdAt: number;
  mimeType: string;
  /** ShopProductInfo, so wie die Erweiterung sie gelesen hat (bzw. MailItem bei Quelle `mail`). */
  product: Record<string, unknown>;
  /** Herkunft: Browser-Erweiterung oder weitergeleitete Bestellmail. Fehlt bei älteren Servern (= ext). */
  source?: 'ext' | 'mail';
  /** Bei Quelle `mail`: Kennung der Mail, aus der das Teil stammt. */
  batch?: string;
}

export const fetchShopInbox = () => apiJson<{ items: InboxItem[] }>('/v1/inbox');

/** Bild eines Eingangs als Data-URI. */
export async function fetchInboxImage(item: InboxItem): Promise<string> {
  const res = await apiFetch(`/v1/inbox/${encodeURIComponent(item.id)}/image`);
  if (!res.ok) throw await errorFrom(res);
  const bytes = new Uint8Array(await res.arrayBuffer());
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${item.mimeType};base64,${btoa(s)}`;
}

export const deleteInboxItem = (id: string) => apiJson<{ deleted: boolean }>(`/v1/inbox/${encodeURIComponent(id)}`, { method: 'DELETE' });

// ---------------------------------------------------------------------------
// Bestellmails weiterleiten (Server: server/src/mail.ts). Aus, solange der Server „enabled: false“ meldet.

export interface MailStatusInfo {
  enabled: boolean;
  address: string | null;
  recent: MailLogEntry[];
}

export const fetchMailStatus = () => apiJson<MailStatusInfo>('/v1/mail');

/** Adresse anlegen oder erneuern (die alte nimmt danach nichts mehr an). */
export const createMailAddress = () => apiJson<{ address: string }>('/v1/mail/address', { method: 'POST' });

export const deleteMailAddress = () => apiJson<{ address: null }>('/v1/mail/address', { method: 'DELETE' });

/** Freiwillige E-Mail für Neuigkeiten und Rückhol-Angebote (server/src/marketing.ts). */
export interface MarketingStatus {
  enabled: boolean;
  status: 'none' | 'pending' | 'confirmed';
  /** Maskiert, z. B. „an•••@gmail.com“. */
  email?: string;
}
export const fetchMarketing = () => apiJson<MarketingStatus>('/v1/marketing');
export const subscribeMarketing = (email: string, lang: string, consentVersion: string) =>
  apiJson<MarketingStatus>('/v1/marketing', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, lang, consent: true, consentVersion }) });
export const unsubscribeMarketing = () => apiJson<MarketingStatus>('/v1/marketing', { method: 'DELETE' });

/** Reise-Entwürfe aus weitergeleiteten Buchungsmails (nur Ort und Daten, siehe server/src/tripInbox.ts). */
export interface TripInboxItem {
  id: string;
  createdAt: number;
  draft: unknown;
}
export const fetchTripInbox = () => apiJson<{ items: TripInboxItem[] }>('/v1/trip-inbox');
export const deleteTripInboxItem = (id: string) => apiJson<{ ok: boolean }>(`/v1/trip-inbox/${encodeURIComponent(id)}`, { method: 'DELETE' });
