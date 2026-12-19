import { t } from '../i18n';

/**
 * Kostproben: Abo-Funktionen ohne KI-Kosten, die die kostenlose Stufe je einmal erleben darf (erster Koffer,
 * ein Tag mit drei Vorschlägen, ein Wochenplan). Wer einmal gesehen hat, was das Abo kann, vermisst es danach.
 * Kostet uns nichts, darum reicht ein Merker auf dem Gerät (`Profile.tasters`).
 *
 * Wert des Schranks ist keine einmalige Kostprobe: Ab `VALUE_TOTAL_MIN_ITEMS` Teilen sieht die kostenlose
 * Stufe die Gesamtsumme, die Werte je Teil gibt es mit dem Abo.
 */

export const TASTER_KINDS = ['trip', 'moreSuggestions', 'weekPlan'] as const;
export type TasterKind = (typeof TASTER_KINDS)[number];

/** Gesamtwert des Schranks ab so vielen Teilen auch ohne Abo. */
export const VALUE_TOTAL_MIN_ITEMS = 15;

/** Merker je Kostprobe: Tag des Starts (YYYY-MM-DD) und ggf. die Reise, die damit gepackt wurde. */
export interface TasterUse {
  date: string;
  tripId?: string;
}
export type TasterLog = Partial<Record<TasterKind, TasterUse>>;

export type TasterState = 'available' | 'active' | 'used';

/**
 * Stand einer Kostprobe. Vorschläge und Wochenplan gelten den ganzen Tag, an dem sie begonnen wurden;
 * der Koffer gilt für die eine Reise, die damit angelegt wurde (bis sie gelöscht ist).
 */
export function tasterState(kind: TasterKind, log: TasterLog | undefined, today: string, tripIds: readonly string[] = []): TasterState {
  const use = log?.[kind];
  if (!use) return 'available';
  if (kind === 'trip') return !use.tripId || tripIds.includes(use.tripId) ? 'active' : 'used';
  return use.date === today ? 'active' : 'used';
}

/** Darf diese Reise mit der Kostprobe angesehen werden? (Weitere Reisen brauchen das Abo.) */
export function tripCoveredByTaster(log: TasterLog | undefined, tripId: string | undefined, tripIds: readonly string[]): boolean {
  const use = log?.trip;
  if (!use) return false;
  if (!use.tripId) return !tripId || tripIds.length === 0;
  return !tripId || use.tripId === tripId;
}

/** Knopftext auf der Sperrseite. */
export function tasterButton(kind: TasterKind): string {
  switch (kind) {
    case 'trip':
      return t('Ersten Koffer gratis packen');
    case 'moreSuggestions':
      return t('Heute alle Vorschläge ansehen');
    case 'weekPlan':
      return t('Eine Woche gratis planen');
  }
}

/** Kurzer Satz, was die Kostprobe ist und was danach kommt. */
export function tasterNote(kind: TasterKind): string {
  switch (kind) {
    case 'trip':
      return t('Einmal gratis: Tuckly packt deinen ersten Koffer komplett. Ab der zweiten Reise gehört Koffer packen zu Plus.');
    case 'moreSuggestions':
      return t('Einmal gratis: heute drei Vorschläge statt einem. Mit Plus jeden Tag, passend zum Wetter.');
    case 'weekPlan':
      return t('Einmal gratis: Plane heute deine ganze Woche. Die Pläne bleiben, danach gehört der Wochenplan zu Plus.');
  }
}
