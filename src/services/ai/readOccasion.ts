import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { newId } from '@/domain/id';
import {
  guessOccasion,
  OCCASION_READ_MAX_TOKENS,
  OCCASION_READ_MODEL,
  OCCASION_READ_SYSTEM,
  sanitizeOccasionRead,
  type OccasionRules,
} from '@/domain/occasionRead';
import { OCCASION_ICONS } from '@/domain/occasions';
import { BAG_SIZES, OCCASIONS } from '@/domain/types';
import { recordClaudeUsage } from '@/store/usage';

import { getAiClient } from './client';

const Schema = z.object({
  name: z.string(),
  formality_min: z.number(),
  formality_max: z.number(),
  includes: z.array(z.enum(OCCASIONS)),
  exclude: z.array(z.string()),
  prefer: z.array(z.string()),
  muted: z.boolean(),
  strict_colors: z.boolean(),
  bag_sizes: z.array(z.enum(BAG_SIZES)),
  icon: z.enum(OCCASION_ICONS),
});

/** Länger soll niemand auf Beispiel-Outfits warten; danach zählt die Wortliste. */
const TIMEOUT_MS = 12_000;

export interface OccasionReading {
  rules: OccasionRules;
  /** `ai` = verstanden, `words` = Stichwort erkannt, `none` = nichts erkannt (Casual als Ausgangspunkt). */
  source: 'ai' | 'words' | 'none';
}

/** Beschreibung → Regeln. Scheitert nie: ohne KI (Netz, Limit, kein Zugang) entscheidet die Wortliste. */
export async function readOccasion(text: string): Promise<OccasionReading> {
  try {
    const ref = newId('oc_');
    const client = await getAiClient('occasion-read', ref);
    const response = await client.messages.parse(
      {
        model: OCCASION_READ_MODEL,
        max_tokens: OCCASION_READ_MAX_TOKENS,
        system: OCCASION_READ_SYSTEM,
        output_config: { format: zodOutputFormat(Schema) },
        messages: [{ role: 'user', content: text }],
      },
      { timeout: TIMEOUT_MS, maxRetries: 0 },
    );
    recordClaudeUsage('occasion-read', OCCASION_READ_MODEL, response.usage, ref);
    const rules = response.stop_reason === 'refusal' ? null : sanitizeOccasionRead(response.parsed_output, text);
    if (rules) return { rules, source: 'ai' };
  } catch {
    // Unten ohne KI weiter.
  }
  const guess = guessOccasion(text);
  return { rules: guess.rules, source: guess.known ? 'words' : 'none' };
}
