import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { forWardrobe } from '@/domain/gender';
import { newId } from '@/domain/id';
import { suggestOutfits } from '@/domain/outfitEngine';
import { activeGarments } from '@/domain/rotation';
import { safeSourceUrl } from '@/domain/mailImport';
import { expiredShopTryOns } from '@/domain/shopRetention';
import { localVerdict, combinableWith, similarOwned, styleStats, wardrobeDigest, type ShopVerdict } from '@/domain/shopCheck';
import type { ShopProductInfo } from '@/domain/shopProduct';
import { OCCASIONS, type Category, type Garment, type Occasion } from '@/domain/types';
import { t } from '@/i18n';
import { describeAiError } from '@/services/ai/client';
import { checkShopItem, type ShopCheck } from '@/services/ai/shopCheck';
import { removeBackground } from '@/services/background/remover';
import { fieldsFromAnalysis, type GarmentFields } from '@/services/garmentPipeline';
import { getStudioProvider, isStudioAvailable } from '@/services/studio';
import { enqueueFit, studioBase } from '@/services/studio/fit';
import { enqueueStudio } from '@/services/studio/queue';
import { shrinkForUpload } from '@/services/studio/shrink';
import { garmentLabel } from '@/services/studio/tryOn';
import { stylingPlan, stylingPrompt } from '@/domain/styling';
import { deleteImage, importImage, readImageBase64, saveImage } from '@/services/storage/images';
import { kvStorage } from '@/services/storage/kv';
import { canAddGarment, shopPhotosLeft, useAccount } from '@/store/account';
import { isAiConfigured, useSettings } from '@/store/settings';
import { useWardrobe } from '@/store/wardrobe';

/**
 * Shop-Anprobe: Screenshot (oder Produktbild der Browser-Erweiterung) → Claude liest Teil,
 * Shop-Angaben und beurteilt es gegen den eigenen Schrank → Bild-KI zieht es dem eigenen
 * Modell an, kombiniert mit passenden eigenen Teilen. Kosten: ein Claude-Aufruf (ca. 2–3 Cent)
 * und eine Anprobe (ca. 4 Cent, zählt zum Anproben-Kontingent).
 */

export interface ShopFeedback {
  verdict: ShopVerdict;
  /** 1–10 */
  score: number;
  headline: string;
  colors: string;
  style: string;
  /** Ähnliche eigene Teile (KI und lokale Prüfung zusammen). */
  similarIds: string[];
  /** Eigene Teile, die farblich gut dazu passen (lokal gezählt). */
  combinable: number;
}

export type ShopTryOnStatus = 'analyzing' | 'dressing' | 'done' | 'error';

export interface ShopTryOn {
  id: string;
  createdAt: number;
  /** Gespeicherter Screenshot bzw. Produktbild. */
  screenshotUri: string;
  /** Ausschnitt mit dem Teil (Eingabe für die Anprobe). */
  itemUri?: string;
  /** Freigestelltes Teil für Anzeige und Übernahme in den Schrank. */
  imageUri?: string;
  aspect?: number;
  product: ShopProductInfo;
  fields?: GarmentFields;
  feedback?: ShopFeedback;
  /** Eigene Teile, mit denen angezogen wurde. */
  pairedIds: string[];
  /** Vorschlag der KI für die Kombination. */
  aiPairIds?: string[];
  tryOnUri?: string;
  status: ShopTryOnStatus;
  /** Start des laufenden Schritts (Fortschrittsanzeige). */
  startedAt?: number;
  error?: string;
  /** Auf der Merkliste. */
  saved?: boolean;
  /** In den Schrank übernommen (ID des neuen Teils). */
  adoptedId?: string;
}

interface ShopState {
  items: ShopTryOn[];
}

export const useShopTryOns = create<ShopState>()(
  persist(() => ({ items: [] }) as ShopState, {
    name: 'shop-tryon-v1',
    version: 1,
    storage: createJSONStorage(() => kvStorage),
    // Nach einem Neustart laufen keine Aufrufe mehr: Unterbrochenes als Fehler mit „Erneut versuchen“.
    onRehydrateStorage: () => (state) => {
      if (!state) return;
      const items = state.items.map((i) =>
        i.status === 'analyzing' || i.status === 'dressing' ? { ...i, status: 'error' as const, startedAt: undefined, error: t('Unterbrochen. Bitte erneut versuchen.') } : i,
      );
      useShopTryOns.setState({ items });
      // Alte, nicht gemerkte Anproben samt Bildern wegräumen.
      for (const id of expiredShopTryOns(items, Date.now())) removeShopTryOn(id);
    },
  }),
);

