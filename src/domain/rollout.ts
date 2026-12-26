/**
 * Automatische Freischaltung fertig gebauter Funktionen, sobald genug Nutzerinnen da sind (reine Logik, Server).
 *
 * Der Zeitjob (`server/src/rollout.ts`) schreibt einmal am Tag die Kennzahlen (aktive Konten der letzten 30 Tage,
 * aussortierte, noch nicht verkaufte Teile) und prüft jede Regel. Ist sie an genug Tagen in Folge erfüllt, wird die
 * Funktion zur Laufzeit eingeschaltet (ohne Deploy) und Andreas bekommt eine Nachricht. Fehlt noch etwas, das nur
 * er einrichten kann (z. B. Stripe-Schlüssel), kommt nur die Nachricht und die Funktion bleibt aus.
 */

export type RolloutFeature = 'market' | 'partners';

export interface RolloutRule {
  feature: RolloutFeature;
  /** Mindestens so viele aktive Konten (letzte 30 Tage) … */
  minMau: number;
  /** … an so vielen Tagen in Folge. */
  days: number;
  /** Mindestens so viele aussortierte, noch nicht verkaufte Teile bei aktiven Konten (Angebot für den Marktplatz). */
  minForSale?: number;
}

/**
 * Marktplatz ab 5.000 aktiven Nutzerinnen: Bei ca. 20 % mit Aussortiertem und 1 % Kaufquote je Woche entstehen
 * so erst genug Inserate je Größe und Kategorie, dass Stöbern nicht leer wirkt. 1.000 Teile = Startangebot.
 *
 * Shop-Partner ab 1.000 aktiven Nutzerinnen: Vorher bringt Provision nur Centbeträge, und Netzwerke wollen Reichweite sehen.
 * Fehlen dann noch Partner, kommt nur die Nachricht „jetzt bewerben“.
 */
export const ROLLOUT_RULES: readonly RolloutRule[] = [
  { feature: 'market', minMau: 5000, days: 7, minForSale: 1000 },
  { feature: 'partners', minMau: 1000, days: 7 },
];

export interface DailyMetrics {
  /** Tag (UTC) als JJJJ-MM-TT. */
  day: string;
  mau: number;
  forSale: number;
}

/** Ist die Regel an diesem Tag erfüllt? */
export function dayMeetsRule(rule: RolloutRule, m: DailyMetrics): boolean {
  return m.mau >= rule.minMau && m.forSale >= (rule.minForSale ?? 0);
}

/** Vortag eines JJJJ-MM-TT. */
function previousDay(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

/**
 * Tage in Folge (bis einschließlich des neuesten Eintrags), an denen die Regel erfüllt war.
 * Eine Lücke (Tag ohne Messung) unterbricht die Folge.
 */
export function streakDays(rule: RolloutRule, history: readonly DailyMetrics[]): number {
  const sorted = [...history].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
  let streak = 0;
  let expected: string | null = null;
  for (const m of sorted) {
    if (expected && m.day !== expected) break;
    if (!dayMeetsRule(rule, m)) break;
    streak++;
    expected = previousDay(m.day);
  }
  return streak;
}

export function ruleReady(rule: RolloutRule, history: readonly DailyMetrics[]): boolean {
  return streakDays(rule, history) >= rule.days;
}

export function rolloutLabel(feature: RolloutFeature): string {
  switch (feature) {
    case 'market':
      return 'Marktplatz';
    case 'partners':
      return 'Shop-Partner in „Was dir fehlt“';
  }
}
