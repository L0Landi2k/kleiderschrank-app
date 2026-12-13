import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { newId } from '@/domain/id';
import { t } from '@/i18n';
import { analyzeBody } from '@/services/ai/analyzeBody';
import { deleteImage, saveImage } from '@/services/storage/images';
import { removeBackground } from '@/services/background/remover';
import { describeStudioError, getStudioProvider, isStudioAvailable } from '@/services/studio';
import { isAiConfigured } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

import { DEFAULT_ANCHORS } from './layout';

const MAX_SIDE = 1280;

export type PhotoSource = 'library' | 'camera';
export type PhotoStage = 'prepare' | 'avatar';

export interface PhotoResult {
  status: 'ok' | 'cancelled' | 'denied';
  /** true, wenn ein persönliches Modell erzeugt wurde. */
  avatar?: boolean;
  /** Grund, falls das Modell nicht erzeugt werden konnte. */
  avatarError?: string;
}

/**
 * Eigenes Ganzkörperfoto als Mannequin: auswählen/aufnehmen, verkleinern,
 * daraus per KI ein persönliches Modell erzeugen und freistellen (mit
 * Google-Schlüssel), dann Körperpunkte erkennen lassen.
 */
/** Foto auswählen/aufnehmen und auf höchstens MAX_SIDE verkleinern (JPEG, Base64). */
async function pickPhoto(
  source: PhotoSource,
  onPicked?: () => void,
): Promise<{ status: 'ok'; base64: string; width: number; height: number } | { status: 'cancelled' | 'denied' }> {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { status: 'denied' };
  }
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsMultipleSelection: false };
  const picked =
    source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = picked.canceled ? undefined : picked.assets?.[0];
  if (!asset) return { status: 'cancelled' };

  onPicked?.();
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
  if (!base64) throw new Error(t('Das Foto konnte nicht verarbeitet werden.'));
  return { status: 'ok', base64, width: result.width, height: result.height };
}

/**
 * Foto von hinten für eine genaue Rückansicht des persönlichen Modells. Wird nur einmal an die
 * Bild-KI geschickt und nicht gespeichert.
 */
export async function pickBackPhoto(
  source: PhotoSource,
): Promise<{ status: 'ok'; photo: { base64: string; mime: string } } | { status: 'cancelled' | 'denied' }> {
  const picked = await pickPhoto(source);
  if (picked.status !== 'ok') return picked;
  return { status: 'ok', photo: { base64: picked.base64, mime: 'image/jpeg' } };
}

export async function pickMannequinPhoto(source: PhotoSource, onStage?: (stage: PhotoStage) => void): Promise<PhotoResult> {
  const picked = await pickPhoto(source, () => onStage?.('prepare'));
  if (picked.status !== 'ok') return { status: picked.status };
  const { base64 } = picked;
  const aspect = picked.width / Math.max(1, picked.height);

  const previous = useWardrobe.getState().profile;
  const photoUri = await saveImage(`${newId('m_')}.jpg`, base64);

  // Persönliches Modell: Die KI macht aus dem Foto dieselbe Person in neutraler
  // Pose und Basiskleidung; freigestellt dient es als Mannequin im Studio.
  let avatarUri: string | undefined;
  let mannequinUri = photoUri;
  let mannequinAspect = aspect;
  let bodyImage: { base64: string; mime: 'image/jpeg' | 'image/png' } = { base64, mime: 'image/jpeg' };
  let avatarError: string | undefined;
  if (isStudioAvailable()) {
    onStage?.('avatar');
    try {
      const { dataUri } = await getStudioProvider().avatar({ base64, mime: 'image/jpeg' });
      avatarUri = await saveImage(`${newId('a_')}${dataUri.startsWith('data:image/png') ? '.png' : '.jpg'}`, dataUri);
      const cut = await removeBackground(dataUri).catch(() => null);
      if (cut && cut.coverage > 0.05 && cut.coverage < 0.95) {
        mannequinUri = await saveImage(`${newId('mc_')}.png`, cut.png);
        mannequinAspect = cut.width / Math.max(1, cut.height);
        bodyImage = { base64: cut.png.slice(cut.png.indexOf('base64,') + 7), mime: 'image/png' };
      } else {
        mannequinUri = avatarUri;
        mannequinAspect = 3 / 4;
        bodyImage = { base64: dataUri.slice(dataUri.indexOf('base64,') + 7), mime: dataUri.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' };
      }
    } catch (e) {
      avatarError = describeStudioError(e);
    }
  }

  // Sofort übernehmen (geschätzte Körperpunkte), damit die Anprobe direkt
  // starten kann; die genauen Körperpunkte kommen im Hintergrund nach.
  useWardrobe.getState().setProfile({
    mannequinUri,
    mannequinAspect,
    avatarUri,
    // Rückansicht gehört zum alten Modell; sie entsteht bei Bedarf neu.
    avatarBackUri: undefined,
    avatarBackOf: undefined,
    anchors: { ...DEFAULT_ANCHORS },
  });
  if (isAiConfigured()) {
    void analyzeBody(bodyImage.base64, bodyImage.mime)
      .then((anchors) => {
        // Nur übernehmen, wenn inzwischen kein anderes Foto gewählt wurde.
        if (anchors && useWardrobe.getState().profile.mannequinUri === mannequinUri) {
          useWardrobe.getState().setProfile({ anchors });
        }
      })
      .catch(() => undefined);
  }
  // Das Originalfoto wird nur gebraucht, wenn kein Modell erzeugt werden konnte.
  if (mannequinUri !== photoUri) void deleteImage(photoUri);
  for (const old of [previous.mannequinUri, previous.avatarUri, previous.avatarBackUri]) {
    if (old && old !== mannequinUri && old !== avatarUri) void deleteImage(old);
  }
  return { status: 'ok', avatar: !!avatarUri, avatarError };
}

/** Zurück zum eingebauten Mannequin. */
export function removeMannequinPhoto(): void {
  const { profile, setProfile } = useWardrobe.getState();
  void deleteImage(profile.mannequinUri);
  void deleteImage(profile.avatarUri);
  void deleteImage(profile.avatarBackUri);
  setProfile({ mannequinUri: undefined, mannequinAspect: undefined, avatarUri: undefined, avatarBackUri: undefined, avatarBackOf: undefined, anchors: undefined });
}
