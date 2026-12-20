import { describe, expect, it } from '@jest/globals';

import {
  datesFromText,
  datesFromUrl,
  localityFromAddress,
  looksLikeTrip,
  placeFromText,
  sanitizeTripDraft,
  sanitizeTripPrefill,
  travelSource,
  tripFromJsonLd,
  tripFromPage,
  tripFromShareText,
} from '../tripShare';

const TODAY = '2026-12-20';
const isTravel = (text: string) => !!travelSource(text.match(/https?:\/\/\S+/)?.[0]);

describe('travelSource', () => {
  it('erkennt Reiseanbieter', () => {
    expect(travelSource('https://www.booking.com/Share-AbC123')).toBe('Booking.com');
    expect(travelSource('https://www.airbnb.de/rooms/123')).toBe('Airbnb');
    expect(travelSource('https://abnb.me/xyz')).toBe('Airbnb');
    expect(travelSource('https://www.expedia.de/x')).toBe('Expedia');
    expect(travelSource('https://www.fewo-direkt.de/ferienwohnung/p123')).toBe('Vrbo');
    expect(travelSource('https://www2.hm.com/de_de/productpage.123.html')).toBeUndefined();
    expect(travelSource('kein link')).toBeUndefined();
    expect(travelSource('https://notbooking.com.evil.de/')).toBeUndefined();
  });
});

describe('datesFromUrl', () => {
  it('Booking.com', () => {
    expect(datesFromUrl('https://www.booking.com/hotel/at/sacher.de.html?checkin=2027-01-03&checkout=2027-01-07&group_adults=2')).toEqual({
      start: '2027-01-03',
      end: '2027-01-07',
    });
    expect(
      datesFromUrl(
        'https://www.booking.com/hotel/at/x.html?checkin_year=2027&checkin_month=1&checkin_monthday=3&checkout_year=2027&checkout_month=1&checkout_monthday=7',
      ),
    ).toEqual({
      start: '2027-01-03',
      end: '2027-01-07',
    });
  });
  it('Airbnb, Expedia, Agoda', () => {
    expect(datesFromUrl('https://www.airbnb.de/rooms/1?check_in=2027-05-01&check_out=2027-05-04&guests=2')).toEqual({
      start: '2027-05-01',
      end: '2027-05-04',
    });
    expect(datesFromUrl('https://www.expedia.com/h.Hotel-Information?chkin=1/3/2027&chkout=1/7/2027')).toEqual({
      start: '2027-01-03',
      end: '2027-01-07',
    });
    expect(datesFromUrl('https://www.agoda.com/x.html?checkIn=2027-02-10&los=3')).toEqual({ start: '2027-02-10', end: '2027-02-13' });
  });
  it('ohne Daten oder Unsinn', () => {
    expect(datesFromUrl('https://www.booking.com/hotel/at/x.html')).toEqual({ start: undefined, end: undefined });
    expect(datesFromUrl('https://www.booking.com/x?checkin=2027-02-31')).toEqual({ start: undefined, end: undefined });
  });
});

describe('datesFromText', () => {
  it('Bestätigung mit Check-in/Check-out', () => {
    const text = 'Ihre Buchung ist bestätigt! Hotel Sacher Wien\nCheck-in: Fr., 3. Jan. 2027 (ab 15:00)\nCheck-out: Do., 7. Jan. 2027 (bis 12:00)';
    expect(datesFromText(text, TODAY)).toEqual({ start: '2027-01-03', end: '2027-01-07' });
  });
  it('Englisch und ohne Jahr', () => {
    expect(datesFromText('Check-in Friday, January 3, 2027 · Checkout Tuesday, January 7, 2027', TODAY)).toEqual({
      start: '2027-01-03',
      end: '2027-01-07',
    });
    expect(datesFromText('Wien, 3.–7. Januar · 2 Gäste', TODAY)).toEqual({ start: '2027-01-03', end: '2027-01-07' });
    expect(datesFromText('Anreise 28. Dez., Abreise 2. Jan.', TODAY)).toEqual({ start: '2026-12-28', end: '2027-01-02' });
  });
  it('Punktdaten in Reihenfolge, Vergangenes fällt weg', () => {
    expect(datesFromText('Buchung vom 01.12.2026 für 14.02.2027 bis 16.02.2027', TODAY)).toEqual({ start: '2027-02-14', end: '2027-02-16' });
    expect(datesFromText('3 maisons à louer', TODAY)).toEqual({});
  });
});

