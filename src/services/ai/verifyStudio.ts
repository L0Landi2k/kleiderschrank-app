import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { t } from '@/i18n';
import { useSettings } from '@/store/settings';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';

/**
 * Qualitätsprüfung für Shop-Fotos: Claude vergleicht das Originalfoto mit dem
 * KI-Bild auf Detailtreue (Farbe, Muster, Logos, Schnitt) und Shop-Optik.
 */
export const StudioCheckSchema = z.object({
  same_item: z.boolean().describe('Ist es eindeutig dasselbe Kleidungsstück (gleicher Schnitt, gleiche Details)?'),
  color_ok: z.boolean().describe('Stimmen Farbton und Helligkeit im Rahmen normaler Lichtkorrektur?'),
  pattern_ok: z.boolean().describe('Sind Muster, Prints, Logos und Beschriftungen erhalten und nicht erfunden?'),
  looks_professional: z.boolean().describe('Wirkt das Bild wie ein sauberes Shop-Produktfoto (glatt, symmetrisch, mittig, keine Artefakte)?'),
  score: z.number().int().min(1).max(10).describe('Gesamtnote 1–10 für Detailtreue und Shop-Qualität.'),
  problems: z.array(z.string()).describe('Kurze deutsche Stichpunkte zu Abweichungen; leer, wenn keine.'),
});
export type StudioCheck = z.infer<typeof StudioCheckSchema>;

const SYSTEM = `Du prüfst KI-erzeugte Produktfotos für eine Kleiderschrank-App.
Bild 1 ist das Originalfoto der Nutzerin (zerknittert, schlechtes Licht ist normal).
Bild 2 soll dasselbe Teil als professionelles Shop-Foto zeigen (gebügelt, unsichtbare Puppe, hellgrauer Grund).
Bewerte streng die Detailtreue: Ein Shop-Foto, das Muster, Logos, Knöpfe, Ausschnitt, Ärmel- oder Saumlänge verändert oder Details erfindet, ist unbrauchbar.
Eine leichte Weißabgleich-Korrektur (warmes Zimmerlicht → neutral) ist erlaubt, ein anderer Farbton nicht.`;

/** Bestanden, wenn alle Kriterien erfüllt sind und die Note mindestens 8 ist. */
export function passes(check: StudioCheck): boolean {
  return check.same_item && check.color_ok && check.pattern_ok && check.looks_professional && check.score >= 8;
}

type Img = { base64: string; mediaType: 'image/jpeg' | 'image/png' | 'image/webp' };

/** `ref`: ID des Teils, nur für das Kosten-Protokoll. */
export async function verifyStudioImage(original: Img, studio: Img, ref?: string): Promise<StudioCheck> {
  const client = await getAiClient('studio-check', ref);
  const { model } = useSettings.getState();
  const response = await client.messages.parse({
    model,
    max_tokens: 2000,
    system: SYSTEM,
    output_config: { effort: 'low', format: zodOutputFormat(StudioCheckSchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Bild 1 (Original):' },
          { type: 'image', source: { type: 'base64', media_type: original.mediaType, data: original.base64 } },
          { type: 'text', text: 'Bild 2 (Shop-Foto):' },
          { type: 'image', source: { type: 'base64', media_type: studio.mediaType, data: studio.base64 } },
          { type: 'text', text: 'Prüfe Bild 2 gegen Bild 1.' },
        ],
      },
    ],
  });
  recordClaudeUsage('studio-check', model, response.usage, ref);
  if (!response.parsed_output) throw new Error(t('Qualitätsprüfung ohne Ergebnis.'));
  return response.parsed_output;
}
