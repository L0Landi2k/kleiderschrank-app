import type { UsageKind } from '../../src/domain/costs';
import {
  BODY_ANCHORS_PER_AVATAR,
  SHOP_CHECKS_PER_TRY_ON,
  PER_ITEM_CAPS,
  PLANS,
  STORE_TRIAL_LIMITS,
  featureLabel,
  limitsFor,
  newItemsLimit,
  planHas,
  nextResetAt,
  periodKey,
  quotaPeriod,
  type PlanFeature,
  type QuotaKey,
  type QuotaStatus,
} from '../../src/domain/plans';
import { maxTryOnRedos } from '../../src/domain/tryOnCheck';
import { OCCASION_READS_PER_DAY } from '../../src/domain/occasionRead';
import { TRIP_READS_PER_DAY } from '../../src/domain/tripShare';

import type { User } from './auth';
import { recordForSale } from './rollout';
import { HttpError, json, readJson, type Env } from './http';

/**
 * Kontingente serverseitig durchsetzen. Jeder KI-Aufruf reserviert vorab;
 * scheitert der Aufruf beim Anbieter, wird die Reservierung zurückgegeben.
 */

const QUOTA_MESSAGES: Record<QuotaKey, string> = {
  items: 'Dein Kleiderschrank ist voll. Mit einem größeren Abo passen mehr Teile hinein.',
  newItems: 'Du hast diesen Monat schon sehr viele Teile aufgenommen. Ab dem Monatsersten geht es weiter.',
  shopPhotos: 'Deine kostenlosen Shop-Fotos sind aufgebraucht. Mit Plus bekommt jedes Teil ein Shop-Foto.',
  tryOns: 'Deine Anproben für diesen Zeitraum sind aufgebraucht.',
  avatars: 'Dein Modell-Wechsel für dieses Jahr ist schon verbraucht. Ab dem 1. Januar ist wieder einer frei.',
  styleChat: 'Deine Stil-Fragen für diesen Monat sind aufgebraucht.',
};

/** Meldung je Kontingent; in der kostenlosen Stufe und der Probezeit gelten einmalige Mengen. */
function quotaMessage(key: QuotaKey, user: User): string {
  const limits = limitsFor(user.plan, user.storeTrial);
  const chat = limits.styleChat;
  if (user.plan === 'free') {
    if (key === 'items') return `In der kostenlosen Version ist Platz für ${limits.maxItems} Teile. Mit Plus passt dein ganzer Schrank hinein.`;
    if (key === 'newItems') return 'Du hast in der kostenlosen Version schon sehr viele Teile aufgenommen. Mit Plus geht es weiter.';
    if (key === 'tryOns') return 'Deine Anproben zum Ausprobieren sind aufgebraucht. Mit Plus probierst du jeden Monat neue Outfits an.';
  }
  if (user.storeTrial) {
    if (key === 'shopPhotos') return `In der Probezeit bekommen ${STORE_TRIAL_LIMITS.shopPhotos} Teile ein Shop-Foto. Nach der ersten Zahlung folgt dein ganzer Schrank.`;
    if (key === 'tryOns') return 'Die Anproben der Probezeit sind aufgebraucht. Nach der ersten Zahlung geht es weiter.';
  }
  if (key === 'avatars' && limits.avatars.lifetime) return 'Dein persönliches Modell wurde in der Probezeit schon erzeugt. Nach der ersten Zahlung kannst du es wieder wechseln.';
  if (key === 'newItems' && user.billingPeriod === 'month') return 'Deine neuen Teile für diesen Monat sind aufgenommen. Ab dem Monatsersten geht es weiter, mit dem Jahresabo sofort.';
  if (key === 'styleChat' && chat.lifetime) return `Deine ${chat.count} Stil-Fragen der Probezeit sind aufgebraucht. Nach der ersten Zahlung geht die Beratung weiter.`;
  return QUOTA_MESSAGES[key];
}

export function quotaError(key: QuotaKey, user: User): HttpError {
  // Einstiegs-Probezeit ohne Store: Es folgt keine Zahlung von selbst, also auf das Abo verweisen.
  const message = user.introTrial ? quotaMessage(key, user).replace('Nach der ersten Zahlung', 'Mit einem Abo') : quotaMessage(key, user);
  return new HttpError(402, 'quota_exceeded', message, { quota: key, plan: user.plan });
}

