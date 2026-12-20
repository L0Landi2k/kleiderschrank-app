import { describe, expect, it } from '@jest/globals';

import { acceptConsent, aiReportMailto, CONSENT_VERSION, EMPTY_CONSENT, needsConsent, withdrawConsent } from '../legal';

describe('Einwilligung', () => {
  it('fragt beim ersten Start', () => {
    expect(needsConsent(EMPTY_CONSENT)).toBe(true);
  });

  it('hält Version, Zeitpunkt und Absturzberichte fest', () => {
    const r = acceptConsent(EMPTY_CONSENT, false, 1000);
    expect(r).toEqual({ version: CONSENT_VERSION, acceptedAt: 1000, bodyPhotoAt: null, crashReports: false, usageStats: true });
    expect(acceptConsent(EMPTY_CONSENT, true, 1000, CONSENT_VERSION, false).usageStats).toBe(false);
    expect(needsConsent(r)).toBe(false);
  });

  it('fragt erneut, wenn die Version steigt', () => {
    const r = acceptConsent(EMPTY_CONSENT, true, 1000, 1);
    expect(needsConsent(r, 2)).toBe(true);
  });

  it('Widerruf nimmt auch das Körperfoto zurück', () => {
    const r = withdrawConsent({ ...acceptConsent(EMPTY_CONSENT, true, 1000), bodyPhotoAt: 2000 });
    expect(r.bodyPhotoAt).toBeNull();
    expect(needsConsent(r)).toBe(true);
    expect(r.crashReports).toBe(true);
  });

  it('erneute Zustimmung behält ein erteiltes Körperfoto', () => {
    const r = acceptConsent({ ...EMPTY_CONSENT, version: 1, acceptedAt: 1, bodyPhotoAt: 5 }, true, 10, 2);
    expect(r.bodyPhotoAt).toBe(5);
  });
});

describe('KI-Bild melden', () => {
  it('baut einen Mail-Link mit Art', () => {
    const url = aiReportMailto('try-on', 'Meldung KI-Bild', 'Was stimmt nicht?');
    expect(url.startsWith('mailto:support@tuckly.de?subject=Meldung%20KI-Bild%20(try-on)&body=')).toBe(true);
  });
});
