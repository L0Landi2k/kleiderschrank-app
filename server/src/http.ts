/** Gemeinsame HTTP-Hilfen des Workers. */

export interface Env {
  DB: D1Database;
  BACKUP: R2Bucket;
  ANTHROPIC_API_KEY: string;
  GEMINI_API_KEY: string;
  /** Erwarteter Authorization-Header des RevenueCat-Webhooks. */
  REVENUECAT_WEBHOOK_AUTH?: string;
  /** Für Support/Test: Stufe einer Nutzerin von Hand setzen (POST /v1/admin/plan). */
  ADMIN_TOKEN?: string;
  /** Prüfer-Zugang (review.ts): SHA-256 der gültigen Codes, kommagetrennt. Leer = aus. */
  REVIEW_CODE_SHA256?: string;
  /** Pilottest (review.ts): SHA-256 des Tester-Codes, Ende des Zugangs (UTC-Tag) und Höchstzahl Konten. Leer = aus. */
  TESTER_CODE_SHA256?: string;
  TESTER_UNTIL?: string;
  TESTER_MAX?: string;
  /** Tage Einstiegs-Probezeit ohne Store (leer/0 = aus). */
  AUTO_TRIAL_DAYS?: string;
  /** Haushalt (Partner verknüpfen): "0" = aus. */
  HOUSEHOLD_ENABLED?: string;
  /** "0" schaltet Kinderprofile ab (Status „aus“). */
  FAMILY_ENABLED?: string;
  /** "1" schaltet den Baby-Modus für alle frei (erst nach ärztlicher Prüfung der Regeln). */
  BABY_ENABLED?: string;
  /** Konto-IDs (kommagetrennt), die den Baby-Modus vorab sehen. */
  BABY_TESTERS?: string;
  ANTHROPIC_BASE_URL: string;
  GEMINI_BASE_URL: string;
  /** Marktplatz: "1" = für alle an. Sonst nur für die Konto-IDs in MARKET_TESTERS (kommagetrennt). */
  MARKET_ENABLED?: string;
  MARKET_TESTERS?: string;
  /** Shop-Partner in „Was dir fehlt“ (partners.ts): "1" = für alle an. Sonst nur für die Konto-IDs in PARTNERS_TESTERS. */
  PARTNERS_ENABLED?: string;
  PARTNERS_TESTERS?: string;
  /** Automatische Freischaltung (rollout.ts): "0" = Zeitjob prüft und meldet nur, schaltet nichts ein. */
  ROLLOUT_AUTO?: string;
  /** Zusatzkäufe (extras.ts): "1" = Anproben-Paket/Modell-Wechsel bzw. Abo verschenken für alle sichtbar. */
  PACKS_ENABLED?: string;
  GIFT_ENABLED?: string;
  /** Konto-IDs (kommagetrennt), die Zusatzkäufe vorab sehen. */
  EXTRAS_TESTERS?: string;
  /** Stripe Connect (Geheimnisse). Ohne Schlüssel lehnt der Server Käufe mit 503 ab. */
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_BASE_URL?: string;
  /** Rücksprung nach Bezahlung und Verkäufer-Einrichtung (Web-Seite oder App-Link). */
  MARKET_RETURN_URL?: string;
  /** Bestellmails: Domain der persönlichen Adressen (Email Routing). Leer = Funktion aus. */
  MAIL_DOMAIN?: string;
  /** Freundinnen-Abstimmung und Einladungsbonus: "1" = für alle an. Sonst nur für die Konto-IDs in POLLS_TESTERS. */
  POLLS_ENABLED?: string;
  POLLS_TESTERS?: string;
  /** Freunde, Gruppen und Outfit-Fragen (friends.ts): "1" = für alle an. Sonst nur für die Konto-IDs in FRIENDS_TESTERS. */
  FRIENDS_ENABLED?: string;
  FRIENDS_TESTERS?: string;
  /** Öffentliche Adresse für /f/… und /i/… (leer = Adresse des Workers); tuckly.de reicht beide Wege weiter. */
  FRIENDS_PUBLIC_URL?: string;
  /** "1" = Push-Nachrichten senden (push.ts); braucht einen Store-Build mit Push-Berechtigung. */
  PUSH_ENABLED?: string;
  /** Zugriffsschlüssel für den Expo-Push-Dienst (Secret, nur wenn bei Expo „Enhanced Security“ an ist). */
  EXPO_ACCESS_TOKEN?: string;
  /** Nur Tests: andere Adresse für den Push-Dienst. */
  EXPO_PUSH_URL?: string;
  /** Öffentliche Adresse der Abstimmungsseiten (leer = Adresse des Workers), z. B. https://kleiderschrank.app */
  POLLS_PUBLIC_URL?: string;
  /** Link zur App im Store (für Einladungstexte; leer = ohne Link). */
  APP_URL?: string;
  /** Impressum und Datenschutz für öffentliche Seiten. Fehlt eines, bleiben Abstimmungen aus (Seiten 503, Status „aus“). */
  LEGAL_IMPRINT_URL?: string;
  LEGAL_PRIVACY_URL?: string;
  /** Geheimer Zusatz für die IP-Hashes der Abstimmungen (Secret; fehlt er, dient ANTHROPIC_API_KEY als Zusatz). */
  POLL_IP_SECRET?: string;
  /** Kostenschutz (guard.ts): Grenzwerte als JSON, überschreibt die Standardwerte (Laufzeit-Änderung über /v1/admin/guard). */
  GUARD_CONFIG?: string;
  /** Kennzahlen (metrics.ts): Beginn der Zählung (UTC-Tag JJJJ-MM-TT); früher angelegte Konten gelten als Testkonten. Leer = alles zählt. */
  METRICS_SINCE?: string;
  /** Entwickler-/Test-Konten (Konto-IDs, kommagetrennt): hohe eigene Kostendeckel, keine Anfragebremse. */
  GUARD_DEV_ACCOUNTS?: string;
  /** Warnungen (Notbremse, Tagesausgaben, auffällige Konten) per POST hierhin, z. B. https://ntfy.sh/<geheimes-thema> (Secret). */
  ALERT_WEBHOOK_URL?: string;
  /** RevenueCat Secret API key (v1): verschiebt bei Abonnentinnen die nächste Abbuchung als Einladungs-Belohnung (rewards.ts). */
  REVENUECAT_API_KEY?: string;
  /** Nur Tests: andere Adresse für die RevenueCat-API. */
  REVENUECAT_BASE_URL?: string;
  /** "1" = Einladungen versprechen „1 Monat Plus gratis“ (erst einschalten, wenn die Store-Angebote eingerichtet sind). */
  REFERRAL_GIFT_MONTH?: string;
  /** Einladungs-Angebot im App Store: eigener Angebotscode (Offer Code) für „1 Monat Plus gratis“; leer = nur Google. */
  INVITE_OFFER_CODE_IOS?: string;
  /** App-Store-ID der App (Zahl), für den Einlöse-Link des Angebotscodes. */
  APPLE_APP_ID?: string;
  /** Werbe-Mails (marketing.ts): Brevo-Schlüssel (Secret). Ohne Schlüssel ist die freiwillige E-Mail aus. */
  BREVO_API_KEY?: string;
  /** Nur Tests: andere Adresse für die Brevo-API. */
  BREVO_BASE_URL?: string;
  /** "0" schaltet die freiwillige E-Mail ab (auch mit Schlüssel). */
  MARKETING_ENABLED?: string;
  /** Absender der Werbe-Mails (bei Brevo bestätigte Adresse). */
  MARKETING_SENDER?: string;
  /** Geheimer Zusatz für Abmelde-Links (Secret; fehlt er, dient POLL_IP_SECRET bzw. ANTHROPIC_API_KEY). */
  MARKETING_SECRET?: string;
  /** Öffentliche Adresse des Workers für Links in Mails (Bestätigen, Abmelden). */
  PUBLIC_API_URL?: string;
  /** "1" = Rückhol-Mail nennt das Angebot „1 Monat Plus für 1,99 €“ (erst, wenn es im Store eingerichtet ist). */
  WINBACK_OFFER?: string;
  /** Nur Tests: Bilder von lokalen Testservern über http laden. */
  ALLOW_INSECURE_FETCH?: string;
}