/** Tester laden ihren ganzen Schrank auf einmal hoch: Mengen wie im Jahresabo (Grenze ist der feste Kostenrahmen). */
const itemsPeriod = (user: User) => (user.testerUntil ? 'year' : user.billingPeriod);

/** Konto ohne kostenlose KI (Massen-Anmeldung von einer Adresse) und kein Abo: Die App zeigt daraufhin die Abo-Seite. */
export function trialError(user: User): HttpError {
  return new HttpError(402, 'quota_exceeded', 'Die kostenlosen Funktionen sind für dieses Konto nicht verfügbar. Mit Plus oder Premium geht es weiter, deine Teile bleiben erhalten.', {
    quota: 'trial',
    plan: user.plan,
  });
}

/** Funktion gehört zum Abo: Die App zeigt daraufhin das Abo-Angebot. */
export function featureError(user: User, feature: PlanFeature): HttpError {
  return new HttpError(402, 'quota_exceeded', `${featureLabel(feature)}: Das gibt es mit Plus oder Premium.`, { quota: 'feature', feature, plan: user.plan });
}

/** Funktion der Stufe prüfen (kostenlose Stufe hat keine Abo-Funktionen). */
export function requireFeature(user: User, feature: PlanFeature): void {
  if (!planHas(user.plan, feature)) throw featureError(user, feature);
}

/** KI-Aufrufe, die eine Abo-Funktion voraussetzen. Erkennung, Shop-Foto und Anprobe sind in der kostenlosen Stufe als Kostprobe dabei. */
const KIND_FEATURE: Partial<Record<UsageKind, PlanFeature>> = {
  'garment-fit': 'studio',
  'fit-check': 'studio',
  avatar: 'studio',
  'avatar-back': 'studio',
  'body-anchors': 'studio',
  'shop-check': 'shopTryOn',
  'style-chat': 'styleChat',
  'photo-detect': 'groupPhoto',
  'garment-extract': 'groupPhoto',
  'price-lookup': 'value',
  'mail-import': 'mailImport',
  'trip-read': 'trip',
};

