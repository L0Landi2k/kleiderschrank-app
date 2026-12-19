/**
 * Marktplatz: Regeln, Gebühren und Fristen. Einzige Quelle für App und Server
 * (wie `plans.ts`), deshalb ohne weitere Abhängigkeiten. Matching: `marketMatch.ts`. Konzept: Claude-Doc „Marktplatz-Konzept mit Käuferschutz“.
 *
 * Beträge immer in Cent (ganze Zahlen), Zeiten in Millisekunden.
 */

import { t } from '../i18n';
import type { PlanId } from './plans';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const MARKET = {
  /** Unsere Gebühr, vom Verkäufer: 10 % des Verkaufspreises plus 50 Cent. */
  feePercent: 10,
  feeFixedCents: 50,
  /** Preisgrenzen eines Inserats. */
  minPriceCents: 100,
  maxPriceCents: 100_000,
  maxShippingCents: 2_000,
  /** Echte Fotos je Inserat (Vorderseite, Rückseite, Etikett) neben dem Shop-Foto. */
  minPhotos: 3,
  maxPhotos: 8,
  /** Reklamationsfotos. */
  minClaimPhotos: 2,
  maxClaimPhotos: 6,
  /** Neue Verkäufer: Grenzen, bis 5 Verkäufe ohne verlorene Reklamation abgeschlossen sind. */
  newSellerMaxListings: 5,
  newSellerMaxValueCents: 15_000,
  trustedAfterSales: 5,
  /** Ab so vielen erfolglosen Reklamationen in 90 Tagen wird ein Käufer markiert. */
  buyerFlagFailedClaims: 3,
  /** Anproben von Inseraten pro Tag (aus dem normalen Anprobe-Kontingent). */
  tryOnsPerDay: 10,
} as const;

/** Gebühr in Cent für einen Verkaufspreis (ohne Versand). */
export function marketFeeCents(priceCents: number): number {
  if (priceCents <= 0) return 0;
  return Math.round((priceCents * MARKET.feePercent) / 100) + MARKET.feeFixedCents;
}

/** Was der Verkäufer bekommt: Preis (nach Nachlass) + Versand − Gebühr. */
export function sellerPayoutCents(priceCents: number, shippingCents: number, discountPercent = 0): number {
  const price = discountedPriceCents(priceCents, discountPercent);
  return Math.max(0, price + shippingCents - marketFeeCents(price));
}

/** Preis nach Nachlass, auf ganze Cent abgerundet. */
export function discountedPriceCents(priceCents: number, discountPercent: number): number {
  const p = Math.min(100, Math.max(0, discountPercent));
  return Math.floor((priceCents * (100 - p)) / 100);
}

/** Erstattung an den Käufer bei Preisnachlass. */
export function discountRefundCents(priceCents: number, discountPercent: number): number {
  return priceCents - discountedPriceCents(priceCents, discountPercent);
}

export function formatCents(cents: number): string {
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
}

// ── Zugang ──────────────────────────────────────────────────────────────────────

export interface MarketUser {
  /** Gültige Stufe (abgelaufene Abos sind schon `free`). */
  plan: PlanId;
  banned?: boolean;
}

export type MarketDenial = 'subscription' | 'banned';

/** Kaufen und Verkaufen nur mit aktivem Abo; Stöbern und Anprobieren dürfen alle. */
export function marketDenial(user: MarketUser): MarketDenial | null {
  if (user.banned) return 'banned';
  if (user.plan === 'free') return 'subscription';
  return null;
}

export const MARKET_DENIAL_MESSAGE: Record<MarketDenial, string> = {
  subscription: t('Kaufen und Verkaufen geht mit Plus oder Premium. Stöbern und Anprobieren kannst du jederzeit.'),
  banned: t('Dein Konto ist für den Marktplatz gesperrt. Bei Fragen hilft der Support.'),
};

export interface SellerRecord {
  completedSales: number;
  lostClaims: number;
  activeListings: number;
  activeValueCents: number;
}

