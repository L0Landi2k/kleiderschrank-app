import { describe, expect, test } from '@jest/globals';

import { fixedTripOccasions, occasionForEvent, pickDayOccasion, tripCalendarDays, type CalendarEventLite } from '../calendarOccasion';
import type { CustomOccasion } from '../types';

function ev(title: string, start: string, end: string, extra: Partial<CalendarEventLite> = {}): CalendarEventLite {
  return { title, start: new Date(start), end: new Date(end), allDay: false, ...extra };
}

const brunch: CustomOccasion = {
  id: 'custom_brunch',
  createdAt: 0,
  label: 'Brunch',
  icon: 'cafe-outline',
  formality: [2, 3],
  includes: ['casual'],
  excludeTerms: [],
  preferTerms: [],
};

describe('occasionForEvent', () => {
  const at = (title: string) => occasionForEvent(ev(title, '2026-12-10T10:00', '2026-12-10T11:00'))?.occasion ?? null;

  test('ordnet deutsche und englische Begriffe zu', () => {
    expect(at('Hochzeit Lena & Tom')).toBe('festive');
    expect(at('Standesamtliche Trauung')).toBe('festive');
    expect(at('Abiball')).toBe('festive');
    expect(at('Vorstellungsgespräch Firma X')).toBe('business');
    expect(at('Job Interview')).toBe('business');
    expect(at('Teammeeting')).toBe('business');
    expect(at('Bürotag')).toBe('business_casual');
    expect(at('Workshop UX')).toBe('business_casual');
    expect(at('Dinner mit Lisa')).toBe('evening');
    expect(at('Oper: La Traviata')).toBe('evening');
    expect(at('Date mit Alex')).toBe('date');
    expect(at('Jahrestag')).toBe('date');
    expect(at('Yoga')).toBe('sporty');
    expect(at('Lauftreff')).toBe('sporty');
    expect(at('Gym')).toBe('sporty');
  });

  test('keine falschen Treffer mitten im Wort', () => {
    expect(at('Fußball schauen')).toBeNull();
    expect(at('Operation Knie')).toBeNull();
    expect(at('Software-Update')).toBeNull();
    expect(at('Zahnarzt')).toBeNull();
    expect(at('')).toBeNull();
  });

  test('alltägliche Termine', () => {
    expect(at('Weihnachtsfeier Firma')).toBe('evening');
    expect(at('Beerdigung Onkel Karl')).toBe('business');
    expect(at('Standesamt Anna')).toBe('festive');
    expect(at('Kommunion Leon')).toBe('festive');
    expect(at('Geschäftsessen Kunde Weber')).toBe('business');
    expect(at('Mitarbeitergespräch')).toBe('business_casual');
    expect(at('Hochzeitstag')).toBe('date');
    expect(at('Kindergeburtstag Mia')).toBe('casual');
    expect(at('Kino mit Sarah')).toBe('casual');
    expect(at('Tennis mit Paul')).toBe('sporty');
    expect(at('Wandern Tegernsee')).toBe('sporty');
    expect(at('Excel Training online')).toBe('business_casual');
  });

  test('Erledigungen rund um einen Anlass zählen nicht', () => {
    for (const title of ['Laufzeit Handyvertrag endet', 'Galaxy S30 abholen', 'Hochzeitsgeschenk kaufen', 'Partyservice anrufen', 'Sportschuhe zurückschicken', 'Konzertkarten kaufen', 'Theaterkarten Vorverkauf', 'Büromaterial bestellen', 'Due date Steuererklärung', 'Home Office', 'Messer schleifen'])
      expect([title, at(title)]).toEqual([title, null]);
  });

  test('Essen und Geburtstage: abends Ausgehen, tagsüber Casual, ganztägig nur ein Merker', () => {
    const when = (title: string, from: string, allDay = false) => occasionForEvent(ev(title, from, '2026-12-13T23:30', { allDay }))?.occasion ?? null;
    expect(when('Essen mit Mama', '2026-12-13T12:30')).toBe('casual');
    expect(when('Essen mit Mama', '2026-12-13T19:00')).toBe('evening');
    expect(when('Geburtstag Lisa', '2026-12-13T19:00')).toBe('evening');
    expect(when('Geburtstag Lisa', '2026-12-13T00:00', true)).toBeNull();
  });

  test('zeigt unbekannte Wörter so, wie sie im Termin stehen', () => {
    expect(occasionForEvent(ev('Firma: Weihnachtsfeier, 18 Uhr', '2026-12-13T18:00', '2026-12-13T23:00'))?.keyword).toBe('Weihnachtsfeier');
  });

  test('eigene Anlässe: das prägende Wort genügt, allgemeine Wörter nicht', () => {
    const own = (label: string, title: string) => occasionForEvent(ev(title, '2026-12-13T10:00', '2026-12-13T12:00'), [{ ...brunch, id: 'custom_x', label }])?.occasion === 'custom_x';
    expect(own('Brunch mit der Familie', 'Brunch mit Anna')).toBe(true);
    expect(own('Brunch mit der Familie', 'Sonntagsbrunch')).toBe(true);
    expect(own('Elternabend Schule', 'Elternabend 3b')).toBe(true);
    expect(own('Brunch mit der Familie', 'Familie Müller anrufen')).toBe(false);
    expect(own('Essen mit Kunden', 'Essen mit Mama')).toBe(false);
    expect(own('Essen mit Kunden', 'Essen mit Kunden aus Köln')).toBe(true);
  });

  test('liefert das Anzeigewort', () => {
    expect(occasionForEvent(ev('Hochzeitsfeier Anna', '2026-12-12T14:00', '2026-12-12T23:00'))).toEqual({ occasion: 'festive', keyword: 'Hochzeit' });
  });

  test('eigene Anlässe gehen vor', () => {
    expect(occasionForEvent(ev('Brunch bei Mama', '2026-12-13T10:00', '2026-12-13T12:00'), [brunch])).toEqual({ occasion: 'custom_brunch', keyword: 'Brunch' });
    const party: CustomOccasion = { ...brunch, id: 'custom_party', label: 'Party im Büro' };
    expect(occasionForEvent(ev('Party', '2026-12-13T19:00', '2026-12-13T23:00'), [party])?.occasion).toBe('custom_party');
  });

  test('überspringt Geburtstage und Absagen', () => {
    expect(occasionForEvent(ev('Geburtstag von Oma – Dinner', '2026-12-10T00:00', '2026-12-11T00:00', { allDay: true }))).toBeNull();
    expect(occasionForEvent(ev('Lena hat Geburtstag', '2026-12-10T00:00', '2026-12-11T00:00'))).toBeNull();
    expect(occasionForEvent(ev('Dinner', '2026-12-10T19:00', '2026-12-10T21:00', { calendarKind: 'birthdays' }))).toBeNull();
    expect(occasionForEvent(ev('Dinner', '2026-12-10T19:00', '2026-12-10T21:00', { declined: true }))).toBeNull();
  });
});

