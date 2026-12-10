import { Share } from 'react-native';
import { t } from '@/i18n';

/** Text teilen (Handy: Teilen-Menü). Liefert „shared“ oder null bei Abbruch/Fehler. */
export async function shareText(message: string): Promise<'shared' | 'copied' | null> {
  try {
    const result = await Share.share({ message });
    return result.action === Share.dismissedAction ? null : 'shared';
  } catch {
    return null;
  }
}

export const SHARE_TEXT_LABEL = t('Als Text teilen');

export const SHARE_TEXT_ICON = 'share-outline' as const;
