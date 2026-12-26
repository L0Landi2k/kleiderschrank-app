import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Platform } from 'react-native';

import { FEEDBACK_MAX_IMAGE_BYTES, pushTrail, type FeedbackContext, type FeedbackKind } from '@/domain/feedback';
import { locale } from '@/i18n';
import { postFeedback } from '@/services/backend/api';
import { track } from '@/services/metrics/bus';
import { currentUpdate } from '@/services/updates';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Fehlermeldungen: merkt sich die letzten Bereiche (nur Namen, nur im Speicher), sammelt technische Angaben und
 * schickt die Meldung mit verkleinerten Bildschirmfotos an den Server (`/v1/feedback`).
 */

let trail: string[] = [];

/** Bereich gewechselt (die Meldeseite selbst zählt nicht). */
export function noteScreen(path: string): void {
  if (!path.startsWith('/feedback')) trail = pushTrail(trail, path);
}

export function feedbackContext(): FeedbackContext {
  const { createdAt, embedded } = currentUpdate();
  return {
    app: Constants.expoConfig?.version,
    update: createdAt && !embedded ? createdAt.toISOString() : 'eingebaut',
    platform: Platform.OS,
    os: Device.osVersion ?? String(Platform.Version ?? ''),
    // Modellbezeichnung, nie der selbst vergebene Gerätename (der enthält oft den eigenen Namen).
    device: [Device.manufacturer, Device.modelName].filter(Boolean).join(' '),
    language: locale(),
    screen: trail[0],
    trail: trail.slice(1).join(' ← '),
    garments: String(useWardrobe.getState().garments.length),
  };
}

/** Bildschirmfoto auf lesbare Größe bringen, als JPEG (Base64). */
async function toUpload(uri: string): Promise<string> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  for (const [side, compress] of [[1600, 0.8], [1100, 0.6]] as const) {
    const context = ImageManipulator.manipulate(uri);
    if (Math.max(probe.width, probe.height) > side) context.resize(probe.width >= probe.height ? { width: side } : { height: side });
    const result = await (await context.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress, base64: true });
    if (result.base64 && result.base64.length * 0.75 <= FEEDBACK_MAX_IMAGE_BYTES) return result.base64;
  }
  throw new Error('image too large');
}

export async function sendFeedback(input: { kind: FeedbackKind; text: string; images: string[] }): Promise<void> {
  const images: string[] = [];
  for (const uri of input.images) images.push(await toUpload(uri));
  await postFeedback({ kind: input.kind, text: input.text.trim(), context: feedbackContext(), images });
  track('feedback_sent', input.kind);
}