describe('pickDayOccasion', () => {
  const now = new Date('2026-12-10T12:00');

  test('nimmt den formellsten noch kommenden Termin', () => {
    const pick = pickDayOccasion(
      [ev('Yoga', '2026-12-10T07:00', '2026-12-10T08:00'), ev('Dinner', '2026-12-10T19:30', '2026-12-10T22:00'), ev('Workshop', '2026-12-10T14:00', '2026-12-10T16:00')],
      now,
    );
    expect(pick?.occasion).toBe('evening');
    expect(pick?.keyword).toBe('Dinner');
    expect(pick?.start?.getHours()).toBe(19);
  });

  test('vergangene Termine und andere Tage zählen nicht', () => {
    expect(pickDayOccasion([ev('Meeting', '2026-12-10T09:00', '2026-12-10T10:00')], now)).toBeNull();
    expect(pickDayOccasion([ev('Hochzeit', '2026-12-11T14:00', '2026-12-11T23:00')], now)).toBeNull();
  });

  test('Termin über Mitternacht gilt, solange er läuft', () => {
    const late = new Date('2026-12-11T00:30');
    expect(pickDayOccasion([ev('Party', '2026-12-10T22:00', '2026-12-11T02:00')], late)?.occasion).toBe('evening');
    expect(pickDayOccasion([ev('Party', '2026-12-10T22:00', '2026-12-11T02:00')], new Date('2026-12-11T09:00'))).toBeNull();
  });

  test('ganztägig: ohne Uhrzeit', () => {
    const pick = pickDayOccasion([ev('Hochzeit Paul', '2026-12-10T00:00', '2026-12-11T00:00', { allDay: true })], now);
    expect(pick).toEqual({ occasion: 'festive', keyword: 'Hochzeit', start: null });
  });

  test('bei Gleichstand der frühere Termin', () => {
    const pick = pickDayOccasion([ev('Kundentermin', '2026-12-10T16:00', '2026-12-10T17:00'), ev('Meeting', '2026-12-10T13:00', '2026-12-10T14:00')], now);
    expect(pick?.keyword).toBe('Meeting');
  });

  test('gelöschter eigener Anlass: Termin fällt auf eingebaute Begriffe zurück', () => {
    // Ohne „Brunch“ in der Liste (gelöscht) ist „Brunch“ einfach Casual.
    expect(pickDayOccasion([ev('Brunch', '2026-12-10T13:00', '2026-12-10T15:00')], now, [])?.occasion).toBe('casual');
    expect(pickDayOccasion([ev('Brunch', '2026-12-10T13:00', '2026-12-10T15:00')], now, [brunch])?.occasion).toBe('custom_brunch');
  });
});

