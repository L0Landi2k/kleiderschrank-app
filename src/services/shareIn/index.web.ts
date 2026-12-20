/** Web: Teilen aus anderen Apps gibt es hier nicht. */

export type SharedInput = { kind: 'image'; uri: string } | { kind: 'link'; url: string; text?: string } | { kind: 'text'; text: string };

export const MAX_SHARED_IMAGES = 5;

export function shareInAvailable(): boolean {
  return false;
}

export async function readShared(): Promise<SharedInput[]> {
  return [];
}

export function clearShared(): void {}

/** Web: keine Ablage für geteilte Bilder, also nimmt `/add?images=` nichts an. */
export function isSharedImageUri(_uri: string): boolean {
  return false;
}

export async function downloadSharedImage(url: string): Promise<string> {
  return url;
}
