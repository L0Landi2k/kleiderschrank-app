import { useState } from 'react';

import { t } from '@/i18n';
import { loadDemoWardrobe } from '@/services/demo';

/** Lädt den Demo-Kleiderschrank und meldet den Fortschritt. */
export function useDemoLoader() {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    if (progress) return;
    setError(null);
    setProgress({ done: 0, total: 0 });
    try {
      await loadDemoWardrobe((done, total) => setProgress({ done, total }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('Demo-Kleiderschrank konnte nicht geladen werden.'));
    } finally {
      setProgress(null);
    }
  };

  const label = progress ? (progress.total ? t('Lädt {done} / {total}', { done: progress.done, total: progress.total }) : t('Lädt …')) : t('Demo-Kleiderschrank laden');
  return { loading: !!progress, label, error, load };
}
