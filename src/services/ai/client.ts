import Anthropic from '@anthropic-ai/sdk';

import type { UsageKind } from '@/domain/costs';
import { t } from '@/i18n';
import { BACKEND_URL, BackendError, getToken, isBackendMode, isSignedOut, SIGNED_OUT_TEXT, signedOutError } from '@/services/backend/api';
import { useSettings } from '@/store/settings';

export class AiNotConfiguredError extends Error {
  constructor() {
    super(t('Kein KI-Zugang eingerichtet. Bitte in den Einstellungen einen API-Schlüssel hinterlegen.'));
    this.name = 'AiNotConfiguredError';
  }
}

/**
 * Liefert einen Anthropic-Client. Mit Backend geht der Verkehr über den eigenen
 * Server (Schlüssel bleibt dort, Kontingent wird dort gezählt); sonst wird der
 * lokal hinterlegte Schlüssel verwendet.
 *
 * `kind`/`ref`: Art des Aufrufs und Teil-ID – der Server ordnet damit das Kontingent zu.
 */
export async function getAiClient(kind: UsageKind, ref?: string): Promise<Anthropic> {
  if (isBackendMode()) {
    if (isSignedOut()) throw signedOutError();
    const token = await getToken();
    return new Anthropic({
      baseURL: `${BACKEND_URL}/v1/anthropic`,
      apiKey: token,
      defaultHeaders: { authorization: `Bearer ${token}`, 'x-ks-kind': kind, ...(ref ? { 'x-ks-ref': ref } : {}) },
      dangerouslyAllowBrowser: true,
      maxRetries: 1,
      timeout: 90_000,
    });
  }
  const { apiKey } = useSettings.getState();
  if (!apiKey) throw new AiNotConfiguredError();
  // „dangerouslyAllowBrowser“: Die App läuft clientseitig; der Schlüssel
  // gehört der Nutzerin selbst (Prototyp-Modus) und liegt im Geräte-Keystore.
  // SDK 1.x sendet den Schlüssel als „Authorization: Bearer“. Im Browser-Direktzugriff
  // verlangt die API aber „x-api-key“ (sonst 401) – daher zusätzlich explizit setzen.
  return new Anthropic({
    apiKey,
    defaultHeaders: { 'x-api-key': apiKey },
    dangerouslyAllowBrowser: true,
    maxRetries: 1,
    timeout: 90_000,
  });
}

/** Meldung aus der Fehlerantwort des eigenen Servers (z. B. Kontingent aufgebraucht). */
function serverMessage(error: InstanceType<typeof Anthropic.APIError>): string | undefined {
  const body = error.error as { error?: { message?: string } } | undefined;
  return body?.error?.message;
}

/** Übersetzt SDK-Fehler in verständliche deutsche Meldungen. */
export function describeAiError(error: unknown): string {
  if (error instanceof AiNotConfiguredError || error instanceof BackendError) return error.message;
  if (isBackendMode() && error instanceof Anthropic.APIError && (error.status === 402 || error.status === 409 || error.status === 429)) {
    return serverMessage(error) ?? t('Kontingent aufgebraucht.');
  }
  if (error instanceof Anthropic.AuthenticationError) {
    // Mit Backend heißt 401 fast immer: Konto ist auf ein anderes Handy umgezogen.
    if (isBackendMode()) return isSignedOut() ? SIGNED_OUT_TEXT : t('Anmeldung abgelaufen. Bitte die App neu starten.');
    return t('Der API-Schlüssel ist ungültig. Bitte in den Einstellungen prüfen.');
  }
  if (error instanceof Anthropic.PermissionDeniedError) return t('Der API-Schlüssel hat keine Berechtigung für dieses Modell.');
  if (error instanceof Anthropic.RateLimitError) return t('Zu viele Anfragen. Bitte kurz warten und erneut versuchen.');
  if (error instanceof Anthropic.APIConnectionTimeoutError) return t('Die KI-Analyse hat zu lange gedauert. Bitte erneut versuchen.');
  if (error instanceof Anthropic.APIConnectionError) return t('Keine Verbindung zur KI. Bitte Internetverbindung prüfen.');
  if (error instanceof Anthropic.APIError) return t('KI-Fehler ({status}). Bitte später erneut versuchen.', { status: error.status ?? '?' });
  // Technische Fehler aus fetch/JSON („Failed to fetch“, „Failed to parse URL …“, „Unexpected token“) nicht roh auf Englisch zeigen.
  if (error instanceof TypeError) return t('Die KI war gerade nicht erreichbar. Bitte später erneut versuchen.');
  if (error instanceof SyntaxError) return t('Die Antwort der KI war unvollständig. Bitte erneut versuchen.');
  return error instanceof Error ? error.message : t('Unbekannter Fehler bei der KI-Analyse.');
}
