/** Adresse weitergeben: im Browser in die Zwischenablage kopieren. */
export const COPY_ADDRESS_LABEL = 'Adresse kopieren';
export const COPY_ADDRESS_ICON = 'copy-outline' as const;
export const COPY_ADDRESS_DONE = 'Kopiert';

export async function copyAddress(address: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(address);
    return true;
  } catch {
    return false;
  }
}
