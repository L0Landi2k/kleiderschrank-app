import { afterEach, describe, expect, it } from '@jest/globals';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { language, locale, pickLanguage, pluralCategory, registerCatalog, setLanguage, t, tp } from '../index';

afterEach(() => setLanguage('de'));

describe('i18n', () => {
  it('liefert ohne Katalog den deutschen Text mit Platzhaltern', () => {
    expect(t('Noch {n} Teile', { n: 3 })).toBe('Noch 3 Teile');
    expect(tp(1, '1 Teil', '{count} Teile')).toBe('1 Teil');
    expect(tp(4, '1 Teil', '{count} Teile')).toBe('4 Teile');
  });

  it('übersetzt und fällt auf Englisch, dann Deutsch zurück', () => {
    registerCatalog('en', { Speichern: 'Save', 'Nur deutsch': 'Only English' });
    registerCatalog('fr', { Speichern: 'Enregistrer' });
    setLanguage('fr');
    expect(t('Speichern')).toBe('Enregistrer');
    expect(t('Nur deutsch')).toBe('Only English');
    expect(t('Unbekannt')).toBe('Unbekannt');
  });

  it('nutzt die polnischen Mehrzahlformen', () => {
    registerCatalog('pl', { '1 Teil ‖ {count} Teile': { one: '1 rzecz', few: '{count} rzeczy', many: '{count} rzeczy!' } });
    setLanguage('pl');
    expect(tp(1, '1 Teil', '{count} Teile')).toBe('1 rzecz');
    expect(tp(3, '1 Teil', '{count} Teile')).toBe('3 rzeczy');
    expect(tp(12, '1 Teil', '{count} Teile')).toBe('12 rzeczy!');
    expect(pluralCategory('pl', 22)).toBe('few');
    expect(pluralCategory('fr', 0)).toBe('one');
  });

  it('wählt die erste unterstützte Gerätesprache', () => {
    expect(pickLanguage(['sv-SE', 'pt-BR'])).toBe('pt');
    expect(pickLanguage(['ja-JP'])).toBe('en');
    expect(pickLanguage(['de-AT'])).toBe('de');
    setLanguage('pt', 'pt-BR');
    expect(language()).toBe('pt');
    expect(locale()).toBe('pt-BR');
  });

  it('hat für jeden Schlüssel alle Übersetzungen', () => {
    const root = path.resolve(__dirname, '../../..');
    expect(() => execFileSync('node', [path.join(root, 'tools/i18n/check.mjs')], { stdio: 'pipe' })).not.toThrow();
  });
});
