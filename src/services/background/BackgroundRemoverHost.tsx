import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { attachWorker, handleWorkerMessage } from './remover';
import { WORKER_HTML } from './workerHtml.generated';

/**
 * Unsichtbare WebView, in der die Bildsegmentierung läuft. Einmal im
 * Root-Layout mounten. Funktioniert in Expo Go, weil nur WebAssembly
 * (kein natives ML-Modul) gebraucht wird.
 */
export function BackgroundRemoverHost() {
  const ref = useRef<WebView<object>>(null);

  useEffect(() => {
    attachWorker((message) => ref.current?.postMessage(message));
    return () => attachWorker(null);
  }, []);

  return (
    <View style={styles.host} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <WebView<object>
        ref={ref}
        source={{ html: WORKER_HTML, baseUrl: 'https://localhost/' }}
        originWhitelist={['*']}
        javaScriptEnabled
        domStorageEnabled
        onMessage={(e: WebViewMessageEvent) => handleWorkerMessage(e.nativeEvent.data)}
        onContentProcessDidTerminate={() => ref.current?.reload()}
        onRenderProcessGone={() => ref.current?.reload()}
        style={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 0, top: 0, width: 2, height: 2, opacity: 0.01, overflow: 'hidden' },
  web: { width: 2, height: 2, backgroundColor: 'transparent' },
});