describe('tripFromJsonLd', () => {
  it('Hotelbuchung aus der Mail', () => {
    const ld = [
      {
        '@context': 'http://schema.org',
        '@type': 'LodgingReservation',
        reservationNumber: '123',
        reservationFor: {
          '@type': 'LodgingBusiness',
          name: 'Hotel Sacher',
          address: { '@type': 'PostalAddress', addressLocality: 'Wien', addressCountry: 'AT' },
        },
        checkinDate: '2027-01-03T15:00:00+01:00',
        checkoutDate: '2027-01-07T12:00:00+01:00',
      },
    ];
    expect(tripFromJsonLd(ld)).toEqual({
      places: [{ name: 'Wien', country: 'AT', lat: undefined, lon: undefined }],
      start: '2027-01-03',
      end: '2027-01-07',
    });
  });
  it('zwei Hotels = zwei Orte', () => {
    const ld = [
      {
        '@type': 'LodgingReservation',
        reservationFor: { address: { addressLocality: 'Salzburg' } },
        checkinTime: '2027-01-05',
        checkoutTime: '2027-01-08',
      },
      {
        '@type': 'LodgingReservation',
        reservationFor: { address: { addressLocality: 'München' } },
        checkinTime: '2027-01-03',
        checkoutTime: '2027-01-05',
      },
    ];
    const trip = tripFromJsonLd(ld)!;
    expect(trip.places.map((p) => [p.name, p.from])).toEqual([
      ['München', undefined],
      ['Salzburg', '2027-01-05'],
    ]);
    expect([trip.start, trip.end]).toEqual(['2027-01-03', '2027-01-08']);
  });
  it('Hin- und Rückflug', () => {
    const flight = (from: string, fromCode: string, to: string, toCode: string, time: string) => ({
      '@type': 'FlightReservation',
      reservationFor: {
        '@type': 'Flight',
        departureAirport: { name: from, iataCode: fromCode },
        arrivalAirport: { name: to, iataCode: toCode },
        departureTime: time,
      },
    });
    const trip = tripFromJsonLd([
      flight('Düsseldorf International Airport', 'DUS', 'Lisbon Airport (LIS)', 'LIS', '2027-03-01T08:00'),
      flight('Lisbon Airport', 'LIS', 'Düsseldorf', 'DUS', '2027-03-08T18:00'),
    ]);
    expect(trip).toEqual({
      places: [{ name: 'Lisbon', country: undefined, lat: undefined, lon: undefined }],
      start: '2027-03-01',
      end: '2027-03-08',
    });
  });
  it('Hotelseite ohne Buchung', () => {
    const trip = tripFromJsonLd([{ '@type': 'Hotel', name: 'Hotel Sacher', address: 'Philharmoniker Straße 4, 1010 Wien, Österreich' }]);
    expect(trip?.places[0].name).toBe('Wien');
  });
  it('nichts Passendes', () => {
    expect(tripFromJsonLd([{ '@type': 'Order' }])).toBeNull();
  });
});

describe('tripFromPage', () => {
  it('Booking.com-Seite mit Karte und Daten in der Adresse', () => {
    const html = `<html><head><title>Hotel Sacher Wien, Österreich</title>
      <script type="application/ld+json">{"@type":"Hotel","name":"Hotel Sacher","address":{"@type":"PostalAddress","streetAddress":"Philharmoniker Straße 4","addressLocality":"Wien","addressCountry":"Österreich"}}</script>
      </head><body><a data-atlas-latlng="48.2038,16.3696">Karte</a></body></html>`;
    const trip = tripFromPage(
      html,
      'https://www.booking.com/hotel/at/sacher.de.html?checkin=2027-01-03&checkout=2027-01-07',
      'https://www.booking.com/Share-AbC',
    );
    expect(trip).toEqual({
      places: [{ name: 'Wien', country: 'Österreich', lat: 48.2038, lon: 16.3696 }],
      start: '2027-01-03',
      end: '2027-01-07',
      source: 'Booking.com',
    });
  });
  it('Airbnb-Titel', () => {
    const html = `<meta property="og:title" content="Wohnung in Lissabon · ★4,92 · 1 Schlafzimmer">`;
    const trip = tripFromPage(html, 'https://www.airbnb.de/rooms/1?check_in=2027-05-01&check_out=2027-05-04');
    expect(trip.places[0].name).toBe('Lissabon');
    expect(trip.source).toBe('Airbnb');
  });
});

