/** Wann eine Anprobe ohne Tippen startet (ohne React/Expo, testbar). */

/**
 * Verweilzeit, bevor der „Look des Tages“ automatisch fotorealistisch angezogen wird (ms). Die Ebenen-Vorschau
 * steht sofort; das Foto blendet danach darüber. Wer schnell weiterblättert, den Anlass wechselt oder neu mischt,
 * löst kein bezahltes Bild aus. Fehlen Ebenen, die gerade angepasst werden, wartet die Karte (Collage) auf sie;
 * lassen sie sich nicht anpassen (Demo-Teile, Fehler, Kontingent), ist das Foto das einzige Bild: dann fast sofort.
 */
export const AUTO_TRY_ON_DWELL_MS = 2500;
const AUTO_TRY_ON_NO_PREVIEW_MS = 600;
/** Studio, Teil getauscht bei offener Anprobe: kurz warten, damit schnelles Durchwischen nicht jedes Mal ein Foto kostet. */
export const TRY_ON_SWAP_DWELL_MS = 1200;

/** Wartezeit bis zur automatischen Anprobe oder `null` (keine automatische Anprobe). */
export function autoTryOnDelay(options: {
  autoStart: boolean;
  autoDelayMs?: number;
  previewReady: boolean;
  focused: boolean;
  /** Ausdrücklich gewünscht (im Studio „Anziehen“ getippt): sofort. */
  requested?: boolean;
  /** Im Studio steht schon ein Anprobe-Foto, und danach wurde etwas getauscht. */
  swapped?: boolean;
  /** Ebenen fehlen noch, werden aber gerade angepasst: abwarten (Collage), statt ein bezahltes Foto zu starten. */
  previewComing?: boolean;
}): number | null {
  if (!options.focused) return null;
  if (options.autoDelayMs != null) return options.autoDelayMs;
  if (!options.autoStart) return null;
  if (options.requested) return options.swapped ? TRY_ON_SWAP_DWELL_MS : 0;
  if (!options.previewReady && options.previewComing) return null;
  return options.previewReady ? AUTO_TRY_ON_DWELL_MS : AUTO_TRY_ON_NO_PREVIEW_MS;
}

/**
 * Höchstens ein automatisches Foto am Tag („Look des Tages“), Pause, wenn es keiner anschaut.
 * Ein Foto kostet ca. 3,7 ct. Wer neu mischt oder den Anlass wechselt, bekommt danach den Knopf „Echt anziehen“.
 * Wurde das automatische Foto an 5 Tagen hintereinander nicht mindestens 3 s angesehen, pausiert die Automatik,
 * bis die Kundin „Echt anziehen“ tippt. In der Probezeit bleibt alles automatisch (der Wow-Moment soll ankommen).
 */
export const AUTO_TRY_ON_SEEN_MS = 3000;
export const AUTO_TRY_ON_PAUSE_AFTER = 5;

export interface AutoTryOnLog {
  /** Tag (YYYY-MM-DD) des letzten automatischen Fotos. */
  day?: string;
  /** Anprobe-Schlüssel des automatischen Fotos an diesem Tag. */
  key?: string;
  /** Das Foto dieses Tages wurde mindestens 3 s angesehen. */
  seen?: boolean;
  /** Tage hintereinander mit ungesehenem automatischem Foto (ohne den Tag in `day`). */
  missed: number;
  paused: boolean;
}

export const EMPTY_AUTO_LOG: AutoTryOnLog = { missed: 0, paused: false };

/** Darf diese Karte heute von selbst fotografiert werden? */
export function autoTryOnAllowed(log: AutoTryOnLog, input: { today: string; key: string; trial: boolean }): boolean {
  if (input.trial) return true;
  if (log.paused) return false;
  if (log.day === input.today) return log.key === input.key;
  return rollover(log).missed < AUTO_TRY_ON_PAUSE_AFTER;
}

/** Vortag abschließen: ungesehen = ein verpasster Tag mehr, gesehen = Zähler zurück. */
function rollover(log: AutoTryOnLog): AutoTryOnLog {
  if (!log.day) return log;
  return { missed: log.seen ? 0 : log.missed + 1, paused: log.paused };
}

/** Automatisches Foto gestartet. Erreicht der Zähler die Grenze, pausiert die Automatik (Foto startet dann nicht). */
export function autoTryOnStarted(log: AutoTryOnLog, input: { today: string; key: string }): AutoTryOnLog {
  if (log.day === input.today) return log;
  const next = rollover(log);
  if (next.missed >= AUTO_TRY_ON_PAUSE_AFTER) return { ...next, paused: true };
  return { ...next, day: input.today, key: input.key, seen: false };
}

/** Das automatische Foto wurde lange genug angesehen. */
export function autoTryOnSeen(log: AutoTryOnLog, today: string): AutoTryOnLog {
  return log.day === today && !log.seen ? { ...log, seen: true } : log;
}

/** „Echt anziehen“ getippt: Automatik wieder an. */
export function autoTryOnResumed(log: AutoTryOnLog): AutoTryOnLog {
  return log.paused || log.missed ? { ...log, paused: false, missed: 0 } : log;
}
