import { parseSharedPage, type SharedPage } from '@/domain/sharedLink';
import { t } from '@/i18n';

/** Höchstens so lange auf die Produktseite warten. */
const TIMEOUT_MS = 8000;
/** Mehr HTML wird nicht gelesen (Bild und Preis stehen im Kopf der Seite). */
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Lädt eine geteilte Produktseite auf dem Gerät (kein Server) und liest Bild und Angaben aus.
 * Wirft bei Netzfehler, Zeitüberschreitung oder Nicht-HTML.
 */
export async function resolveLink(url: string): Promise<SharedPage> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'de-DE,de;q=0.9,en;q=0.5' },
    });
    if (!res.ok) throw new Error(t('Die Seite antwortet nicht ({status}).', { status: res.status }));
    const type = res.headers.get('content-type') ?? '';
    if (type && !/html|xml/i.test(type)) throw new Error(t('Der Link führt nicht zu einer Produktseite.'));
    const length = Number(res.headers.get('content-length') ?? 0);
    if (length > MAX_BYTES * 4) throw new Error(t('Die Seite ist zu groß.'));
    const html = (await res.text()).slice(0, MAX_BYTES);
    // Nach Weiterleitungen gilt die Zieladresse (relative Bildpfade).
    return parseSharedPage(html, res.url || url);
  } finally {
    clearTimeout(timer);
  }
}
