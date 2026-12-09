import type { Plan, PlanId, BillingPeriod, QuotaStatus } from '@/domain/plans';
import { getSecret, setSecret } from '@/services/storage/secret';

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
  if (!res.ok) throw new BackendError(`Konto konnte nicht angelegt werden (${res.status}).`, res.status);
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
  ) {
    super(message);
    this.name = 'BackendError';
  }
}

/** Fehlermeldung aus einer Server-Antwort (Format wie bei der Anthropic-API). */
export async function errorFrom(res: Response): Promise<BackendError> {
  let message = `Serverfehler (${res.status}).`;
  let quota: string | undefined;
  try {
    const body = (await res.json()) as { error?: { message?: string; quota?: string } };
    if (body.error?.message) message = body.error.message;
    quota = body.error?.quota;
  } catch {
    // keine JSON-Antwort
  }
  return new BackendError(message, res.status, quota);
}

/** Authentifizierter Aufruf; bei abgelaufener Anmeldung wird einmal ein neues Konto angelegt. */
export async function apiFetch(path: string, init: RequestInit = {}, retry = true): Promise<Response> {
  const token = await getToken();
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}${path}`, { ...init, headers: { ...(init.headers as Record<string, string>), authorization: `Bearer ${token}` } });
  } catch {
    throw new BackendError('Keine Verbindung zum Server. Bitte Internet prüfen.');
  }
  if (res.status === 401 && retry) {
    await resetToken();
    return apiFetch(path, init, false);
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
  };
  plan: Plan;
  quotas: QuotaStatus[];
  resetAt: number;
}

/** Kontostand; meldet dabei die Geräte-Kennung, damit ältere Konten ihrem Gerät zugeordnet werden. */
export async function fetchAccount(): Promise<AccountStatus> {
  const device = await deviceId().catch(() => null);
  return apiJson<AccountStatus>('/v1/me', device ? { headers: { 'x-ks-device': device } } : {});
}

export const syncGarments = (ids: string[]) =>
  apiJson<{ released: number }>('/v1/garments/sync', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids }) });

export const releaseGarment = (id: string) => apiJson<{ ok: boolean }>(`/v1/garments/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const createRecoveryCode = () => apiJson<{ code: string }>('/v1/auth/recovery-code', { method: 'POST' });

/** Konto mit Wiederherstellungscode auf dieses Gerät holen. */
export async function recoverAccount(code: string): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/v1/auth/recover`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }) });
  } catch {
    throw new BackendError('Keine Verbindung zum Server. Bitte Internet prüfen.');
  }
  if (!res.ok) throw await errorFrom(res);
  const { token } = (await res.json()) as { token: string };
  await resetToken(token);
}

export async function deleteAccount(): Promise<void> {
  await apiJson<{ deleted: boolean }>('/v1/me', { method: 'DELETE' });
  await resetToken();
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
  /** ShopProductInfo, so wie die Erweiterung sie gelesen hat. */
  product: Record<string, unknown>;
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
