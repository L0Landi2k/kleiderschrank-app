/**
 * Zusatzkäufe (reine Logik, App **und** Server): Anproben-Paket, Modell-Wechsel, Abo verschenken.
 *
 * Alles Einmalkäufe im Store (verbrauchbar, über RevenueCat). Der Server bucht beim Webhook
 * (`server/src/extras.ts`): Paket = Extra-Menge am Konto der Käuferin, Geschenk = Gutscheincode, den die
 * Beschenkte unter Profil → Abo → „Code einlösen“ eingibt. Ausgeschaltet, bis `PACKS_ENABLED` bzw.
 * `GIFT_ENABLED` = "1" (oder Konto in `EXTRAS_TESTERS`); die App zeigt Einstiege nur, wenn `/v1/me` sie meldet.
 *
 * Preise in Euro inkl. MwSt. (Deutschland); maßgeblich sind die Store-Preise (Länderpreise: docs/store-release.md).
 */

import { t as tr } from '../i18n';
import type { PlanId, QuotaStatus } from './plans';

// ── Pakete ────────────────────────────────────────────────────────────────────

export type PackId = 'tryOns20' | 'avatarChange';

export interface PackInfo {
  id: PackId;
  /** Produkt-ID in App Store / Play Store / RevenueCat (verbrauchbarer Einmalkauf). */
  productId: string;
  priceEur: number;
  /** Was das Paket gutschreibt (Extra-Anproben bzw. Modell-Wechsel, einmalig, verfallen nicht). */
  grants: { tryOns?: number; avatars?: number };
}

export const PACKS: Record<PackId, PackInfo> = {
  // 20 Anproben ≈ 0,74 € KI-Kosten bei 2,12 € netto: deckt sich auch, wenn alle verbraucht werden.
  tryOns20: { id: 'tryOns20', productId: 'pack_tryons_20', priceEur: 2.99, grants: { tryOns: 20 } },
  // Neues Modell (≈ 0,28 €) plus Neuanpassen der meistgetragenen Teile (≈ 3,20 €, Rest bei Gebrauch) bei 7,09 € netto.
  avatarChange: { id: 'avatarChange', productId: 'pack_avatar_change', priceEur: 9.99, grants: { avatars: 1 } },
};

export function packLabel(id: PackId): string {
  switch (id) {
    case 'tryOns20':
      return tr('20 Extra-Anproben');
    case 'avatarChange':
      return tr('Ein zusätzlicher Modell-Wechsel');
  }
}

export function packDescription(id: PackId): string {
  switch (id) {
    case 'tryOns20':
      return tr('Einmalig, ohne Abo-Wechsel. Verfallen nicht und werden erst genutzt, wenn die Anproben des Monats verbraucht sind.');
    case 'avatarChange':
      return tr('Neues Foto von dir als Modell, auch wenn der Wechsel dieses Jahres schon verbraucht ist. Deine Teile werden neu angepasst.');
  }
}

// ── Abo verschenken ───────────────────────────────────────────────────────────

export type GiftId = 'plus3' | 'plus12' | 'premium12';

export interface GiftInfo {
  id: GiftId;
  productId: string;
  plan: Extract<PlanId, 'plus' | 'premium'>;
  months: number;
  priceEur: number;
}

export const GIFTS: Record<GiftId, GiftInfo> = {
  plus3: { id: 'plus3', productId: 'gift_plus_3m', plan: 'plus', months: 3, priceEur: 19.99 },
  plus12: { id: 'plus12', productId: 'gift_plus_12m', plan: 'plus', months: 12, priceEur: 59.99 },
  premium12: { id: 'premium12', productId: 'gift_premium_12m', plan: 'premium', months: 12, priceEur: 99.99 },
};

export function giftLabel(id: GiftId): string {
  switch (id) {
    case 'plus3':
      return tr('3 Monate Plus');
    case 'plus12':
      return tr('1 Jahr Plus');
    case 'premium12':
      return tr('1 Jahr Premium');
  }
}

