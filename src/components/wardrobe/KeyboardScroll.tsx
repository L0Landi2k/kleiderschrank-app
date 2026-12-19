import type { ReactElement, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, type RefreshControlProps, type StyleProp, type ViewStyle } from 'react-native';

/**
 * Scrollbarer Formularbereich, der der Tastatur ausweicht. Ein optionaler
 * Footer (z. B. Speichern-Leiste) bleibt über der Tastatur sichtbar.
 */
export function KeyboardScroll({
  children,
  footer,
  contentContainerStyle,
  testID,
  refreshControl,
}: {
  children: ReactNode;
  footer?: ReactNode;
  contentContainerStyle?: StyleProp<ViewStyle>;
  testID?: string;
  /** Ziehen zum Aktualisieren. */
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}>
      <ScrollView
        testID={testID}
        style={styles.flex}
        contentContainerStyle={contentContainerStyle}
        refreshControl={refreshControl}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        automaticallyAdjustKeyboardInsets={false}>
        {children}
      </ScrollView>
      {footer}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 } });