describe('Freizeit an Werktagen', () => {
  // 10.12.2026 ist ein Donnerstag, 12.12. ein Samstag.
  const events = [ev('Yoga', '2026-12-10T18:00', '2026-12-10T19:00'), ev('Wandern', '2026-12-12T10:00', '2026-12-12T16:00'), ev('Dinner', '2026-12-11T19:00', '2026-12-11T22:00')];
  const dates = ['2026-12-10', '2026-12-11', '2026-12-12'];

  test('bestimmt im Wochenplan nicht den ganzen Arbeitstag', () => {
    expect(fixedTripOccasions(events, dates, [], { wholeDayOnly: true })).toEqual({ '2026-12-11': 'evening', '2026-12-12': 'sporty' });
    expect(pickDayOccasion(events, new Date('2026-12-10T00:00'), [], { wholeDayOnly: true })).toBeNull();
  });
  test('auf „Heute“ (nur ein Vorschlag) und auf Reisen schon', () => {
    expect(pickDayOccasion(events, new Date('2026-12-10T00:00'))?.occasion).toBe('sporty');
    expect(fixedTripOccasions(events, dates)['2026-12-10']).toBe('sporty');
  });
});

describe('Reise: feste Tage', () => {
  const dates = ['2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'];

  test('Hochzeit am Samstag wird Festlich am Samstag', () => {
    const events = [
      ev('Hochzeit Lena', '2026-12-12T14:00', '2026-12-13T02:00'),
      ev('Dinner', '2026-12-12T19:00', '2026-12-12T22:00'),
      ev('Zahnarzt', '2026-12-14T09:00', '2026-12-14T10:00'),
      ev('Geburtstag von Max', '2026-12-13T00:00', '2026-12-14T00:00', { allDay: true }),
    ];
    expect(fixedTripOccasions(events, dates)).toEqual({ '2026-12-12': 'festive' });
    expect(tripCalendarDays(events, dates)).toEqual([{ date: '2026-12-12', occasion: 'festive', keyword: 'Hochzeit' }]);
  });

  test('ganztägige Konferenz über mehrere Tage', () => {
    const events = [ev('Konferenz', '2026-12-11T00:00', '2026-12-13T00:00', { allDay: true })];
    expect(fixedTripOccasions(events, dates)).toEqual({ '2026-12-11': 'business', '2026-12-12': 'business' });
  });

  test('Termine außerhalb der Reise zählen nicht', () => {
    expect(fixedTripOccasions([ev('Hochzeit', '2026-12-20T14:00', '2026-12-20T23:00')], dates)).toEqual({});
  });
});
