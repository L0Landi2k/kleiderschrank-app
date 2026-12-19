import { COLOR_INFO } from '@/domain/catalog';
import type { PairReason } from '@/domain/household';
import { t } from '@/i18n';

/** Begründung, warum zwei Outfits als Paar passen (oder woran es hakt). */
export function pairReasonText(r: PairReason): string {
  switch (r.kind) {
    case 'sharedColor':
      return t('Ihr tragt beide {color}', { color: COLOR_INFO[r.color].label });
    case 'harmony':
      return t('Die Farben harmonieren');
    case 'formality':
      return t('Gleich schick');
    case 'clash':
      return t('Die Farben reiben sich etwas');
    case 'formalityGap':
      return t('Unterschiedlich förmlich');
  }
}
