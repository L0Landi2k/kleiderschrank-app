import { t } from '@/i18n';

/** Text teilen im Browser: in die Zwischenablage kopieren. */
export async function shareText(message: string): Promise<'shared' | 'copied' | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return null;
    await navigator.clipboard.writeText(message);
    return 'copied';
  } catch {
    return null;
  }
}

export const SHARE_TEXT_LABEL = t('Als Text kopieren');

export const SHARE_TEXT_ICON = 'copy-outline' as const;
