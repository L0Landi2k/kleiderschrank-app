/** Web: Seite neu laden. */
export async function restartApp(): Promise<boolean> {
  globalThis.location?.reload();
  return true;
}
