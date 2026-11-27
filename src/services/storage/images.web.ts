/**
 * Web-Variante: Bilder bleiben Data-URIs und werden zusammen mit dem Zustand
 * in IndexedDB abgelegt.
 */
function toDataUri(data: string, mime: string): string {
  return data.startsWith('data:') ? data : `data:${mime};base64,${data}`;
}

function mimeOf(name: string): string {
  return name.endsWith('.png') ? 'image/png' : 'image/jpeg';
}

export async function saveImage(name: string, base64OrDataUri: string): Promise<string> {
  return toDataUri(base64OrDataUri, mimeOf(name));
}

export async function importImage(name: string, sourceUri: string): Promise<string> {
  if (sourceUri.startsWith('data:')) return sourceUri;
  const blob = await (await fetch(sourceUri)).blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function readImageBase64(uri: string): Promise<string> {
  const data = uri.startsWith('data:') ? uri : await importImage('x', uri);
  return data.slice(data.indexOf('base64,') + 7);
}

export async function deleteImage(_uri: string | undefined): Promise<void> {}

export function rebaseImageUri(uri: string | undefined): string | undefined {
  return uri;
}
