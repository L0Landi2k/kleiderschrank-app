import { useState } from 'react';

import { ExpandRow } from '@/components/ExpandRow';
import { Notice, RadioRow, Txt } from '@/components/ui';
import { isLanguage, language, LANGUAGE_NAME, LANGUAGES, pickLanguage, t } from '@/i18n';
import { deviceLocales } from '@/i18n/detect';
import { saveLanguageChoice, storedLanguageChoice } from '@/i18n/setup';
import { restartApp } from '@/services/updates/restart';

/** Sprache der App: standardmäßig wie das Gerät, sonst feste Wahl. Wechsel startet die App neu. */
export function LanguageSection() {
  const [choice, setChoice] = useState(storedLanguageChoice);
  const [pending, setPending] = useState(false);
  const current = isLanguage(choice) ? choice : null;
  const device = pickLanguage(deviceLocales());

  const pick = async (next: string) => {
    if (next === choice) return;
    saveLanguageChoice(next);
    setChoice(next);
    // Läuft die gewünschte Sprache schon, ist kein Neustart nötig.
    if ((isLanguage(next) ? next : device) === language()) return;
    if (!(await restartApp())) setPending(true);
  };

  return (
    <ExpandRow testID="profile-language" icon="language-outline" label={t('Sprache')} value={current ? LANGUAGE_NAME[current] : t('Wie das Gerät')}>
      <Txt variant="small" muted>
        {t('Die App startet nach dem Wechsel kurz neu. Antworten der KI kommen ebenfalls in dieser Sprache.')}
      </Txt>
      <RadioRow
        testID="language-device"
        label={t('Wie das Gerät')}
        hint={LANGUAGE_NAME[device]}
        selected={!current}
        onPress={() => void pick('')}
      />
      {LANGUAGES.map((lang) => (
        <RadioRow key={lang} testID={`language-${lang}`} label={LANGUAGE_NAME[lang]} selected={current === lang} onPress={() => void pick(lang)} />
      ))}
      {pending ? <Notice tone="info" text={t('Die neue Sprache gilt ab dem nächsten Start der App.')} /> : null}
    </ExpandRow>
  );
}
