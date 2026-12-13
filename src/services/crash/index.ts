import Constants from 'expo-constants';
import { TurboModuleRegistry } from 'react-native';

import { useConsent } from '@/store/consent';

/**
 * Absturzberichte über Sentry. Aus, solange EXPO_PUBLIC_SENTRY_DSN leer ist (der DSN ist öffentlich,
 * darf also ins Bundle). Paket nie oben importieren: Ältere APKs ohne natives Modul bekommen den Code
 * per Update und sollen dann einfach nichts senden.
 *
 * Datenschutz: keine IP/Standardnutzerdaten (sendDefaultPii aus), keine Leistungsmessung, keine
 * Bildschirmaufzeichnung, Adressen ohne Abfrageteil. Abschaltbar im Profil unter „Datenschutz“
 * (wirkt sofort, weil jedes Ereignis vorher geprüft wird).
 */

type SentryLib = typeof import('@sentry/react-native');

const DSN: string = process.env.EXPO_PUBLIC_SENTRY_DSN ?? '';

let cached: SentryLib | null | undefined;
function lib(): SentryLib | null {
  if (cached !== undefined) return cached;
  try {
    cached =
      DSN && TurboModuleRegistry.get('RNSentry')
        ? // eslint-disable-next-line @typescript-eslint/no-require-imports
          (require('@sentry/react-native') as SentryLib)
        : null;
  } catch {
    cached = null;
  }
  return cached;
}

/** Abfrageteil und Fragment entfernen (Tokens, Codes, Produkt-JSON). */
export function stripQuery(url: string): string {
  return url.replace(/[?#].*$/, '');
}

let started = false;

/** Einmal beim Laden des Root-Layouts. */
export function initCrashReporting(): void {
  const sentry = lib();
  if (!sentry || started) return;
  started = true;
  try {
    sentry.init({
      dsn: DSN,
      sendDefaultPii: false,
      tracesSampleRate: 0,
      enableAutoPerformanceTracing: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      environment: __DEV__ ? 'development' : 'production',
      release: `tuckly@${Constants.expoConfig?.version ?? '0'}`,
      beforeSend: (event) => {
        if (!useConsent.getState().crashReports) return null;
        if (event.request?.url) event.request.url = stripQuery(event.request.url);
        delete event.user;
        return event;
      },
      beforeBreadcrumb: (crumb) => {
        // Konsolen-Ausgaben können Inhalte enthalten; Adressen nur ohne Abfrageteil.
        if (crumb.category === 'console') return null;
        if (crumb.data && typeof crumb.data.url === 'string') crumb.data = { ...crumb.data, url: stripQuery(crumb.data.url) };
        return crumb;
      },
    });
  } catch {
    // Absturzberichte dürfen die App nie aufhalten.
  }
}

/** Root-Komponente einhüllen (fängt Render-Fehler); ohne Sentry unverändert. */
export function wrapRoot<P extends object>(component: React.ComponentType<P>): React.ComponentType<P> {
  const sentry = lib();
  if (!sentry) return component;
  try {
    return sentry.wrap(component as React.ComponentType<Record<string, unknown>>) as unknown as React.ComponentType<P>;
  } catch {
    return component;
  }
}

/** Abgefangenen Fehler melden, der sonst still verschluckt würde. */
export function reportError(error: unknown, context?: string): void {
  const sentry = lib();
  if (!sentry || !started) return;
  try {
    sentry.captureException(error, context ? { tags: { where: context } } : undefined);
  } catch {
    // egal
  }
}

export function crashReportingAvailable(): boolean {
  return lib() != null;
}
