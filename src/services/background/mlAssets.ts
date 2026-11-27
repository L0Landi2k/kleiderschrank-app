import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';

/** Lädt WASM-Laufzeit und Segmentierungsmodell als Base64 (native). */
export async function loadMlAssets(): Promise<{ wasm: string; model: string }> {
  const [wasm, model] = await Promise.all(
    [require('../../../assets/ml/ort.wasm'), require('../../../assets/ml/u2netp.onnx')].map(async (mod) => {
      const asset = await Asset.fromModule(mod).downloadAsync();
      const uri = asset.localUri ?? asset.uri;
      return FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
    }),
  );
  return { wasm, model };
}