/** Vertrauensstufe: neue Verkäufer mit Grenzen, danach frei. Liefert eine Fehlermeldung oder null. */
export function listingLimitError(s: SellerRecord, newPriceCents: number): string | null {
  const trusted = s.completedSales - s.lostClaims >= MARKET.trustedAfterSales;
  if (trusted) return null;
  if (s.activeListings >= MARKET.newSellerMaxListings) {
    return t('Neue Verkäufer haben bis zu {maxListings} Inserate gleichzeitig. Nach {trustedAfterSales} Verkäufen fällt die Grenze weg.', {
      maxListings: MARKET.newSellerMaxListings,
      trustedAfterSales: MARKET.trustedAfterSales,
    });
  }
  if (s.activeValueCents + newPriceCents > MARKET.newSellerMaxValueCents) {
    return t('Neue Verkäufer können Teile im Wert von bis zu {maxValue} gleichzeitig anbieten.', {
      maxValue: formatCents(MARKET.newSellerMaxValueCents),
    });
  }
  return null;
}

// ── Bestellungen: Status und Fristen ─────────────────────────────────────────────

export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'shipped',
  'delivered',
  'released',
  'paid_out',
  'cancelled',
  'claimed',
  'disputed',
  'claim_valid',
  'offer_discount',
  'return_requested',
  'return_shipped',
  'refunded',
  'frozen',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending_payment: t('Zahlung läuft'),
  paid: t('Bezahlt, wartet auf Versand'),
  shipped: t('Versendet'),
  delivered: t('Zugestellt, Prüfung läuft'),
  released: t('Abgeschlossen, Auszahlung folgt'),
  paid_out: t('Abgeschlossen'),
  cancelled: t('Storniert'),
  claimed: t('Reklamiert, wartet auf Verkäufer'),
  disputed: t('Reklamation wird geprüft'),
  claim_valid: t('Reklamation berechtigt, Angebot folgt'),
  offer_discount: t('Preisnachlass angeboten'),
  return_requested: t('Rücksendung angefordert'),
  return_shipped: t('Rücksendung unterwegs'),
  refunded: t('Erstattet'),
  frozen: t('Eingefroren (Prüfung)'),
};

/** Endzustände: hier passiert nichts mehr. */
export const FINAL_STATUSES: readonly OrderStatus[] = ['paid_out', 'cancelled', 'refunded'];

/** Was nach Ablauf einer Frist automatisch passiert. */
export type TimeoutAction =
  | 'expire_payment'
  | 'cancel_unshipped'
  | 'assume_delivered'
  | 'auto_release'
  | 'payout'
  | 'claim_accepted_by_silence'
  | 'default_return'
  | 'discount_declined_by_silence'
  | 'return_lapsed'
  | 'return_received_by_silence';

export const ORDER_TIMEOUTS: Partial<Record<OrderStatus, { after: number; action: TimeoutAction }>> = {
  pending_payment: { after: 1 * HOUR, action: 'expire_payment' },
  paid: { after: 5 * DAY, action: 'cancel_unshipped' },
  // Ohne Sendungsverfolgung gilt ein Paket 7 Tage nach Versand als zugestellt.
  shipped: { after: 7 * DAY, action: 'assume_delivered' },
  delivered: { after: 72 * HOUR, action: 'auto_release' },
  released: { after: 24 * HOUR, action: 'payout' },
  claimed: { after: 48 * HOUR, action: 'claim_accepted_by_silence' },
  claim_valid: { after: 48 * HOUR, action: 'default_return' },
  offer_discount: { after: 48 * HOUR, action: 'discount_declined_by_silence' },
  return_requested: { after: 5 * DAY, action: 'return_lapsed' },
  // 7 Tage Laufzeit + 48 Stunden für die Bestätigung des Verkäufers.
  return_shipped: { after: 9 * DAY, action: 'return_received_by_silence' },
};

/** Frist des aktuellen Status (ms) oder null, wenn keine läuft. */
export function orderDeadline(status: OrderStatus, statusAt: number): number | null {
  const t = ORDER_TIMEOUTS[status];
  return t ? statusAt + t.after : null;
}

/** Fällige Automatik für eine Bestellung, sonst null. */
export function dueTimeout(status: OrderStatus, statusAt: number, now: number): TimeoutAction | null {
  const t = ORDER_TIMEOUTS[status];
  return t && now >= statusAt + t.after ? t.action : null;
}

