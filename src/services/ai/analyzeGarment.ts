import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { t } from '@/i18n';
import { aiLanguageNote } from '@/i18n/ai';
import { useSettings } from '@/store/settings';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';
import { GARMENT_SYSTEM_PROMPT, GarmentAnalysisSchema, type GarmentAnalysis } from './garmentSchema';

export type { GarmentAnalysis };

export interface AnalyzeInput {
  /** JPEG als Base64 ohne Data-URI-Präfix. */
  base64: string;
  mediaType?: 'image/jpeg' | 'image/png' | 'image/webp';
  /** ID, unter der das Teil später gespeichert wird (Kontingent auf dem Server). */
  ref: string;
}

export async function analyzeGarment(input: AnalyzeInput): Promise<GarmentAnalysis> {
  const client = await getAiClient('garment-analysis', input.ref);
  const { model } = useSettings.getState();
  const response = await client.messages.parse({
    model,
    max_tokens: 4000,
    system: GARMENT_SYSTEM_PROMPT + aiLanguageNote(),
    output_config: { effort: 'low', format: zodOutputFormat(GarmentAnalysisSchema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: input.mediaType ?? 'image/jpeg', data: input.base64 } },
          { type: 'text', text: 'Analysiere das Kleidungsstück auf diesem Foto.' },
        ],
      },
    ],
  });
  recordClaudeUsage('garment-analysis', model, response.usage, input.ref);
  if (response.stop_reason === 'refusal') throw new Error(t('Die KI konnte dieses Bild nicht analysieren.'));
  if (!response.parsed_output) throw new Error(t('Die KI hat keine auswertbare Antwort geliefert.'));
  return response.parsed_output;
}
