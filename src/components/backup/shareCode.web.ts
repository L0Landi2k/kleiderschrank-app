import { t } from '@/i18n';

/** Code sichern: im Browser in die Zwischenablage kopieren. */
export const SHARE_CODE_LABEL = t('Code kopieren');

export async function shareCode(code: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(code);
    return true;
  } catch {
    return false;
  }
}