export function useShopTryOn(id: string | undefined): ShopTryOn | undefined {
  return useShopTryOns((s) => s.items.find((i) => i.id === id));
}

function patch(id: string, change: Partial<ShopTryOn>): void {
  useShopTryOns.setState((s) => ({ items: s.items.map((i) => (i.id === id ? { ...i, ...change } : i)) }));
}

function get(id: string): ShopTryOn | undefined {
  return useShopTryOns.getState().items.find((i) => i.id === id);
}

/** Shop-Anprobe braucht Claude (Erkennung, Urteil) und die Bild-KI (Anziehen). */
export function isShopTryOnAvailable(): boolean {
  return isAiConfigured() && isStudioAvailable();
}

/** Teile, gegen die geprüft und mit denen kombiniert wird: aktiver Schrank im gewählten Typ. */
function pool(): Garment[] {
  const { garments, profile } = useWardrobe.getState();
  return forWardrobe(activeGarments(garments), profile.wardrobeType);
}

/**
 * Einstieg (App und Browser-Erweiterung): legt eine Anprobe an, Erkennen und Anziehen laufen im
 * Hintergrund. `product`: bereits bekannte Shop-Angaben (haben Vorrang vor der Erkennung).
 */
export async function startShopTryOn(input: { imageUri: string; product?: ShopProductInfo }): Promise<string> {
  const id = newId('s_');
  const ext = /^data:image\/png|\.png($|\?)/i.test(input.imageUri) ? 'png' : 'jpg';
  let screenshotUri: string;
  if (/^https?:/i.test(input.imageUri)) {
    // Bild aus dem Netz (Erweiterung): erst laden, dann wie ein Screenshot behandeln.
    const res = await fetch(input.imageUri);
    if (!res.ok) throw new Error(t('Das Bild konnte nicht geladen werden ({status}).', { status: res.status }));
    screenshotUri = await saveImage(`${id}_shot.${ext}`, await blobToBase64(await res.blob()));
  } else {
    screenshotUri = await importImage(`${id}_shot.${ext}`, input.imageUri);
  }
  const item: ShopTryOn = { id, createdAt: Date.now(), screenshotUri, product: input.product ?? {}, pairedIds: [], status: 'analyzing', startedAt: Date.now() };
  useShopTryOns.setState((s) => ({ items: [item, ...s.items] }));
  void process(id);
  return id;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** Erneut versuchen: macht dort weiter, wo es gescheitert ist. */
export function retryShopTryOn(id: string): void {
  const item = get(id);
  if (!item || item.status === 'analyzing' || item.status === 'dressing') return;
  void process(id);
}

async function process(id: string): Promise<void> {
  try {
    if (!get(id)?.fields) await analyze(id);
    await dress(id);
  } catch (e) {
    patch(id, { status: 'error', startedAt: undefined, error: describeAiError(e) });
  }
}

/** Screenshot verkleinern (lange Handy-Screenshots: längste Seite 1600 px, Text bleibt lesbar). */
async function loadScreenshot(uri: string): Promise<{ base64: string; width: number; height: number }> {
  const context = ImageManipulator.manipulate(uri);
  const probe = await context.renderAsync();
  if (Math.max(probe.width, probe.height) > 1600) context.resize(probe.width >= probe.height ? { width: 1600 } : { height: 1600 });
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  return { base64: result.base64 ?? '', width: result.width, height: result.height };
}

/** Ausschnitt mit dem Teil (etwas Rand), als JPEG-Data-URI. */
async function cropItem(dataUri: string, size: { width: number; height: number }, box: { x0: number; y0: number; x1: number; y1: number }): Promise<string | null> {
  const x0 = Math.max(0, Math.min(box.x0, box.x1) - 0.03);
  const y0 = Math.max(0, Math.min(box.y0, box.y1) - 0.03);
  const x1 = Math.min(1, Math.max(box.x0, box.x1) + 0.03);
  const y1 = Math.min(1, Math.max(box.y0, box.y1) + 0.03);
  if (x1 - x0 < 0.05 || y1 - y0 < 0.03) return null;
  const rect = {
    originX: Math.round(x0 * size.width),
    originY: Math.round(y0 * size.height),
    width: Math.round((x1 - x0) * size.width),
    height: Math.round((y1 - y0) * size.height),
  };
  const context = ImageManipulator.manipulate(dataUri).crop(rect);
  const image = await context.renderAsync();
  const result = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
  return result.base64 ? `data:image/jpeg;base64,${result.base64}` : null;
}

function mergeProduct(known: ShopProductInfo, shop: ShopCheck['shop'], fields: GarmentFields): ShopProductInfo {
  const notes = [...(known.fit?.notes ?? []), ...shop.fit_notes.map((n) => n.trim()).filter(Boolean)];
  return {
    ...known,
    name: known.name || shop.product_name.trim() || fields.name,
    brand: known.brand || fields.brand || shop.shop_name.trim() || undefined,
    price: known.price ?? (shop.price_eur > 0 ? Math.round(shop.price_eur * 100) / 100 : undefined),
    currency: known.currency ?? (shop.price_eur > 0 ? 'EUR' : undefined),
    fit: {
      ...known.fit,
      cut: known.fit?.cut ?? (shop.cut === 'unknown' ? undefined : shop.cut),
      sizeAdvice: known.fit?.sizeAdvice ?? (shop.size_advice === 'unknown' ? undefined : shop.size_advice),
      modelHeightCm: known.fit?.modelHeightCm ?? (shop.model_height_cm >= 140 && shop.model_height_cm <= 215 ? Math.round(shop.model_height_cm) : undefined),
      modelSize: known.fit?.modelSize ?? (shop.model_size.trim() || undefined),
      notes: [...new Set(notes)].slice(0, 4),
    },
  };
}

async function analyze(id: string): Promise<void> {
  const item = get(id);
  if (!item) return;
  patch(id, { status: 'analyzing', startedAt: Date.now(), error: undefined });
  const shot = await loadScreenshot(item.screenshotUri);
  const shotUri = `data:image/jpeg;base64,${shot.base64}`;
  const avatar = useWardrobe.getState().profile.avatarUri;
  const person = avatar ? await shrinkForUpload(avatar, 384).catch(() => undefined) : undefined;
  const owned = pool();
  const check = await checkShopItem({
    screenshot: { base64: shot.base64, mime: 'image/jpeg' },
    person: person && { base64: person.base64, mime: person.mime === 'image/png' ? 'image/png' : 'image/jpeg' },
    digest: wardrobeDigest(owned),
    product: item.product,
    ref: id,
  });
  if (!check.garment.is_garment) throw new Error(t('Auf dem Screenshot wurde kein Kleidungsstück erkannt.'));

  // Ausschnitt fürs Anziehen und Freisteller für die Anzeige.
  const crop = (await cropItem(shotUri, shot, check.garment.bounding_box).catch(() => null)) ?? shotUri;
  const cut = await removeBackground(crop).catch(() => null);
  const cutOk = !!cut && cut.coverage > 0.04 && cut.coverage < 0.95;
  const stamp = Date.now().toString(36);
  const itemUri = await saveImage(`${id}_item${stamp}.jpg`, crop);
  const imageUri = cutOk ? await saveImage(`${id}_cut${stamp}.png`, cut.png) : itemUri;
  const aspect = cutOk ? cut.width / Math.max(1, cut.height) : 3 / 4;

  const fields = fieldsFromAnalysis({ ...check.garment, condition: 'like_new' }, cutOk ? cut : null);
  const candidate = { id, ...fields };
  const combinable = combinableWith(candidate, owned).length;
  const similar = [...new Set([...check.feedback.similar_ids.filter((x) => owned.some((g) => g.id === x)), ...similarOwned(candidate, owned).map((g) => g.id)])].slice(0, 4);
  const verdict = owned.length ? check.feedback.verdict : localVerdict(styleStats(candidate, owned), combinable);
  patch(id, {
    itemUri,
    imageUri,
    aspect,
    fields,
    product: mergeProduct(item.product, check.shop, fields),
    aiPairIds: check.feedback.pair_ids,
    feedback: {
      verdict,
      score: Math.min(10, Math.max(1, Math.round(check.feedback.score))),
      headline: check.feedback.headline.trim(),
      colors: check.feedback.colors.trim(),
      style: check.feedback.style.trim(),
      similarIds: similar,
      combinable,
    },
  });
}

/** Diese Kategorien werden fürs Anziehen ergänzt (Taschen/Schmuck lenken bei der Anprobe ab). */
const DRESS_CATEGORIES: Category[] = ['tops', 'bottoms', 'dresses', 'outerwear', 'shoes'];

/** Kategorien, die sich gegenseitig ausschließen (Kleid statt Oberteil + Hose). */
function conflicts(a: Category, b: Category): boolean {
  if (a === b) return true;
  const body = (c: Category) => c === 'dresses' || c === 'tops' || c === 'bottoms';
  return body(a) && body(b) && (a === 'dresses' || b === 'dresses');
}

/**
 * Eigene Teile zum Kombinieren: erst der Vorschlag der KI (geprüft), sonst bzw. bei
 * „Andere Kombination“ die Outfit-Engine mit dem neuen Teil als Anker.
 */
export function pickPartners(item: Pick<ShopTryOn, 'id' | 'fields' | 'imageUri' | 'aspect' | 'aiPairIds'>, owned: Garment[], seed = 0): string[] {
  const fields = item.fields;
  if (!fields) return [];
  const take = (ids: string[]): string[] => {
    const chosen: Garment[] = [];
    for (const gid of ids) {
      const g = owned.find((x) => x.id === gid);
      if (!g || !DRESS_CATEGORIES.includes(g.category) || conflicts(g.category, fields.category)) continue;
      if (chosen.some((c) => conflicts(c.category, g.category))) continue;
      chosen.push(g);
    }
    return chosen.slice(0, 3).map((g) => g.id);
  };
  if (seed === 0) {
    const fromAi = take(item.aiPairIds ?? []);
    if (fromAi.length) return fromAi;
  }
  const candidate: Garment = { id: item.id, createdAt: Date.now(), imageUri: item.imageUri ?? '', aspect: item.aspect ?? 1, favorite: false, wearCount: 0, ...fields };
  const occasion = (fields.occasions.find((o): o is Occasion => (OCCASIONS as readonly string[]).includes(o)) ?? 'casual') as Occasion;
  const { prefs } = useWardrobe.getState();
  const list = suggestOutfits([...owned, candidate], prefs, { occasion, anchorGarmentId: candidate.id, bagMode: 'none', count: 4, seed: seed + 1 });
  const pick = list[seed % Math.max(1, list.length)];
  return pick ? take(pick.garmentIds.filter((x) => x !== candidate.id)) : [];
}

function tryOnNotes(item: ShopTryOn, index: number): string {
  const f = item.product.fit;
  const fit = [
    f?.cut && `The shop describes the cut as ${f.cut} fit; show it exactly like that on this body (${f.cut === 'oversized' || f.cut === 'loose' ? 'roomy, relaxed drape' : f.cut === 'slim' ? 'close to the body' : 'standard fit'}).`,
    f?.modelHeightCm && f.modelSize ? `In the shop the ${f.modelHeightCm} cm tall model wears size ${f.modelSize}; keep the garment length in proportion to this person's height.` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return [
    `Image ${index} is a crop of an online-shop screenshot. It may show the new item worn by a shop model, together with other clothes, text or buttons. Take ONLY the new item (${item.fields ? garmentLabel(item.fields) : 'clothing item'}) from it; ignore the shop model's face, body, hair, pose and every other piece of clothing and text in that image.`,
    fit,
  ]
    .filter(Boolean)
    .join(' ');
}

async function dress(id: string, partnerIds?: string[]): Promise<void> {
  const item = get(id);
  if (!item?.fields || !item.itemUri) throw new Error(t('Das Teil wurde noch nicht erkannt.'));
  const owned = pool();
  const pairedIds = partnerIds ?? (item.pairedIds.length ? item.pairedIds.filter((x) => owned.some((g) => g.id === x)) : pickPartners(item, owned));
  patch(id, { status: 'dressing', startedAt: Date.now(), error: undefined, pairedIds });
  const partners = pairedIds.map((x) => owned.find((g) => g.id === x)).filter((g): g is Garment => !!g);
  const newItem = { ...(await shrinkForUpload(item.itemUri, 768)), label: `${garmentLabel(item.fields)} – the NEW item from the shop`, category: item.fields.category };
  const own = await Promise.all(partners.map(async (g) => ({ ...(await shrinkForUpload(g.imageUri, 512)), label: garmentLabel(g), category: g.category })));
  const { profile } = useWardrobe.getState();
  const personUri = profile.avatarUri ?? profile.mannequinUri;
  const person = personUri ? await shrinkForUpload(personUri, 768) : await studioBase().load().catch(() => undefined);
  const { dataUri } = await getStudioProvider().tryOn({
    person,
    items: [newItem, ...own],
    wardrobeType: profile.wardrobeType,
    quality: useSettings.getState().studioQuality === 'best' ? 'fast' : 'lite',
    notes: [tryOnNotes(item, person ? 2 : 1), stylingPrompt(stylingPlan([item.fields, ...partners]))].filter(Boolean).join('\n\n'),
    ref: id,
  });
  const uri = await saveImage(`${id}_tryon${Date.now().toString(36)}${dataUri.startsWith('data:image/png') ? '.png' : '.jpg'}`, dataUri);
  const old = get(id)?.tryOnUri;
  if (old && old !== uri) void deleteImage(old);
  patch(id, { status: 'done', startedAt: undefined, tryOnUri: uri });
  void useAccount.getState().refresh();
}

/** „Andere Kombination“: neue eigene Teile dazu, erneut anziehen (verbraucht eine Anprobe). */
export function redressShopTryOn(id: string, seed: number): void {
  const item = get(id);
  if (!item?.fields || item.status === 'analyzing' || item.status === 'dressing') return;
  const ids = pickPartners(item, pool(), seed);
  dress(id, ids).catch((e) => patch(id, { status: 'error', startedAt: undefined, error: describeAiError(e) }));
}

/** Nur das neue Teil anziehen, ohne eigene Teile. */
export function dressAlone(id: string): void {
  const item = get(id);
  if (!item?.fields || item.status === 'analyzing' || item.status === 'dressing') return;
  dress(id, []).catch((e) => patch(id, { status: 'error', startedAt: undefined, error: describeAiError(e) }));
}

export function toggleSaved(id: string): void {
  const item = get(id);
  if (item) patch(id, { saved: !item.saved });
}

/** „Gekauft“: als eigenes Teil in den Schrank übernehmen. Liefert die ID des neuen Teils. */
export async function adoptShopItem(id: string): Promise<string> {
  const item = get(id);
  if (!item?.fields || !item.imageUri) throw new Error(t('Das Teil wurde noch nicht erkannt.'));
  if (item.adoptedId) return item.adoptedId;
  const own = useWardrobe.getState().garments.filter((g) => !g.demo).length;
  const room = canAddGarment(own);
  if (!room.ok) throw new Error(t('Dein Kleiderschrank ist voll ({limit} Teile). Mit einem größeren Abo passen mehr Teile hinein.', { limit: room.limit }));
  const gid = newId('g_');
  const png = /\.png$/i.test(item.imageUri);
  const imageUri = await saveImage(`${gid}${png ? '.png' : '.jpg'}`, await readImageBase64(item.imageUri));
  const originalUri = item.itemUri ? await saveImage(`${gid}_o.jpg`, await readImageBase64(item.itemUri)).catch(() => undefined) : undefined;
  const garment: Garment = {
    id: gid,
    createdAt: Date.now(),
    imageUri,
    originalUri,
    aspect: item.aspect ?? 3 / 4,
    ...item.fields,
    name: item.product.name || item.fields.name,
    brand: item.product.brand || item.fields.brand,
    price: item.product.price,
    estNewPrice: item.product.price ? Math.round(item.product.price) : item.fields.estNewPrice,
    condition: 'like_new',
    sourceUrl: safeSourceUrl(item.product.url),
    favorite: false,
    wearCount: 0,
  };
  useWardrobe.getState().addGarment(garment);
  // Shop-Foto (gebügelt) bzw. direkt ans Studio-Modell anpassen, wie bei selbst fotografierten Teilen.
  if (useSettings.getState().studioAuto && isStudioAvailable() && shopPhotosLeft() > 0) enqueueStudio([gid]);
  else enqueueFit([gid]);
  patch(id, { adoptedId: gid, saved: false });
  void useAccount.getState().refresh();
  return gid;
}

export function removeShopTryOn(id: string): void {
  const item = get(id);
  if (!item) return;
  for (const uri of [item.screenshotUri, item.itemUri, item.imageUri, item.tryOnUri]) void deleteImage(uri);
  useShopTryOns.setState((s) => ({ items: s.items.filter((i) => i.id !== id) }));
}
