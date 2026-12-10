import { Alert, Platform } from 'react-native';
import { t } from '@/i18n';

/**
 * Plattformübergreifende Sicherheitsabfrage. Im Web funktioniert Alert mit
 * Knöpfen nicht (react-native-web), dort wird window.confirm genutzt.
 */
export function confirmAction(title: string, message: string, confirmLabel: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    const ok = typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm(`${title}\n\n${message}`) : false;
    return Promise.resolve(ok);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      [
        { text: t('Abbrechen'), style: 'cancel', onPress: () => resolve(false) },
        { text: confirmLabel, style: 'destructive', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
