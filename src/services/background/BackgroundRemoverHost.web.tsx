import { useEffect, useRef } from 'react';

import { attachWorker, handleWorkerMessage } from './remover';
import { WORKER_HTML } from './workerHtml.generated';

/** Web-Variante: derselbe Worker in einem unsichtbaren iframe. */
export function BackgroundRemoverHost() {
  const ref = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === ref.current?.contentWindow && typeof e.data === 'string') handleWorkerMessage(e.data);
    };
    window.addEventListener('message', onMessage);
    attachWorker((message) => ref.current?.contentWindow?.postMessage(message, '*'));
    return () => {
      window.removeEventListener('message', onMessage);
      attachWorker(null);
    };
  }, []);

  return (
    <iframe
      ref={ref}
      srcDoc={WORKER_HTML}
      title="bg-worker"
      aria-hidden
      style={{ position: 'absolute', width: 1, height: 1, opacity: 0, border: 0, pointerEvents: 'none' }}
    />
  );
}
