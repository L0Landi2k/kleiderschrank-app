import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { newId } from '@/domain/id';
import { analyzeBody } from '@/services/ai/analyzeBody';
import { deleteImage, saveImage } from '@/services/storage/images';
import { isAiConfigured } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

import { DEFAULT_ANCHORS } from './layout';

const MAX_SIDE = 1280;

export type PhotoSource = 'library' | 'camera';
export type PhotoStage = 'prepare' | 'analyze';

export interface PhotoResult {
  status: 'ok' | 'cancelled' | 'denied';
  /** true, wenn die Körperpunkte von der KI erkannt wurden. */
  anchorsDetected?: boolean;
}

/**
 * Eigenes Ganzkörperfoto als Mannequin: auswählen/aufnehmen, verkleinern,
 * speichern und (wenn möglich) Körperpunkte erkennen lassen.
 */
export async function pickMannequinPhoto(source: PhotoSource, onStage?: (stage: PhotoStage) => void): Promise<PhotoResult> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false };
  const picked =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = picked.canceled ? undefined : picked.assets?.[0];
  if (!asset) return { status: 'cancelled' };

  onStage?.('prepare');
  const context = ImageManipulator.manipulate(asset.uri);
  if (asset.width && asset.height) {
    if (Math.max(asset.width, asset.height) > MAX_SIDE) {
      context.resize(asset.width >= asset.height ? { width: MAX_SIDE } : { height: MAX_SIDE });
    }
  } else {
    context.resize({ height: MAX_SIDE });
  }
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  const base64 = result.base64 ?? '';
  if (!base64) throw new Error('Das Foto konnte nicht verarbeitet werden.');
  const aspect = result.width / Math.max(1, result.height);

  const previous = useWardrobe.getState().profile.mannequinUri;
  const uri = await saveImage(`${newId('m_')}.jpg`, base64);

  let anchors = null;
  if (isAiConfigured()) {
    onStage?.('analyze');
    anchors = await analyzeBody(base64).catch(() => null);
  }
  useWardrobe.getState().setProfile({
    mannequinUri: uri,
    mannequinAspect: aspect,
    anchors: anchors ?? { ...DEFAULT_ANCHORS },
  });
  if (previous && previous !== uri) void deleteImage(previous);
  return { status: 'ok', anchorsDetected: !!anchors };
}

/** Zurück zum eingebauten Mannequin. */
export function removeMannequinPhoto(): void {
  const { profile, setProfile } = useWardrobe.getState();
  void deleteImage(profile.mannequinUri);
  setProfile({ mannequinUri: undefined, mannequinAspect: undefined, anchors: undefined });
}
