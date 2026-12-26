import { t } from '../i18n';
import { styleLabel } from './styleWords';
import type { ColorName, StyleQuizAnswers, WardrobeType } from './types';

/**
 * Stil-Quiz mit Bildpaaren: „Was würdest du eher anziehen?“. Aus acht Antworten werden Stil-Wörter, Farben und
 * Alltag abgeleitet (`readPicks`), ohne KI. Bilder: `src/components/style/quizImages.ts`.
 */

export type LookId =
  | 'klassisch'
  | 'streetwear'
  | 'minimalistisch'
  | 'romantisch'
  | 'vintage'
  | 'lässig'
  | 'elegant'
  | 'sportlich'
  | 'business'
  | 'boho'
  | 'edgy'
  | 'preppy'
  | 'robust'
  | 'warm'
  | 'cool'
  | 'mono'
  | 'bunt';

interface QuizLook {
  label: string;
  /** Stil-Wörter (Kennungen aus `styleWords.ts`), das erste zählt doppelt. Leer = reine Farbfrage. */
  words: string[];
  colors: ColorName[];
  /** −1 lässig, 0 neutral, 1 schick. */
  dress: -1 | 0 | 1;
}

export const QUIZ_LOOKS: Record<LookId, QuizLook> = {
  klassisch: { label: styleLabel('klassisch'), words: ['klassisch', 'business'], colors: ['navy', 'beige'], dress: 1 },
  streetwear: { label: styleLabel('streetwear'), words: ['streetwear', 'lässig'], colors: ['grey', 'black'], dress: -1 },
  minimalistisch: { label: styleLabel('minimalistisch'), words: ['minimalistisch', 'klassisch'], colors: ['black', 'grey'], dress: 0 },
  romantisch: { label: styleLabel('romantisch'), words: ['romantisch', 'boho'], colors: ['rose', 'cream'], dress: 0 },
  vintage: { label: styleLabel('vintage'), words: ['vintage', 'lässig'], colors: ['mustard', 'brown'], dress: -1 },
  lässig: { label: styleLabel('lässig'), words: ['lässig'], colors: ['denim', 'white'], dress: -1 },
  elegant: { label: styleLabel('elegant'), words: ['elegant', 'klassisch'], colors: ['burgundy', 'black'], dress: 1 },
  sportlich: { label: styleLabel('sportlich'), words: ['sportlich', 'lässig'], colors: ['green', 'black'], dress: -1 },
  business: { label: styleLabel('business'), words: ['business', 'elegant'], colors: ['grey', 'lightblue'], dress: 1 },
  boho: { label: styleLabel('boho'), words: ['boho', 'lässig'], colors: ['cream', 'brown'], dress: -1 },
  edgy: { label: styleLabel('edgy'), words: ['edgy', 'streetwear'], colors: ['black', 'grey'], dress: -1 },
  preppy: { label: styleLabel('preppy'), words: ['preppy', 'klassisch'], colors: ['navy', 'white'], dress: 1 },
  robust: { label: t('Robust'), words: ['lässig', 'vintage'], colors: ['red', 'denim'], dress: -1 },
  warm: { label: t('Warme Erdtöne'), words: [], colors: ['camel', 'brown', 'cream'], dress: 0 },
  cool: { label: t('Kühle Blautöne'), words: [], colors: ['navy', 'lightblue', 'grey'], dress: 0 },
  mono: { label: t('Schwarz und Weiß'), words: [], colors: ['black', 'white'], dress: 0 },
  bunt: { label: t('Kräftige Farben'), words: [], colors: ['red', 'green', 'yellow'], dress: 0 },
};

export type QuizPair = readonly [LookId, LookId];
/** Bildsatz: welche Teile auf den Bildern zu sehen sind. */
export type QuizSet = 'women' | 'men';

const PAIRS: Record<QuizSet, readonly QuizPair[]> = {
  women: [
    ['klassisch', 'streetwear'],
    ['lässig', 'elegant'],
    ['minimalistisch', 'romantisch'],
    ['warm', 'cool'],
    ['sportlich', 'business'],
    ['boho', 'edgy'],
    ['preppy', 'vintage'],
    ['mono', 'bunt'],
  ],
  men: [
    ['klassisch', 'streetwear'],
    ['lässig', 'elegant'],
    ['minimalistisch', 'vintage'],
    ['warm', 'cool'],
    ['sportlich', 'business'],
    ['boho', 'edgy'],
    ['preppy', 'robust'],
    ['mono', 'bunt'],
  ],
};

/** Runden je Schranktyp. „Individuell“ sieht beide Bildsätze im Wechsel. */
export function quizRounds(type?: WardrobeType): { set: QuizSet; pair: QuizPair }[] {
  return PAIRS.women.map((_, i) => {
    const set: QuizSet = type === 'men' || (type !== 'women' && i % 2 === 1) ? 'men' : 'women';
    return { set, pair: PAIRS[set][i] };
  });
}

/** Antwort einer Runde: gewählter Look oder „Beides nicht“. */
export type QuizPick = LookId | 'none';

export const MAX_WORDS = 3;
export const MAX_COLORS = 5;
/** Ab diesem Mittel gilt der Alltag als lässig bzw. schick. */
const DRESS_EDGE = 0.25;

const ranked = <K extends string>(score: Map<K, number>, max: number): K[] =>
  [...score]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([k]) => k);

/** Stil aus den Antworten ablesen. Abgelehnt ist ein Stil nur, wenn beide Bilder verworfen wurden und nichts anderes dafür spricht. */
export function readPicks(rounds: readonly { pair: QuizPair }[], picks: readonly (QuizPick | undefined)[]): Omit<StyleQuizAnswers, 'at' | 'avoidColors'> {
  const words = new Map<string, number>();
  const colors = new Map<ColorName, number>();
  const refused: string[] = [];
  const dress: number[] = [];
  rounds.forEach(({ pair }, i) => {
    const pick = picks[i];
    if (!pick) return;
    if (pick === 'none') {
      for (const id of pair) if (QUIZ_LOOKS[id].words.length) refused.push(QUIZ_LOOKS[id].words[0]);
      return;
    }
    const look = QUIZ_LOOKS[pick];
    look.words.forEach((w, k) => words.set(w, (words.get(w) ?? 0) + (k === 0 ? 2 : 1)));
    // Reine Farbfragen sagen über Farben mehr als ein Outfit, das wegen des Schnitts gefällt.
    for (const c of look.colors) colors.set(c, (colors.get(c) ?? 0) + (look.words.length ? 1 : 2));
    if (look.words.length) dress.push(look.dress);
  });
  const mean = dress.length ? dress.reduce((a, b) => a + b, 0) / dress.length : 0;
  return {
    likes: ranked(words, MAX_WORDS),
    dislikes: [...new Set(refused)].filter((w) => !words.has(w)).slice(0, MAX_WORDS),
    colors: ranked(colors, MAX_COLORS),
    everyday: mean > DRESS_EDGE ? 'smart' : mean < -DRESS_EDGE ? 'casual' : 'mixed',
  };
}