/** Gültigkeit eines nicht eingelösten Gutscheins (Tage). */
export const GIFT_CODE_DAYS = 365;

/** Gutscheincodes: „TG“ + 10 Zeichen ohne verwechselbare Zeichen (0/O, 1/I/L), angezeigt als TG-XXXXX-XXXXX. */
export const GIFT_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const GIFT_CODE_BODY = 10;

/** Code aus Zufallsbytes (je Byte ein Zeichen; 256 % 31 ist klein genug, die Verzerrung ist unerheblich). */
export function giftCodeFromBytes(bytes: Uint8Array): string {
  let body = '';
  for (let i = 0; i < GIFT_CODE_BODY; i++) body += GIFT_CODE_ALPHABET[bytes[i] % GIFT_CODE_ALPHABET.length];
  return `TG${body}`;
}

/** Schreibweise egal: Groß/klein, Leerzeichen, Bindestriche. */
export function normalizeGiftCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isGiftCode(normalized: string): boolean {
  if (normalized.length !== 2 + GIFT_CODE_BODY || !normalized.startsWith('TG')) return false;
  return [...normalized.slice(2)].every((c) => GIFT_CODE_ALPHABET.includes(c));
}

/** Anzeige: TG-ABCDE-FGHJK. */
export function formatGiftCode(normalized: string): string {
  return `${normalized.slice(0, 2)}-${normalized.slice(2, 7)}-${normalized.slice(7)}`;
}

/** Ende des geschenkten Abos: ab heute bzw. ab dem Ende eines laufenden Geschenks, je Monat 30,5 Tage (ein Jahr = 366). */
export function giftEndsAt(months: number, now: number, runningGiftEndsAt: number | null = null): number {
  const from = Math.max(now, runningGiftEndsAt ?? 0);
  return from + Math.round(months * 30.5) * 86_400_000;
}

// ── Produkte und Anzeige ──────────────────────────────────────────────────────

export type ExtraProduct = { kind: 'pack'; pack: PackInfo } | { kind: 'gift'; gift: GiftInfo };

/** Zusatzkauf zu einer Store-Produkt-ID (Play-IDs ggf. mit „:…“); null = kein Zusatzkauf (z. B. ein Abo). */
export function productToExtra(productId: string | null | undefined): ExtraProduct | null {
  if (!productId) return null;
  const id = productId.split(':')[0];
  const pack = Object.values(PACKS).find((p) => p.productId === id);
  if (pack) return { kind: 'pack', pack };
  const gift = Object.values(GIFTS).find((g) => g.productId === id);
  return gift ? { kind: 'gift', gift } : null;
}

/** Schalter, wie `/v1/me` sie meldet. */
export interface ExtrasStatus {
  packs: boolean;
  gifts: boolean;
}

/**
 * Welche Pakete die App anbietet: nur mit Abo (Kostenlos bekommt das Abo-Angebot) und erst, wenn die Menge
 * knapp ist. Anproben ab 80 % des Kontingents, Modell-Wechsel, wenn der Wechsel des Jahres verbraucht ist.
 */
export function packsToOffer(input: { enabled: boolean; plan: PlanId; introTrial?: boolean; quotas: readonly Pick<QuotaStatus, 'key' | 'used' | 'limit'>[] }): PackId[] {
  if (!input.enabled || input.plan === 'free' || input.introTrial) return [];
  const q = (key: QuotaStatus['key']) => input.quotas.find((x) => x.key === key);
  const out: PackId[] = [];
  const tryOns = q('tryOns');
  if (tryOns?.limit != null && tryOns.limit > 0 && tryOns.used >= tryOns.limit * 0.8) out.push('tryOns20');
  const avatars = q('avatars');
  if (avatars?.limit != null && avatars.limit > 0 && avatars.used >= avatars.limit) out.push('avatarChange');
  return out;
}
