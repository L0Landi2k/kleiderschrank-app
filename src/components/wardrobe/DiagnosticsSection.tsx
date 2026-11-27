import { Asset } from 'expo-asset';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Txt } from '@/components/ui';
import { removeBackground } from '@/services/background/remover';
import { DEMO_IMAGES } from '@/services/demo/demoData';
import { readImageBase64 } from '@/services/storage/images';
import { colors, spacing } from '@/theme';

type State = { status: 'idle' | 'running' } | { status: 'ok' | 'error'; text: string };

/**
 * Selbsttest der Freistellung auf diesem Gerät. Hilft bei der Fehlersuche,
 * weil die Segmentierung in einer WebView läuft und vom Gerät abhängt.
 */
export function DiagnosticsSection() {
  const [state, setState] = useState<State>({ status: 'idle' });

  const run = async () => {
    setState({ status: 'running' });
    const started = Date.now();
    try {
      const asset = Asset.fromModule(DEMO_IMAGES.d12);
      await asset.downloadAsync().catch(() => undefined);
      const base64 = await readImageBase64(asset.localUri ?? asset.uri);
      const result = await removeBackground(`data:image/png;base64,${base64}`, { timeoutMs: 120000 });
      const seconds = ((Date.now() - started) / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 });
      setState({ status: 'ok', text: `Freistellung funktioniert (${seconds} s, ${result.width}×${result.height} px).` });
    } catch (error) {
      setState({ status: 'error', text: `Freistellung fehlgeschlagen: ${error instanceof Error ? error.message : String(error)}` });
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      <Txt variant="small" muted>
        Prüft, ob das Freistellen von Kleidungsstücken auf diesem Gerät läuft. Der erste Durchlauf dauert etwas länger.
      </Txt>
      <Button
        testID="diag-cutout"
        variant="secondary"
        small
        icon="cut-outline"
        label="Freistellung testen"
        loading={state.status === 'running'}
        onPress={run}
      />
      {state.status === 'ok' || state.status === 'error' ? (
        <Txt testID="diag-cutout-result" variant="small" style={{ color: state.status === 'ok' ? colors.like : colors.dislike }}>
          {state.text}
        </Txt>
      ) : null}
    </View>
  );
}