/** Status nach einer Automatik. */
export const TIMEOUT_NEXT: Record<TimeoutAction, OrderStatus> = {
  expire_payment: 'cancelled',
  cancel_unshipped: 'cancelled',
  assume_delivered: 'delivered',
  auto_release: 'released',
  payout: 'paid_out',
  claim_accepted_by_silence: 'claim_valid',
  default_return: 'return_requested',
  discount_declined_by_silence: 'return_requested',
  return_lapsed: 'released',
  return_received_by_silence: 'refunded',
};

/** Wer darf was? Aktionen der Beteiligten und erlaubte Ausgangszustände. */
export const ORDER_ACTIONS = {
  ship: { by: 'seller', from: ['paid'], to: 'shipped' },
  received: { by: 'buyer', from: ['shipped'], to: 'delivered' },
  accept: { by: 'buyer', from: ['shipped', 'delivered'], to: 'released' },
  claim: { by: 'buyer', from: ['shipped', 'delivered'], to: 'claimed' },
  claim_accept: { by: 'seller', from: ['claimed'], to: 'claim_valid' },
  claim_dispute: { by: 'seller', from: ['claimed'], to: 'disputed' },
  offer_discount: { by: 'seller', from: ['claim_valid'], to: 'offer_discount' },
  offer_return: { by: 'seller', from: ['claim_valid'], to: 'return_requested' },
  discount_accept: { by: 'buyer', from: ['offer_discount'], to: 'released' },
  discount_decline: { by: 'buyer', from: ['offer_discount'], to: 'return_requested' },
  return_ship: { by: 'buyer', from: ['return_requested'], to: 'return_shipped' },
  return_received: { by: 'seller', from: ['return_shipped'], to: 'refunded' },
} as const satisfies Record<string, { by: 'buyer' | 'seller'; from: readonly OrderStatus[]; to: OrderStatus }>;
export type OrderAction = keyof typeof ORDER_ACTIONS;

export function canDo(action: OrderAction, role: 'buyer' | 'seller', status: OrderStatus): boolean {
  const a = ORDER_ACTIONS[action];
  return a.by === role && (a.from as readonly OrderStatus[]).includes(status);
}

/** Nachlass-Stufen zum Antippen; frei wählbar zwischen 5 und 90 %. */
export const DISCOUNT_STEPS = [20, 30, 50] as const;
export function isValidDiscount(p: number): boolean {
  return Number.isInteger(p) && p >= 5 && p <= 90;
}

export const CLAIM_REASONS = ['not_arrived', 'damaged', 'not_as_described', 'wrong_item', 'counterfeit'] as const;
export type ClaimReason = (typeof CLAIM_REASONS)[number];
export const CLAIM_REASON_LABEL: Record<ClaimReason, string> = {
  not_arrived: t('Nicht angekommen'),
  damaged: t('Beschädigt angekommen'),
  not_as_described: t('Nicht wie beschrieben'),
  wrong_item: t('Falsches Teil'),
  counterfeit: t('Verdacht auf Fälschung'),
};
/** Bei „nicht angekommen“ gilt die Sendungsverfolgung, Fotos sind nicht nötig. */
export function claimNeedsPhotos(reason: ClaimReason): boolean {
  return reason !== 'not_arrived';
}

// ── Nachrichten: Bezahlen nur in der App ────────────────────────────────────────

const CONTACT_PATTERNS: RegExp[] = [
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}\b/i, // IBAN
  /[\w.+-]+@[\w-]+\.[\w.]{2,}/, // E-Mail
  /(?:\+|00)\d[\d\s/-]{7,}\d|\b0\d{2,4}[\s/-]?\d{5,}\b/, // Telefon
  /\b(?:paypal|pay\s?pal|whats\s?app|telegram|signal|instagram|insta|snapchat|überweis\w*|ueberweis\w*|bar\s?zahl\w*)\b/i,
];

/** Enthält eine Nachricht Kontakt- oder Zahlungsdaten außerhalb der App? */
export function containsContactInfo(text: string): boolean {
  return CONTACT_PATTERNS.some((re) => re.test(text));
}

export const CONTACT_BLOCKED_MESSAGE = t(
  'Kontaktdaten und Zahlungen außerhalb der App sind nicht erlaubt. Nur Käufe in der App sind durch den Käuferschutz abgesichert.',
);
