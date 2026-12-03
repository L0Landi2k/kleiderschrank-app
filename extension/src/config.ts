/** Server-Adresse: beim Bauen gesetzt (KS_API_URL), in der Erweiterung änderbar. */
declare const __KS_API_URL__: string;

export interface Settings {
  apiUrl: string;
  token?: string;
}

export async function loadSettings(): Promise<Settings> {
  const s = (await chrome.storage.local.get(['apiUrl', 'token'])) as Partial<Settings>;
  return { apiUrl: (s.apiUrl || __KS_API_URL__ || '').replace(/\/+$/, ''), token: s.token };
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await chrome.storage.local.set(patch);
}

export async function clearToken(): Promise<void> {
  await chrome.storage.local.remove('token');
}

export async function errorMessage(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error?: { message?: string } };
    if (body.error?.message) return body.error.message;
  } catch {
    // keine JSON-Antwort
  }
  return `Serverfehler (${res.status}).`;
}
