import { Asset } from 'expo-asset';
import { t } from '@/i18n';

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let out = '';
  const step = 0x8000 * 3; // Vielfaches von 3, damit Teilstücke nahtlos aneinander passen
  for (let i = 0; i < bytes.length; i += step) {
    out += btoa(String.fromCharCode(...bytes.subarray(i, i + step)));
  }
  return out;
}

/** Lädt WASM-Laufzeit und Segmentierungsmodell als Base64 (Web). */
export async function loadMlAssets(): Promise<{ wasm: string; model: string }> {
  const [wasm, model] = await Promise.all(
    [require('../../../assets/ml/ort.wasm'), require('../../../assets/ml/u2netp.onnx')].map(async (mod) => {
      const res = await fetch(Asset.fromModule(mod).uri);
      if (!res.ok) throw new Error(t('ML-Daten konnten nicht geladen werden'));
      return toBase64(await res.arrayBuffer());
    }),
  );
  return { wasm, model };
}