export const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-max-age': '86400',
  // Rechenzeit beim Bilddienst: Die App trennt damit Verbindung und Dienst (Verbindungsanzeige).
  'access-control-expose-headers': 'x-ks-upstream-ms',
};

export function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...CORS, ...headers } });
}

/** Fehler, den die App anzeigen kann. Format angelehnt an die Anthropic-API, damit das SDK ihn versteht. */
export class HttpError extends Error {
  constructor(
    public status: number,
    public type: string,
    message: string,
    public extra: Record<string, unknown> = {},
    public headers: Record<string, string> = {},
  ) {
    super(message);
  }
}

export function errorResponse(e: HttpError): Response {
  return json(e.status, { type: 'error', error: { type: e.type, message: e.message, ...e.extra } }, e.headers);
}

/** Verwaltungs-Endpunkte: nur mit dem Secret ADMIN_TOKEN. */
export function requireAdmin(request: Request, env: Env): void {
  const given = request.headers.get('authorization') ?? '';
  if (!env.ADMIN_TOKEN || !safeEqual(given, `Bearer ${env.ADMIN_TOKEN}`)) throw new HttpError(401, 'authentication_error', 'Nicht erlaubt.');
}

export async function readJson<T>(request: Request, maxBytes: number): Promise<{ raw: string; body: T }> {
  const raw = await request.text();
  if (raw.length > maxBytes) throw new HttpError(413, 'request_too_large', 'Anfrage zu groß.');
  try {
    return { raw, body: JSON.parse(raw) as T };
  } catch {
    throw new HttpError(400, 'invalid_request_error', 'Ungültiges JSON.');
  }
}

export function randomToken(prefix: string, bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes));
  let s = '';
  for (const b of buf) s += String.fromCharCode(b);
  return prefix + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Konstantzeit-Vergleich für Geheimnisse. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
