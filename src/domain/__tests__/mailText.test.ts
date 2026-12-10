import { describe, expect, it } from '@jest/globals';

// Reine Textlogik des Servers (server/src/mailText.ts), läuft ohne Worker.
import { gmailVerification, prepareMail } from '../../../server/src/mailText';

describe('gmailVerification', () => {
  const subject = '(#834201775) Gmail-Weiterleitungsbestätigung - E-Mails von anna@gmail.com empfangen';
  it('erkennt die Bestätigung auch, wenn nur die Kopfzeile „From“ von Google ist', () => {
    // Umschlag-Absender ist eine Bounce-Adresse
    expect(gmailVerification(['bounce+abc=mail.test@bounces.google.com', 'forwarding-noreply@google.com'], subject, '')).toEqual({ code: '834201775' });
    expect(gmailVerification('forwarding-noreply@google.com', subject, '')).toEqual({ code: '834201775' });
    expect(gmailVerification(['forwarding-noreply+x@google.com'], 'Weiterleitung', 'Bestätigungscode: 123456789')).toEqual({ code: '123456789' });
  });
  it('ignoriert andere Absender', () => {
    expect(gmailVerification(['anna@example.com', 'shop@zalando.de'], subject, '')).toBeNull();
    expect(gmailVerification('', subject, '')).toBeNull();
  });
});

describe('prepareMail: Anrede fliegt raus', () => {
  it('entfernt Anreden mit Namen, lässt Artikel stehen', () => {
    const { text } = prepareMail(undefined, 'Hallo Anna Muster,\nLiebe Anna\nSehr geehrte Frau Muster\nHi Anna!\nDanke für deine Bestellung\nHey Dude Wally Sneaker\nStrickpullover\n49,95 €');
    expect(text).not.toMatch(/Anna|Muster/);
    expect(text).toContain('Danke für deine Bestellung');
    expect(text).toContain('Hey Dude Wally Sneaker');
    expect(text).toContain('Strickpullover');
  });
});
