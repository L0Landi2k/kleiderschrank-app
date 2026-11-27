import Anthropic from '@anthropic-ai/sdk';

import { AI_PROXY_URL, useSettings } from '@/store/settings';

export class AiNotConfiguredError extends Error {
  constructor() {
    super('Kein KI-Zugang eingerichtet. Bitte in den Einstellungen einen API-Schlüssel hinterlegen.');
    this.name = 'AiNotConfiguredError';
  }
}

/**
 * Liefert einen Anthropic-Client. Mit Proxy geht der Verkehr über den eigenen
 * Server (Schlüssel bleibt dort); sonst wird der lokal hinterlegte Schlüssel
 * verwendet.
 */
export function getAiClient(): Anthropic {
  const { apiKey } = useSettings.getState();
  if (AI_PROXY_URL) {
    return new Anthropic({ baseURL: AI_PROXY_URL, apiKey: 'proxy', dangerouslyAllowBrowser: true, maxRetries: 1 });
  }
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

/** Übersetzt SDK-Fehler in verständliche deutsche Meldungen. */
export function describeAiError(error: unknown): string {
  if (error instanceof AiNotConfiguredError) return error.message;
  if (error instanceof Anthropic.AuthenticationError) return 'Der API-Schlüssel ist ungültig. Bitte in den Einstellungen prüfen.';
  if (error instanceof Anthropic.PermissionDeniedError) return 'Der API-Schlüssel hat keine Berechtigung für dieses Modell.';
  if (error instanceof Anthropic.RateLimitError) return 'Zu viele Anfragen. Bitte kurz warten und erneut versuchen.';
  if (error instanceof Anthropic.APIConnectionTimeoutError) return 'Die KI-Analyse hat zu lange gedauert. Bitte erneut versuchen.';
  if (error instanceof Anthropic.APIConnectionError) return 'Keine Verbindung zur KI. Bitte Internetverbindung prüfen.';
  if (error instanceof Anthropic.APIError) return `KI-Fehler (${error.status ?? '?'}). Bitte später erneut versuchen.`;
  return error instanceof Error ? error.message : 'Unbekannter Fehler bei der KI-Analyse.';
}