/** Zähler um eins erhöhen, sofern das Limit noch nicht erreicht ist. */
export async function increment(env: Env, userId: string, key: string, period: string, limit: number): Promise<boolean> {
  if (limit <= 0) return false;
  const res = await env.DB.prepare(
    `INSERT INTO counters (user_id, key, period, count) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (user_id, key, period) DO UPDATE SET count = count + 1 WHERE count < ?4`,
  )
    .bind(userId, key, period, limit)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

export async function decrement(env: Env, userId: string, key: string, period: string): Promise<void> {
  await env.DB.prepare('UPDATE counters SET count = count - 1 WHERE user_id = ? AND key = ? AND period = ? AND count > 0')
    .bind(userId, key, period)
    .run();
}

export async function counter(env: Env, userId: string, key: string, period: string): Promise<number> {
  const row = await env.DB.prepare('SELECT count FROM counters WHERE user_id = ? AND key = ? AND period = ?').bind(userId, key, period).first<{ count: number }>();
  return row?.count ?? 0;
}

const periodOf = (lifetime: boolean) => (lifetime ? 'lifetime' : periodKey());
const periodFor = (limit: { lifetime: boolean; yearly?: boolean }) => quotaPeriod(limit);

interface GarmentRow {
  id: string;
  deleted_at: number | null;
  shop: number;
}

export async function activeItems(env: Env, userId: string): Promise<number> {
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM garments WHERE user_id = ? AND deleted_at IS NULL').bind(userId).first<{ n: number }>();
  return row?.n ?? 0;
}

/** Teil kennen oder neu anmelden (prüft Schrankgröße und Neuaufnahmen). */
async function ensureGarment(env: Env, user: User, ref: string | null): Promise<GarmentRow> {
  if (!ref || !/^[\w-]{4,64}$/.test(ref)) throw new HttpError(400, 'invalid_request_error', 'Teil-ID fehlt.');
  const existing = await env.DB.prepare('SELECT id, deleted_at, shop FROM garments WHERE user_id = ? AND id = ?').bind(user.id, ref).first<GarmentRow>();
  const plan = PLANS[user.plan];
  if (existing) {
    if (existing.deleted_at) {
      // Freigegeben, aber in der App doch noch da (z. B. Entwurf während eines Abgleichs): wieder aufnehmen.
      if ((await activeItems(env, user.id)) >= plan.limits.maxItems) throw quotaError('items', user);
      await env.DB.prepare('UPDATE garments SET deleted_at = NULL WHERE user_id = ? AND id = ?').bind(user.id, ref).run();
    }
    return existing;
  }
  if ((await activeItems(env, user.id)) >= plan.limits.maxItems) throw quotaError('items', user);
  if (!(await increment(env, user.id, 'newItems', periodOf(plan.limits.newItems.lifetime), newItemsLimit(plan, itemsPeriod(user))))) {
    throw quotaError('newItems', user);
  }
  await env.DB.prepare('INSERT OR IGNORE INTO garments (user_id, id, created_at) VALUES (?, ?, ?)').bind(user.id, ref, Date.now()).run();
  return { id: ref, deleted_at: null, shop: 0 };
}

type ItemColumn = 'analyses' | 'photos' | 'checks' | 'fits' | 'extracts';

async function bumpItem(env: Env, user: User, ref: string, column: ItemColumn, cap: number): Promise<() => Promise<void>> {
  const res = await env.DB.prepare(`UPDATE garments SET ${column} = ${column} + 1 WHERE user_id = ? AND id = ? AND ${column} < ?`).bind(user.id, ref, cap).run();
  if (!(res.meta.changes ?? 0)) throw new HttpError(429, 'rate_limit_error', 'Für dieses Teil wurde schon sehr oft neu erzeugt.');
  return async () => {
    await env.DB.prepare(`UPDATE garments SET ${column} = ${column} - 1 WHERE user_id = ? AND id = ? AND ${column} > 0`).bind(user.id, ref).run();
  };
}

async function bumpCounter(env: Env, user: User, key: string, quota: QuotaKey, limit: number, spec: boolean | { lifetime: boolean; yearly?: boolean }): Promise<() => Promise<void>> {
  const period = typeof spec === 'boolean' ? periodOf(spec) : periodFor(spec);
  if (!(await increment(env, user.id, key, period, limit))) throw quotaError(quota, user);
  return () => decrement(env, user.id, key, period);
}

/** Einladungsbonus (polls.ts): gutgeschriebene und davon verbrauchte Extra-Anproben, beide einmalig. */
export const BONUS_TRY_ONS = 'bonusTryOns';
export const BONUS_TRY_ONS_USED = 'bonusTryOnsUsed';
/** Gekaufte Modell-Wechsel (extras.ts); hier statt dort definiert, damit quota.ts nicht von extras.ts abhängt. */
export const BONUS_AVATARS = 'bonusAvatars';
export const BONUS_AVATARS_USED = 'bonusAvatarsUsed';

/** Anprobe: erst das reguläre Kontingent, dann Extra-Anproben aus dem Einladungsbonus. */
async function reserveTryOn(env: Env, user: User): Promise<() => Promise<void>> {
  const { count, lifetime } = limitsFor(user.plan, user.storeTrial).tryOns;
  const period = periodOf(lifetime);
  if (await increment(env, user.id, 'tryOns', period, count)) return () => decrement(env, user.id, 'tryOns', period);
  const granted = await counter(env, user.id, BONUS_TRY_ONS, 'lifetime');
  if (granted > 0 && (await increment(env, user.id, BONUS_TRY_ONS_USED, 'lifetime', granted))) {
    return () => decrement(env, user.id, BONUS_TRY_ONS_USED, 'lifetime');
  }
  throw quotaError('tryOns', user);
}

/** Gekaufte Modell-Wechsel (Zusatzkauf, extras.ts): erst das Kontingent der Stufe, dann die gekauften. */
async function reserveAvatar(env: Env, user: User): Promise<() => Promise<void>> {
  const spec = limitsFor(user.plan, user.storeTrial).avatars;
  const period = periodFor(spec);
  if (await increment(env, user.id, 'avatars', period, spec.count)) return () => decrement(env, user.id, 'avatars', period);
  const granted = await bonusGranted(env, user.id, BONUS_AVATARS);
  if (granted > 0 && (await increment(env, user.id, BONUS_AVATARS_USED, 'lifetime', granted))) {
    return () => decrement(env, user.id, BONUS_AVATARS_USED, 'lifetime');
  }
  throw quotaError('avatars', user);
}

const bonusGranted = (env: Env, userId: string, key: string) => counter(env, userId, key, 'lifetime');

async function bonusLeft(env: Env, userId: string, grantedKey: string, usedKey: string): Promise<number> {
  const [granted, used] = await Promise.all([counter(env, userId, grantedKey, 'lifetime'), counter(env, userId, usedKey, 'lifetime')]);
  return Math.max(0, granted - used);
}

/** Extra-Anproben gutschreiben (Einladungsbonus, Anproben-Paket). */
export async function grantBonusTryOns(env: Env, userId: string, n: number): Promise<void> {
  await env.DB.prepare(
    `INSERT INTO counters (user_id, key, period, count) VALUES (?1, ?2, 'lifetime', ?3)
     ON CONFLICT (user_id, key, period) DO UPDATE SET count = count + ?3`,
  )
    .bind(userId, BONUS_TRY_ONS, n)
    .run();
}

/** Kontingent für einen KI-Aufruf reservieren. Liefert eine Funktion zum Zurückgeben. */
export async function reserve(env: Env, user: User, kind: UsageKind, ref: string | null): Promise<() => Promise<void>> {
  if (user.trialExpired) throw trialError(user);
  const feature = KIND_FEATURE[kind];
  if (feature) requireFeature(user, feature);
  const limits = limitsFor(user.plan, user.storeTrial);
  switch (kind) {
    case 'garment-analysis': {
      await ensureGarment(env, user, ref);
      return bumpItem(env, user, ref!, 'analyses', PER_ITEM_CAPS.analyses);
    }
    case 'shop-photo': {
      const garment = await ensureGarment(env, user, ref);
      if (!garment.shop && limits.shopPhotos !== 'all') {
        if (!(await increment(env, user.id, 'shopPhotos', 'lifetime', limits.shopPhotos))) throw quotaError('shopPhotos', user);
      }
      if (!garment.shop) await env.DB.prepare('UPDATE garments SET shop = 1 WHERE user_id = ? AND id = ?').bind(user.id, ref).run();
      return bumpItem(env, user, ref!, 'photos', PER_ITEM_CAPS.shopPhotos);
    }
    case 'studio-check': {
      const garment = await ensureGarment(env, user, ref);
      if (!garment.shop) throw new HttpError(400, 'invalid_request_error', 'Prüfung nur für Shop-Fotos.');
      return bumpItem(env, user, ref!, 'checks', PER_ITEM_CAPS.checks);
    }
    case 'garment-fit': {
      // Gehört zum Teil (wie Erkennung und Shop-Foto), kein eigenes Kontingent – außer in der Probezeit im Store.
      await ensureGarment(env, user, ref);
      if (user.storeTrial && !(await increment(env, user.id, 'trialFits', 'lifetime', STORE_TRIAL_LIMITS.fits))) throw quotaError('shopPhotos', user);
      return bumpItem(env, user, ref!, 'fits', PER_ITEM_CAPS.fits);
    }
    case 'fit-check':
      // Prüfung der Anpassung: gehört zur Anpassung, zählt am Teil mit (Obergrenze `fits`).
      await ensureGarment(env, user, ref);
      return bumpItem(env, user, ref!, 'fits', PER_ITEM_CAPS.fits);
    case 'garment-extract': {
      // Teil aus einem Gruppenfoto lösen: gehört zum Teil (wie die Erkennung), kein eigenes Kontingent.
      await ensureGarment(env, user, ref);
      return bumpItem(env, user, ref!, 'extracts', PER_ITEM_CAPS.extracts);
    }
    case 'photo-detect':
      // Teile auf einem Gruppenfoto finden: höchstens so oft wie neue Teile erlaubt sind.
      return bumpCounter(env, user, 'photoDetects', 'newItems', limits.newItems.count, limits.newItems.lifetime);
    case 'try-on':
      return reserveTryOn(env, user);
    case 'try-on-check':
    case 'try-on-redo': {
      // Prüfung „drüber getragen“ und kostenloser zweiter Versuch: gehören zur Anprobe, eigene Zähler gegen Missbrauch.
      const tryOns = limits.tryOns.count + (await bonusGranted(env, user.id, BONUS_TRY_ONS));
      return kind === 'try-on-check'
        ? bumpCounter(env, user, 'tryOnChecks', 'tryOns', tryOns, limits.tryOns.lifetime)
        : bumpCounter(env, user, 'tryOnRedos', 'tryOns', maxTryOnRedos(tryOns), limits.tryOns.lifetime);
    }
    case 'shop-check':
      // Shop-Anprobe: Prüfen gehört zur Anprobe (die selbst als Anprobe zählt); großzügig, aber begrenzt.
      // Extra-Anproben (Einladung, Anproben-Paket) erlauben entsprechend mehr Prüfungen.
      return bumpCounter(env, user, 'shopChecks', 'tryOns', (limits.tryOns.count + (await bonusLeft(env, user.id, BONUS_TRY_ONS, BONUS_TRY_ONS_USED))) * SHOP_CHECKS_PER_TRY_ON, limits.tryOns.lifetime);
    case 'avatar':
      return reserveAvatar(env, user);
    case 'avatar-back': {
      // Rückansicht gehört zum persönlichen Modell: höchstens zwei je erlaubtem Modell (gekaufte Wechsel zählen mit).
      const extra = await bonusGranted(env, user.id, BONUS_AVATARS);
      return bumpCounter(env, user, 'avatarBacks', 'avatars', (limits.avatars.count + extra + 1) * 2, limits.avatars);
    }
    case 'body-anchors': {
      const extra = await bonusGranted(env, user.id, BONUS_AVATARS);
      return bumpCounter(env, user, 'bodyAnchors', 'avatars', (limits.avatars.count + extra + 1) * BODY_ANCHORS_PER_AVATAR, limits.avatars);
    }
    case 'style-chat':
      return bumpCounter(env, user, 'styleChat', 'styleChat', limits.styleChat.count, limits.styleChat.lifetime);
    case 'trip-read': {
      // Buchungs-Screenshot lesen (Haiku): eigener Tageszähler, kein Kontingent der Anzeige.
      const day = new Date().toISOString().slice(0, 10);
      if (!(await increment(env, user.id, 'tripReads', day, TRIP_READS_PER_DAY))) {
        throw new HttpError(429, 'rate_limit_error', 'Heute wurden schon viele Buchungen gelesen. Morgen geht es weiter, Ort und Daten kannst du auch selbst wählen.');
      }
      return () => decrement(env, user.id, 'tripReads', day);
    }
    case 'occasion-read': {
      // Eigenen Anlass beschreiben (Haiku): für alle Stufen, eigener Tageszähler. Danach übernimmt die Wortliste der App.
      const day = new Date().toISOString().slice(0, 10);
      if (!(await increment(env, user.id, 'occasionReads', day, OCCASION_READS_PER_DAY))) {
        throw new HttpError(429, 'rate_limit_error', 'Heute hast du schon viele Anlässe beschrieben. Morgen geht es weiter.');
      }
      return () => decrement(env, user.id, 'occasionReads', day);
    }
    default:
      throw new HttpError(400, 'invalid_request_error', 'Unbekannte Art des KI-Aufrufs.');
  }
}

/** Zeiträume der Zähler, die `quotaStatus` liest (für die Auswertung über viele Konten). */
export function quotaPeriods(user: User): Record<'newItems' | 'tryOns' | 'avatars' | 'styleChat', string> {
  const l = limitsFor(user.plan, user.storeTrial);
  return { newItems: periodOf(l.newItems.lifetime), tryOns: periodOf(l.tryOns.lifetime), avatars: periodFor(l.avatars), styleChat: periodOf(l.styleChat.lifetime) };
}

/** Zählerstände eines Kontos, aus denen sich die Kontingente ergeben. */
export interface QuotaCounts {
  items: number;
  newItems: number;
  shopPhotos: number;
  tryOns: number;
  avatars: number;
  styleChat: number;
  bonusTryOns: number;
  bonusTryOnsUsed: number;
  bonusAvatars: number;
  bonusAvatarsUsed: number;
}

/** Kontingente aus den Zählerständen (rein; gleiche Rechnung für die App-Anzeige und die Kennzahlen). */
export function quotaList(user: User, c: QuotaCounts): QuotaStatus[] {
  const plan = PLANS[user.plan];
  const l = limitsFor(user.plan, user.storeTrial);
  // Übrige Extra-Anproben erhöhen das Limit (verbrauchte zählen nicht in „used“, das gehört zum Zeitraum).
  const tryOnsLeft = Math.max(0, c.bonusTryOns - c.bonusTryOnsUsed);
  const avatarsLeft = Math.max(0, c.bonusAvatars - c.bonusAvatarsUsed);
  return [
    { key: 'items', used: c.items, limit: l.maxItems, lifetime: true },
    { key: 'newItems', used: c.newItems, limit: newItemsLimit(plan, itemsPeriod(user)), lifetime: l.newItems.lifetime },
    { key: 'shopPhotos', used: c.shopPhotos, limit: l.shopPhotos === 'all' ? null : l.shopPhotos, lifetime: true },
    { key: 'tryOns', used: c.tryOns, limit: l.tryOns.count + tryOnsLeft, lifetime: l.tryOns.lifetime },
    { key: 'avatars', used: c.avatars, limit: l.avatars.count + avatarsLeft, lifetime: l.avatars.lifetime, yearly: l.avatars.yearly },
    { key: 'styleChat', used: c.styleChat, limit: l.styleChat.count, lifetime: l.styleChat.lifetime },
  ];
}

/** Verbrauch und Limits für die Anzeige in der App. */
export async function quotaStatus(env: Env, user: User): Promise<{ quotas: QuotaStatus[]; resetAt: number }> {
  const p = quotaPeriods(user);
  const [items, newItems, shopPhotos, tryOns, avatars, styleChat, bonusTryOns, bonusTryOnsUsed, bonusAvatars, bonusAvatarsUsed] = await Promise.all([
    activeItems(env, user.id),
    counter(env, user.id, 'newItems', p.newItems),
    counter(env, user.id, 'shopPhotos', 'lifetime'),
    counter(env, user.id, 'tryOns', p.tryOns),
    counter(env, user.id, 'avatars', p.avatars),
    counter(env, user.id, 'styleChat', p.styleChat),
    counter(env, user.id, BONUS_TRY_ONS, 'lifetime'),
    counter(env, user.id, BONUS_TRY_ONS_USED, 'lifetime'),
    counter(env, user.id, BONUS_AVATARS, 'lifetime'),
    counter(env, user.id, BONUS_AVATARS_USED, 'lifetime'),
  ]);
  const quotas = quotaList(user, { items, newItems, shopPhotos, tryOns, avatars, styleChat, bonusTryOns, bonusTryOnsUsed, bonusAvatars, bonusAvatarsUsed });
  return { quotas, resetAt: nextResetAt() };
}

/** DELETE /v1/garments/:id – Teil aus dem Schrank entfernt, Platz wird frei. */
export async function deleteGarment(env: Env, user: User, id: string): Promise<Response> {
  await env.DB.prepare('UPDATE garments SET deleted_at = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL').bind(Date.now(), user.id, id).run();
  return json(200, { ok: true });
}

/**
 * POST /v1/garments/sync {ids} – die App meldet ihren aktuellen Schrank.
 * Angemeldete Teile, die es in der App nicht (mehr) gibt (verworfene Entwürfe,
 * gelöschte Teile), geben ihren Platz frei.
 */
export async function syncGarments(request: Request, env: Env, user: User): Promise<Response> {
  const { body } = await readJson<{ ids?: unknown; forSale?: unknown }>(request, 200_000);
  if (!Array.isArray(body.ids) || body.ids.some((id) => typeof id !== 'string')) throw new HttpError(400, 'invalid_request_error', 'ids fehlt.');
  const keep = new Set(body.ids as string[]);
  const { results } = await env.DB.prepare('SELECT id FROM garments WHERE user_id = ? AND deleted_at IS NULL').bind(user.id).all<{ id: string }>();
  const gone = results.filter((r) => !keep.has(r.id)).map((r) => r.id);
  const now = Date.now();
  if (gone.length) {
    await env.DB.batch(gone.map((id) => env.DB.prepare('UPDATE garments SET deleted_at = ? WHERE user_id = ? AND id = ?').bind(now, user.id, id)));
  }
  // Aussortierte, noch nicht verkaufte Teile (für die automatische Freischaltung des Marktplatzes).
  await recordForSale(env, user.id, body.forSale);
  return json(200, { released: gone.length });
}
