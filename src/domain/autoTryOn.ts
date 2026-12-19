/** Wann eine Anprobe ohne Tippen startet (ohne React/Expo, testbar). */

/**
 * Verweilzeit, bevor der „Look des Tages“ automatisch fotorealistisch angezogen wird (ms). Die Ebenen-Vorschau
 * steht sofort; das Foto blendet danach darüber. Wer schnell weiterblättert, den Anlass wechselt oder neu mischt,
 * löst kein bezahltes Bild aus. Fehlen Ebenen, die gerade angepasst werden, wartet die Karte (Collage) auf sie;
 * lassen sie sich nicht anpassen (Demo-Teile, Fehler, Kontingent), ist das Foto das einzige Bild: dann fast sofort.
 */
export const AUTO_TRY_ON_DWELL_MS = 2500;
const AUTO_TRY_ON_NO_PREVIEW_MS = 600;

/** Wartezeit bis zur automatischen Anprobe oder `null` (keine automatische Anprobe). */
export function autoTryOnDelay(options: {
  autoStart: boolean;
  autoDelayMs?: number;
  previewReady: boolean;
  focused: boolean;
  /** Ausdrücklich gewünscht (im Studio „Anziehen“ getippt): sofort. */
  requested?: boolean;
  /** Ebenen fehlen noch, werden aber gerade angepasst: abwarten (Collage), statt ein bezahltes Foto zu starten. */
  previewComing?: boolean;
}): number | null {
  if (!options.focused) return null;
  if (options.autoDelayMs != null) return options.autoDelayMs;
  if (!options.autoStart) return null;
  if (options.requested) return 0;
  if (!options.previewReady && options.previewComing) return null;
  return options.previewReady ? AUTO_TRY_ON_DWELL_MS : AUTO_TRY_ON_NO_PREVIEW_MS;
}
