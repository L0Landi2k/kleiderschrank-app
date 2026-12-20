import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';

import { isoDate } from '@/domain/catalog';
import { newId } from '@/domain/id';
import {
  draftFromTripRead,
  draftUseful,
  sanitizeTripDraft,
  TRIP_READ_MAX_TOKENS,
  TRIP_READ_MODEL,
  TRIP_READ_SYSTEM,
  type TripDraft,
} from '@/domain/tripShare';
import { t } from '@/i18n';
import { getAiClient } from '@/services/ai/client';
import { recordClaudeUsage } from '@/store/usage';

/** Antwort der KI: nur Ort(e) und Daten, nichts Persönliches (Name, Buchungsnummer, Preis). */
const Schema = z.object({
  is_booking: z.boolean(),
  places: z.array(
    z.object({ name: z.string(), country: z.string().describe('Country name, empty if unknown'), from: z.string().describe('YYYY-MM-DD or empty') }),
  ),
  start: z.string().describe('YYYY-MM-DD or empty'),
  end: z.string().describe('YYYY-MM-DD or empty'),
});

/**
 * Fallback „Screenshot der Buchung“: Haiku liest Ort und Daten (Art `trip-read`, ca. 0,3 ct, Abo-Funktion `trip`).
 * Liefert null, wenn auf dem Bild keine Reise zu erkennen ist.
 */
export async function readBookingScreenshot(image: { base64: string; mime: 'image/jpeg' | 'image/png' }): Promise<TripDraft | null> {
  const ref = newId('tr_');
  const client = await getAiClient('trip-read', ref);
  const response = await client.messages.parse({
    model: TRIP_READ_MODEL,
    max_tokens: TRIP_READ_MAX_TOKENS,
    system: TRIP_READ_SYSTEM,
    output_config: { format: zodOutputFormat(Schema) },
    messages: [
      {
        role: 'user',
        content: [
          { type: 'image', source: { type: 'base64', media_type: image.mime, data: image.base64 } },
          { type: 'text', text: `Today is ${isoDate()}. Where and when is this trip?` },
        ],
      },
    ],
  });
  recordClaudeUsage('trip-read', TRIP_READ_MODEL, response.usage, ref);
  if (response.stop_reason === 'refusal') throw new Error(t('Die KI konnte diesen Screenshot nicht auswerten.'));
  const draft = sanitizeTripDraft(draftFromTripRead(response.parsed_output), isoDate());
  return draftUseful(draft) ? draft : null;
}
