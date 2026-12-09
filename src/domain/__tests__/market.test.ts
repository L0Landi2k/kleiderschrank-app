import { describe, expect, it } from '@jest/globals';

import {
  canDo,
  containsContactInfo,
  discountRefundCents,
  dueTimeout,
  listingLimitError,
  marketDenial,
  marketFeeCents,
  sellerPayoutCents,
} from '../market';
import { matchListing, rankListings, type ListingTraits } from '../marketMatch';
import type { Garment } from '../types';

function g(id: string, over: Partial<Garment>): Garment {
  return {
    id,
    createdAt: 0,
    imageUri: '',
    aspect: 1,
    category: 'tops',
    subcategory: 'T-Shirt',
    name: 'Shirt',
    colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }],
    pattern: 'solid',
    fit: 'regular',
    seasons: ['summer'],
    occasions: ['casual'],
    formality: 2,
    styleTags: ['sportlich'],
    favorite: false,
    wearCount: 0,
    size: 'M',
    ...over,
  };
}

const sporty = [
  g('t1', { name: 'Schwarzes Shirt', colors: [{ name: 'black', hex: '#000000', share: 1 }] }),
  g('b1', { category: 'bottoms', subcategory: 'Jogginghose', name: 'Graue Jogginghose', colors: [{ name: 'grey', hex: '#888888', share: 1 }] }),
  g('b2', { category: 'bottoms', subcategory: 'Jeans', name: 'Jeans', colors: [{ name: 'denim', hex: '#5B7A9E', share: 1 }] }),
  g('s1', { category: 'shoes', subcategory: 'Sneaker', name: 'Sneaker', colors: [{ name: 'white', hex: '#FFFFFF', share: 1 }], size: '39' }),
];

const whiteShirt: ListingTraits = {
  id: 'l1',
  category: 'tops',
  subcategory: 'T-Shirt',
  name: 'Weißes T-Shirt mit blauen Akzenten',
  colors: [{ name: 'white', hex: '#FFFFFF', share: 0.8 }],
  pattern: 'solid',
  styleTags: ['sportlich'],
  formality: 2,
  occasions: ['casual'],
  size: 'M',
};

describe('Gebühren', () => {
  it('nimmt 10 % plus 50 Cent vom Verkäufer', () => {
    expect(marketFeeCents(2500)).toBe(300);
    expect(sellerPayoutCents(2500, 500)).toBe(2700);
    expect(sellerPayoutCents(1000, 0)).toBe(850);
  });
  it('rechnet Nachlass und Erstattung', () => {
    expect(discountRefundCents(2500, 20)).toBe(500);
    // 20 € nach Nachlass: Gebühr 2,50 €, plus Versand 5 €
    expect(sellerPayoutCents(2500, 500, 20)).toBe(2000 + 500 - 250);
  });
});

describe('Zugang', () => {
  it('verlangt ein aktives Abo und sperrt Gesperrte', () => {
    expect(marketDenial({ plan: 'free' })).toBe('subscription');
    expect(marketDenial({ plan: 'plus' })).toBeNull();
    expect(marketDenial({ plan: 'premium', banned: true })).toBe('banned');
  });
  it('begrenzt neue Verkäufer', () => {
    expect(listingLimitError({ completedSales: 0, lostClaims: 0, activeListings: 5, activeValueCents: 0 }, 1000)).toMatch(/5 Inserate/);
    expect(listingLimitError({ completedSales: 0, lostClaims: 0, activeListings: 1, activeValueCents: 14000 }, 2000)).toMatch(/Wert/);
    expect(listingLimitError({ completedSales: 6, lostClaims: 0, activeListings: 30, activeValueCents: 90000 }, 2000)).toBeNull();
    expect(listingLimitError({ completedSales: 6, lostClaims: 2, activeListings: 5, activeValueCents: 0 }, 2000)).not.toBeNull();
  });
});

describe('Fristen', () => {
  const h = 3_600_000;
  it('gibt 72 Stunden nach Zustellung automatisch frei und zahlt 24 Stunden später aus', () => {
    expect(dueTimeout('delivered', 0, 71 * h)).toBeNull();
    expect(dueTimeout('delivered', 0, 72 * h)).toBe('auto_release');
    expect(dueTimeout('released', 0, 24 * h)).toBe('payout');
  });
  it('storniert unversendete Bestellungen nach 5 Tagen', () => {
    expect(dueTimeout('paid', 0, 5 * 24 * h)).toBe('cancel_unshipped');
  });
  it('wertet Schweigen des Verkäufers als Anerkennung', () => {
    expect(dueTimeout('claimed', 0, 48 * h)).toBe('claim_accepted_by_silence');
  });
  it('kennt keine Frist für geprüfte Fälle', () => {
    expect(dueTimeout('disputed', 0, 1e12)).toBeNull();
    expect(dueTimeout('paid_out', 0, 1e12)).toBeNull();
  });
  it('lässt nur die richtige Seite handeln', () => {
    expect(canDo('ship', 'seller', 'paid')).toBe(true);
    expect(canDo('ship', 'buyer', 'paid')).toBe(false);
    expect(canDo('claim', 'buyer', 'released')).toBe(false);
    expect(canDo('claim', 'buyer', 'delivered')).toBe(true);
  });
});

describe('Kontaktdaten im Chat', () => {
  it('erkennt IBAN, E-Mail, Telefon und externe Dienste', () => {
    expect(containsContactInfo('Überweis mir das auf DE89 3704 0044 0532 0130 00')).toBe(true);
    expect(containsContactInfo('schreib mir an anna@example.de')).toBe(true);
    expect(containsContactInfo('Ruf an: 0171 1234567')).toBe(true);
    expect(containsContactInfo('Lieber per PayPal?')).toBe(true);
    expect(containsContactInfo('Kannst du es morgen verschicken? Größe M passt.')).toBe(false);
  });
});

describe('Matching', () => {
  it('spielt das weiße Sportshirt einem sportlichen Schrank weit oben aus', () => {
    const m = matchListing(whiteShirt, sporty, { styleTag: {} }, 'women');
    expect(m.eligible).toBe(true);
    expect(m.score).toBeGreaterThan(55);
    expect(m.reasons.join(' ')).toMatch(/Sportlich wie dein Schrank/);
    expect(m.combinableIds.length).toBeGreaterThan(0);
  });
  it('filtert falsche Größen aus', () => {
    expect(matchListing({ ...whiteShirt, size: 'XXL' }, sporty, { styleTag: {} }).eligible).toBe(false);
  });
  it('sortiert passende Inserate vor unpassende', () => {
    const elegant: ListingTraits = { ...whiteShirt, id: 'l2', name: 'Seidenbluse', subcategory: 'Bluse', styleTags: ['elegant'], formality: 5, colors: [{ name: 'red', hex: '#C00000', share: 1 }] };
    const ranked = rankListings([elegant, whiteShirt], sporty, { styleTag: {} });
    expect(ranked[0].id).toBe('l1');
  });
});
