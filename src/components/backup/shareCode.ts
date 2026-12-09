import { Share } from 'react-native';

/** Code sichern: auf dem Handy über das Teilen-Menü (Notizen, Passwort-Manager, Nachricht an sich selbst). */
export const SHARE_CODE_LABEL = 'Code teilen oder sichern';

export async function shareCode(code: string): Promise<boolean> {
  try {
    const result = await Share.share({ message: `Mein Wiederherstellungscode für den Kleiderschrank: ${code}` });
    return result.action === Share.sharedAction;
  } catch {
    return false;
  }
}
