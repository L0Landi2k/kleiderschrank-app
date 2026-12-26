import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { language, t } from '@/i18n';
import { lib, requestReminderPermission } from '@/services/reminders';

/**
 * Push-Adresse dieses Handys für „Lena fragt dich“ und „neue Antwort“. Geht erst mit einem Store-Build mit
 * Push-Berechtigung (docs/freunde.md); in älteren Apps und im Web kommt hier einfach nichts.
 */
export async function pushToken(ask: boolean): Promise<string | null> {
  const n = lib();
  if (!n || Platform.OS === 'web') return null;
  try {
    if (Platform.OS === 'android') {
      await n.setNotificationChannelAsync('friends', { name: t('Freunde'), description: t('Fragen und Antworten von Freunden'), importance: n.AndroidImportance.HIGH });
    }
    const granted = ask ? await requestReminderPermission() : (await n.getPermissionsAsync()).granted;
    if (!granted) return null;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
    return projectId ? (await n.getExpoPushTokenAsync({ projectId })).data : null;
  } catch {
    return null;
  }
}

export const pushLang = () => language();
