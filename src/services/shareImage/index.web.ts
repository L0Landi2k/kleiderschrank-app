import type { ComponentRef } from 'react';
import type { View } from 'react-native';

/** Web: kein Bild-Export (kein html2canvas) – die Bildschirme teilen als Text. */

export function shareFileAvailable(): boolean {
  return false;
}

export function shareImageAvailable(): boolean {
  return false;
}

export async function shareFile(_uri: string, _title: string): Promise<boolean> {
  return false;
}

export async function shareView(_ref: { current: ComponentRef<typeof View> | null }, _options: { title: string; aspect: number }): Promise<boolean> {
  return false;
}

export async function captureCurrentScreen(): Promise<string | null> {
  return null;
}
