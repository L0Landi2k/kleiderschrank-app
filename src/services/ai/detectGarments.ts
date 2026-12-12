import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { CATEGORIES } from '@/domain/types';
import { cleanGroupItems, type GroupItem } from '@/domain/groupPhoto';
import { t } from '@/i18n';
import { aiLanguageNote } from '@/i18n/ai';
import { useSettings } from '@/store/settings';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';

/**
 * Mehrere Teile auf einem Foto finden (z. B. alles aufs Bett gelegt). Liefert nur Namen,
 * Kategorie und Rahmen; die eigentliche Erkennung läuft danach je Teil wie gewohnt.
 */

const GroupSchema = z.object({
  items: z.array(
    z.object({
      label: z.string().describe('Kurzer Anzeigename wie im Onlineshop, z. B. „Schwarzer Blazer“'),
      category: z.enum(CATEGORIES),
      box: z
        .object({ x0: z.number(), y0: z.number(), x1: z.number(), y1: z.number() })
        .describe('Enger Rahmen um das ganze Teil, normiert 0..1, Ursprung links oben'),
      complete: z.boolean().describe('false, wenn das Teil vom Bildrand abgeschnitten ist, in einem Stapel/Regal liegt oder nicht als eigenes Teil fotografiert wurde'),
    }),
  ),
});

const SYSTEM = `Du bist die Bildanalyse einer Kleiderschrank-App. Nutzerinnen legen mehrere Kleidungsstücke auf einmal hin (Bett, Boden, Kleiderstange) und fotografieren sie zusammen. Finde jedes einzelne Teil: Kleidung, Schuhe (ein Paar = ein Teil), Taschen, Schmuck (jedes Schmuckstück einzeln; ein Paar Ohrringe = ein Teil) und Accessoires.

Rahmen: eng um das ganze Teil, auch um Ärmel, Träger und Gurte; teilweise verdeckte Bereiche mit einschließen. Koordinaten normiert 0..1, Ursprung links oben, x nach rechts, y nach unten.

Ignoriere Möbel, Bügel, Bettwäsche, Kissen, Deko, Personen und Kleidung, die erkennbar nicht zum Foto gehört (z. B. Stapel im Regal im Hintergrund – diese höchstens mit complete=false).`;

export async function detectGarments(input: { base64: string; ref: string }): Promise<GroupItem[]> {
  const client = await getAiClient('photo-detect', input.ref);
  const { model } = useSettings.getState();
  const response = await client.messages.parse({
    model,
    max_tokens: 3000,
    system: SYSTEM + aiLanguageNote(),
    output_config: { effort: 'low', format: zodOutputFormat(GroupSchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: input.base64 } },
          { type: 'text', text: 'Finde alle Teile auf diesem Foto.' },
        ],
      },
    ],
  });
  recordClaudeUsage('photo-detect', model, response.usage, input.ref);
  if (response.stop_reason === 'refusal') throw new Error(t('Die KI konnte dieses Bild nicht analysieren.'));
  if (!response.parsed_output) throw new Error(t('Die KI hat keine auswertbare Antwort geliefert.'));
  return cleanGroupItems(response.parsed_output.items);
}
