import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { FIT_CHECK_MAX_TOKENS, FIT_CHECK_MODEL, fitCheckSystem, sanitizeFitCheck, type FitCheckResult } from '@/domain/fitCheck';
import type { Category } from '@/domain/types';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';

const Schema = z.object({
  ok: z.boolean().describe('true if image 2 shows the same item as image 1 (normal folds/lighting differences are fine).'),
  issues: z
    .array(
      z.object({
        aspect: z.enum(['length', 'shape', 'details', 'color', 'pattern', 'extra']),
        fix: z.string().describe('One short English instruction describing the correct look of the item.'),
      }),
    )
    .describe('Clear visible differences only; empty when ok.'),
});

type Img = { base64: string; mime: string };

/**
 * Angepasstes Teil (Modell trägt es) gegen das Produktfoto prüfen. Einmal je Anpassung,
 * Art `fit-check` am selben Teil. Liefert null, wenn keine Prüfung möglich war.
 */
export async function checkFit(input: { item: Img; dressed: Img; category: Category; label: string; ref: string }): Promise<FitCheckResult | null> {
  const client = await getAiClient('fit-check', input.ref);
  const image = (img: Img) => ({
    type: 'image' as const,
    source: { type: 'base64' as const, media_type: (img.mime === 'image/png' ? 'image/png' : img.mime === 'image/webp' ? 'image/webp' : 'image/jpeg') as 'image/png' | 'image/jpeg' | 'image/webp', data: img.base64 },
  });
  const response = await client.messages.parse({
    model: FIT_CHECK_MODEL,
    max_tokens: FIT_CHECK_MAX_TOKENS,
    system: fitCheckSystem(input.category),
    output_config: { effort: 'low', format: zodOutputFormat(Schema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'text', text: `Image 1 (product photo, ${input.label}):` },
          image(input.item),
          { type: 'text', text: 'Image 2 (model wearing it):' },
          image(input.dressed),
          { type: 'text', text: 'Is image 2 the same item?' },
        ],
      },
    ],
  });
  recordClaudeUsage('fit-check', FIT_CHECK_MODEL, response.usage, input.ref);
  return response.parsed_output ? sanitizeFitCheck(response.parsed_output) : null;
}
