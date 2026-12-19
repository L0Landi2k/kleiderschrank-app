import { BACKEND_URL, currentToken } from '@/services/backend/api';

/** Bilder aus dem geteilten Schrank des Partners (Web): als Data-URI im Speicher, je Sitzung einmal geladen. */

const cache = new Map<string, string>();

export async function partnerFileUri(name: string): Promise<string | null> {
  return cache.get(name) ?? null;
}

function toDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function fetchPartnerFile(name: string): Promise<string | null> {
  const ready = cache.get(name);
  if (ready) return ready;
  const token = await currentToken();
  if (!token) return null;
  try {
    const res = await fetch(`${BACKEND_URL}/v1/household/partner/files/${encodeURIComponent(name)}`, { headers: { authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const uri = await toDataUri(await res.blob());
    cache.set(name, uri);
    return uri;
  } catch {
    return null;
  }
}

export async function clearPartnerFiles(): Promise<void> {
  cache.clear();
}
