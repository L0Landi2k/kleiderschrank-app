import type { Garment } from '@/domain/types';
import { t } from '@/i18n';

/** Text zum Outfit (Ersatz, wenn kein Bild geteilt werden kann). Ohne Preise. */
export function outfitShareText(input: { title: string; occasion: string; date: string; garments: Pick<Garment, 'name' | 'brand'>[] }): string {
  const head = [input.title, input.occasion].filter(Boolean).join(' · ');
  const lines = input.garments.map((g) => `• ${g.name}${g.brand ? ` (${g.brand})` : ''}`);
  return [`${head} – ${input.date}`, ...lines, '', t('Zusammengestellt mit meinem Kleiderschrank')].join('\n');
}
