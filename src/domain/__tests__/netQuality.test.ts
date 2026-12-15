import { describe, expect, it } from '@jest/globals';

import { callCause, callUpKbps, classifyProbe, combineLevel, extraSeconds, transferMs } from '../netQuality';

describe('Verbindungsqualität', () => {
  it('ordnet Proben ein', () => {
    expect(classifyProbe(null)).toBe('offline');
    expect(classifyProbe({ rttMs: 80, upKbps: 20000 })).toBe('good');
    expect(classifyProbe({ rttMs: 80 })).toBe('good');
    expect(classifyProbe({ rttMs: 900, upKbps: 20000 })).toBe('slow');
    expect(classifyProbe({ rttMs: 120, upKbps: 600 })).toBe('slow');
  });

  it('trennt Übertragung und Rechenzeit beim Bilddienst', () => {
    expect(transferMs({ totalMs: 12000, upstreamMs: 9000, sentBytes: 600_000 })).toBe(3000);
    expect(transferMs({ totalMs: 12000, sentBytes: 600_000 })).toBeUndefined();
    expect(callCause({ totalMs: 16000, upstreamMs: 9000, sentBytes: 600_000 })).toBe('network');
    expect(callCause({ totalMs: 31000, upstreamMs: 30000, sentBytes: 600_000 })).toBe('service');
    expect(callCause({ totalMs: 10000, upstreamMs: 9000, sentBytes: 600_000 })).toBe('normal');
    expect(callCause({ totalMs: 40000, sentBytes: 600_000 })).toBe('normal');
  });

  it('schätzt Upload-Rate aus echten Aufrufen nur bei messbarer Dauer', () => {
    expect(callUpKbps({ totalMs: 13000, upstreamMs: 9000, sentBytes: 500_000 })).toBe(1000);
    expect(callUpKbps({ totalMs: 9100, upstreamMs: 9000, sentBytes: 500_000 })).toBeUndefined();
    expect(callUpKbps({ totalMs: 13000, upstreamMs: 9000, sentBytes: 10_000 })).toBeUndefined();
  });

  it('nennt Zusatzsekunden nur bei spürbarer Verzögerung', () => {
    expect(extraSeconds(null)).toBe(0);
    expect(extraSeconds({ rttMs: 60, upKbps: 30000 })).toBe(0);
    expect(extraSeconds({ rttMs: 400, upKbps: 800 })).toBeGreaterThanOrEqual(8);
  });

  it('frischer langsamer Aufruf zählt mehr als eine gute Probe', () => {
    const slow = { totalMs: 20000, upstreamMs: 9000, sentBytes: 600_000, at: 1000 };
    expect(combineLevel('good', slow, 2000)).toBe('slow');
    expect(combineLevel('good', slow, 1000 + 6 * 60_000)).toBe('good');
    expect(combineLevel('offline', undefined, 0)).toBe('offline');
  });
});
