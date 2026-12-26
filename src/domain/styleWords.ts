import { t } from '../i18n';

/**
 * Feste Stil-Wörter für Quiz, „Dein Stil“ und Begründungen. `id` ist zugleich der Stil-Tag, den die KI
 * beim Erkennen bevorzugt vergibt (siehe `garmentSchema.ts`); `tags` fängt ältere bzw. freie Tags ab.
 * IDs und Tags nie übersetzen (gespeicherte Werte).
 */
export interface StyleWord {
  id: string;
  label: string;
  tags: string[];
}

export const STYLE_WORDS: StyleWord[] = [
  { id: 'klassisch', label: t('Klassisch'), tags: ['klassisch', 'zeitlos', 'classic'] },
  { id: 'minimalistisch', label: t('Minimalistisch'), tags: ['minimalistisch', 'minimal', 'clean', 'schlicht', 'puristisch'] },
  { id: 'lässig', label: t('Lässig'), tags: ['lässig', 'casual', 'entspannt', 'leger', 'locker'] },
  { id: 'elegant', label: t('Elegant'), tags: ['elegant', 'schick', 'chic', 'edel', 'glamourös'] },
  { id: 'sportlich', label: t('Sportlich'), tags: ['sportlich', 'athleisure', 'sporty'] },
  { id: 'romantisch', label: t('Romantisch'), tags: ['romantisch', 'feminin', 'verspielt'] },
  { id: 'boho', label: t('Boho'), tags: ['boho', 'bohemian', 'hippie'] },
  { id: 'edgy', label: t('Rockig'), tags: ['edgy', 'rockig', 'rock', 'grunge'] },
  { id: 'business', label: t('Business'), tags: ['business', 'büro', 'office', 'seriös'] },
  { id: 'streetwear', label: t('Streetwear'), tags: ['streetwear', 'urban', 'street'] },
  { id: 'vintage', label: t('Vintage'), tags: ['vintage', 'retro'] },
  { id: 'preppy', label: t('College-Stil'), tags: ['preppy', 'college'] },
];

const BY_TAG = new Map<string, StyleWord>();
for (const w of STYLE_WORDS) for (const tag of w.tags) BY_TAG.set(tag, w);

/** Stil-Wort zu einem Tag (auch Synonyme), sonst undefined. */
export function styleWordOf(tag: string): StyleWord | undefined {
  return BY_TAG.get(tag.trim().toLowerCase());
}

/** Anzeigename eines Stil-Tags: festes Wort, sonst der Tag mit großem Anfangsbuchstaben. */
export function styleLabel(tag: string): string {
  const w = styleWordOf(tag);
  if (w) return w.label;
  const s = tag.trim();
  return s ? s[0].toLocaleUpperCase() + s.slice(1) : s;
}