describe('tripFromShareText / looksLikeTrip', () => {
  it('Expedia-Pfad + Text', () => {
    const t = tripFromShareText(
      'Schau mal https://www.expedia.de/Wien-Hotels-Hotel-Sacher.h123.Hotel-Informationen?chkin=03.01.2027&chkout=07.01.2027',
      'https://www.expedia.de/Wien-Hotels-Hotel-Sacher.h123.Hotel-Informationen?chkin=03.01.2027&chkout=07.01.2027',
      TODAY,
    );
    expect(t).toEqual({ places: [{ name: 'Wien' }], start: '2027-01-03', end: '2027-01-07', source: 'Expedia' });
  });
  it('Booking.com-Teilen-Text (echtes Beispiel)', () => {
    const text = 'Schau dir die Unterkunft Mandarin Oriental, Munich auf Booking.com an! https://www.booking.com/Share-PJP1NJ';
    expect(placeFromText(text)).toBe('Munich');
    expect(isTravel(text)).toBe(true);
    expect(tripFromShareText(text, 'https://www.booking.com/Share-PJP1NJ', TODAY)).toEqual({
      places: [{ name: 'Munich' }],
      start: undefined,
      end: undefined,
      source: 'Booking.com',
    });
    expect(placeFromText('Check out Hotel Sacher, Vienna on Booking.com!')).toBe('Vienna');
  });
  it('Ort aus Text', () => {
    expect(placeFromText('Apartamento Alfama, Rua X 3, 1100-053 Lissabon\nCheck-in 15. Feb.')).toBe('Lissabon');
    expect(placeFromText('Hotel Sacher, Philharmoniker Str. 4, 1010 Wien, Österreich')).toBe('Wien');
    expect(placeFromText('Wohnung in Lissabon · ★4,92 · 1 Schlafzimmer')).toBe('Lissabon');
    expect(placeFromText('Adresse: Via Roma 1, Florenz')).toBe('Florenz');
    expect(placeFromText('Check-in 15. Feb. 2027')).toBeUndefined();
  });
  it('erkennt Buchungstexte', () => {
    expect(looksLikeTrip('Deine Buchung: Check-in 3. Jan. 2027, Check-out 7. Jan. 2027', TODAY)).toBe(true);
    expect(looksLikeTrip('Treffen am 3. Januar', TODAY)).toBe(false);
  });
});

describe('sanitize', () => {
  it('Entwurf', () => {
    expect(sanitizeTripDraft({ places: [{ name: '<b>Wien</b>', lat: 48.2, lon: 16.3 }], start: '2027-01-03', end: '2027-01-01' }, TODAY)).toEqual({
      places: [{ name: 'bWien/b', lat: 48.2, lon: 16.3 }],
      start: '2027-01-03',
    });
    expect(sanitizeTripDraft({ places: [], start: '2020-01-01' }, TODAY)).toBeUndefined();
    expect(sanitizeTripDraft({ places: [{ name: 'A' }, { name: 'B' }], start: '2027-01-03', end: '2027-01-07' }, TODAY)?.places).toHaveLength(1);
    expect(sanitizeTripDraft('x', TODAY)).toBeUndefined();
  });
  it('Vorbelegung aus der Adresse', () => {
    const raw = JSON.stringify({
      city: { name: 'Wien', lat: 48.2, lon: 16.37 },
      start: '2027-01-03',
      end: '2027-01-07',
      stops: [
        { city: { name: 'Graz', lat: 47, lon: 15.4 }, from: '2027-01-05' },
        { city: { name: 'X', lat: 1, lon: 1 }, from: '2027-02-01' },
      ],
      source: 'Booking.com',
    });
    expect(sanitizeTripPrefill(raw, TODAY)).toEqual({
      city: { name: 'Wien', lat: 48.2, lon: 16.37 },
      stops: [{ city: { name: 'Graz', lat: 47, lon: 15.4 }, from: '2027-01-05' }],
      start: '2027-01-03',
      end: '2027-01-07',
      source: 'Booking.com',
    });
    expect(sanitizeTripPrefill('{kaputt', TODAY)).toBeUndefined();
    expect(sanitizeTripPrefill(JSON.stringify({ city: { name: 'Wien', lat: 200, lon: 0 } }), TODAY)).toBeUndefined();
    expect(sanitizeTripPrefill(JSON.stringify({ placeHint: 'Hotel Sacher', start: '2027-01-03' }), TODAY)).toEqual({
      placeHint: 'Hotel Sacher',
      start: '2027-01-03',
    });
  });
  it('Adresse → Ort', () => {
    expect(localityFromAddress('Rua Augusta 1, 1100-053 Lisboa, Portugal')).toBe('Lisboa');
  });
});
