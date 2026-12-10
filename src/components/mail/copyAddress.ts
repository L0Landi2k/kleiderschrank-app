import { Share } from 'react-native';
import { t } from '@/i18n';

/** Adresse weitergeben: auf dem Handy über das Teilen-Menü (dort „Kopieren“, Notizen, Mail an sich selbst). */
export const COPY_ADDRESS_LABEL = t('Adresse teilen');
export const COPY_ADDRESS_ICON = 'share-outline' as const;
export const COPY_ADDRESS_DONE = t('Geteilt');

export async function copyAddress(address: string): Promise<boolean> {
  try {
    const result = await Share.share({ message: address });
    return result.action === Share.sharedAction;
  } catch {
    return false;
  }
}
