/** Web: Die Seite lädt beim Öffnen ohnehin den aktuellen Stand. */

export interface UpdateInfo {
  createdAt: Date | null;
  embedded: boolean;
}

export function updatesEnabled(): boolean {
  return false;
}

export function currentUpdate(): UpdateInfo {
  return { createdAt: null, embedded: true };
}

export async function fetchNewUpdate(): Promise<boolean> {
  return false;
}

export async function claimAutoApply(): Promise<boolean> {
  return false;
}

export async function applyUpdate(): Promise<void> {}
