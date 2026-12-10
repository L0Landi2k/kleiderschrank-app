/** Adresse weitergeben: im Browser in die Zwischenablage kopieren. */
import { t } from '@/i18n';

export const COPY_ADDRESS_LABEL = t('Adresse kopieren');
export const COPY_ADDRESS_ICON = 'copy-outline' as const;
export const COPY_ADDRESS_DONE = t('Kopiert');

export async function copyAddress(address: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(address);
    return true;
  } catch {
    return false;
  }
}
