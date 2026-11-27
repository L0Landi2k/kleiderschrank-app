import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Leichtes haptisches Feedback; im Web und bei Fehlern still. */
export function tick(strength: 'light' | 'medium' | 'select' = 'light'): void {
  if (Platform.OS === 'web') return;
  const run =
    strength === 'select'
      ? Haptics.selectionAsync()
      : Haptics.impactAsync(strength === 'medium' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  run.catch(() => undefined);
}
