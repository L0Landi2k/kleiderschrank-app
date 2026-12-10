import { Share } from 'react-native';
import { t } from '@/i18n';

/** Code sichern: auf dem Handy über das Teilen-Menü (Notizen, Passwort-Manager, Nachricht an sich selbst). */
export const SHARE_CODE_LABEL = t('Code teilen oder sichern');

export async function shareCode(code: string): Promise<boolean> {
  try {
    const result = await Share.share({ message: t('Mein Wiederherstellungscode für den Kleiderschrank: {code}', { code }) });
    return result.action === Share.sharedAction;
  } catch {
    return false;
  }
}
