import { CATEGORIES, type Category, type Garment, type PlannedOutfit, type StylePrefs, type WardrobeType, type WearEntry } from './types';
import { seasonOf, WARDROBE_TYPE_INFO } from './catalog';
import { addDays, idleDays } from './rotation';
import { wardrobeDigest } from './shopCheck';
import { seasonName } from './weather';
import { t as tr, locale } from '../i18n';

/**
 * Stil-Chat: Die Stylistin beantwortet freie Fragen mit dem eigenen Schrank.
 * Hier liegt nur reine Logik (ohne React/Expo): Kurzfassung und Lage für die KI,
 * Aufräumen der Antwort (nur echte, aktive Teile), Startfragen, Verlauf für die API.
 */

/** Modell des Stil-Chats (fest, keine Einstellung). Liegt der Schnitt je Frage über 1,5 Cent: auf Haiku 5.5 umstellen. */
export const STYLE_CHAT_MODEL = 'claude-sonnet-5-5';
/** Höchstlänge einer Antwort (Tokens). Der Server lehnt Stil-Chat-Anfragen mit anderem Modell oder mehr ab. */
export const STYLE_CHAT_MAX_TOKENS = 3000;
/** Darunter gibt es keine Beratung (zu wenig, um Outfits vorzuschlagen). */
export const CHAT_MIN_GARMENTS = 5;
/** So viele Nachrichten gehen höchstens an die KI (Kosten, Cache). */
export const CHAT_HISTORY_MESSAGES = 12;
/** Höchstlänge einer Frage in Zeichen. */
export const CHAT_MAX_INPUT = 500;
/** Gespeicherte Gespräche bzw. Nachrichten je Gespräch. */
export const CHAT_KEEP_CONVERSATIONS = 10;
export const CHAT_KEEP_MESSAGES = 40;
/** Obergrenzen einer Antwort. */
export const CHAT_MAX_PIECES = 6;
export const CHAT_MAX_OUTFITS = 2;
export const CHAT_MAX_GAPS = 3;
export const CHAT_MAX_FOLLOW_UPS = 3;
/** Teile in der Kurzfassung (Tokens kosten Geld; Premium hat bis zu 250 Teile). */
const DIGEST_LIMIT = 200;

export interface ChatOutfit {
  title: string;
  garmentIds: string[];
  why: string;
}

export interface ChatGap {
  item: string;
  why: string;
}

export interface ChatAnswer {
  reply: string;
  /** Einzelne Teile, über die die Antwort spricht (Kacheln). */
  pieces: string[];
  outfits: ChatOutfit[];
  /** Was im Schrank fehlt (nur bei Fragen danach). */
  gaps: ChatGap[];
  /** Vorschläge für die nächste Frage (Chips). */
  followUps: string[];
}

export type ChatMessage =
  | { id: string; at: number; role: 'user'; text: string; failed?: boolean }
  | ({ id: string; at: number; role: 'assistant' } & ChatAnswer);

/** Antwort der KI, wie sie das Schema liefert (snake_case, noch ungeprüft). */
export interface RawAnswer {
  reply: string;
  piece_ids: string[];
  outfits: { title: string; garment_ids: string[]; why: string }[];
  gaps: { item: string; why: string }[];
  follow_ups: string[];
}

type ChatGarment = Pick<Garment, 'id' | 'category' | 'name' | 'archivedAt'>;

/** Mehrere Teile je Kategorie sind nur bei Schmuck und Accessoires sinnvoll. */
const MULTI: Partial<Record<Category, number>> = { jewelry: 2, accessories: 2 };

const clip = (text: string, max: number): string => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
};

/**
 * IDs gehören nie in den sichtbaren Text: bekannte werden durch den Namen ersetzt,
 * unbekannte (erfundene) still entfernt.
 */
function scrubIds(text: string, byId: ReadonlyMap<string, ChatGarment>): string {
  return text
    .replace(/\(?\b(g_[a-z0-9]{6,})\b\)?/gi, (match, id: string) => {
      const g = byId.get(id);
      if (!g) return '';
      // „(g_…)“ hinter dem Namen: einfach weg; sonst durch den Namen ersetzen.
      return match.startsWith('(') ? '' : g.name;
    })
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Teile eines Outfits prüfen: nur aktive, bekannte, jedes einmal; je Kategorie ein Teil
 * (Schmuck/Accessoires bis zwei); Kleid und Hose/Rock schließen sich aus – das zuerst genannte bleibt.
 */
function cleanOutfitIds(ids: readonly string[], byId: ReadonlyMap<string, ChatGarment>): string[] {
  const out: string[] = [];
  const perCategory = new Map<Category, number>();
  for (const id of ids) {
    const g = byId.get(id);
    if (!g || out.includes(id)) continue;
    const n = perCategory.get(g.category) ?? 0;
    if (n >= (MULTI[g.category] ?? 1)) continue;
    if (g.category === 'dresses' && perCategory.get('bottoms')) continue;
    if (g.category === 'bottoms' && perCategory.get('dresses')) continue;
    perCategory.set(g.category, n + 1);
    out.push(id);
  }
  return out;
}

/** Antwort der KI aufräumen: erfundene, aussortierte und doppelte Teile fallen still heraus, Grenzen gelten. */
export function sanitizeAnswer(raw: RawAnswer, garments: readonly ChatGarment[]): ChatAnswer {
  const byId = new Map(garments.filter((g) => !g.archivedAt).map((g) => [g.id, g]));
  const pieces = [...new Set(raw.piece_ids ?? [])].filter((id) => byId.has(id)).slice(0, CHAT_MAX_PIECES);
  const seen = new Set<string>();
  const outfits: ChatOutfit[] = [];
  for (const o of raw.outfits ?? []) {
    const ids = cleanOutfitIds(o.garment_ids ?? [], byId);
    const key = [...ids].sort().join(',');
    if (ids.length < 2 || seen.has(key)) continue;
    seen.add(key);
    outfits.push({
      title: clip(scrubIds(o.title ?? '', byId), 60) || tr('Outfit'),
      garmentIds: ids,
      why: clip(scrubIds(o.why ?? '', byId), 220),
    });
    if (outfits.length >= CHAT_MAX_OUTFITS) break;
  }
  const gaps = (raw.gaps ?? [])
    .map((gap) => ({
      item: clip(gap.item ?? '', 60),
      why: clip(scrubIds(gap.why ?? '', byId), 200),
    }))
    .filter((gap) => gap.item)
    .slice(0, CHAT_MAX_GAPS);
  const followUps = [...new Set((raw.follow_ups ?? []).map((f) => clip(scrubIds(f, byId), 80)).filter(Boolean))].slice(0, CHAT_MAX_FOLLOW_UPS);
  const reply = clip(scrubIds(raw.reply ?? '', byId), 900) || tr('Schau mal, was ich dir zusammengestellt habe.');
  return { reply, pieces, outfits, gaps, followUps };
}

/** Reihenfolge für eine stabile Kurzfassung: Kategorie, Name, ID. */
const CATEGORY_RANK = new Map(CATEGORIES.map((c, i) => [c, i]));
function stableOrder<T extends Pick<Garment, 'id' | 'category' | 'name'>>(garments: readonly T[]): T[] {
  return [...garments].sort(
    (a, b) =>
      (CATEGORY_RANK.get(a.category) ?? 0) - (CATEGORY_RANK.get(b.category) ?? 0) ||
      a.name.localeCompare(b.name, locale()) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/** Wie oft ein Teil in den letzten 90 Tagen getragen wurde. */
function recentWears(wearLog: readonly Pick<WearEntry, 'date' | 'garmentIds'>[], today: string): Map<string, number> {
  const from = addDays(today, -90);
  const count = new Map<string, number>();
  for (const w of wearLog) {
    if (w.date < from || w.date > today) continue;
    for (const id of w.garmentIds) count.set(id, (count.get(id) ?? 0) + 1);
  }
  return count;
}

/**
 * Kurzfassung des Schranks für die Stylistin: Zeilen wie in der Shop-Anprobe (`wardrobeDigest`),
 * dazu Lieblingsteile und lange nicht Getragenes (mit IDs). Gleiche Eingabe = gleicher Text
 * (Grundlage für den Prompt-Cache).
 */
export function chatDigest(garments: readonly Garment[], wearLog: readonly WearEntry[], today: string, prefs?: StylePrefs): string {
  const active = stableOrder(garments.filter((g) => !g.archivedAt));
  const base = wardrobeDigest(active, DIGEST_LIMIT);
  if (!active.length) return base;
  const wears = recentWears(wearLog, today);
  const favorites = active
    .filter((g) => g.favorite || (wears.get(g.id) ?? 0) >= 2)
    .sort((a, b) => (wears.get(b.id) ?? 0) - (wears.get(a.id) ?? 0) || Number(b.favorite) - Number(a.favorite))
    .slice(0, 6);
  // Letztes Tragen aus Teil und Trage-Log (das jüngere zählt).
  const lastLogged = new Map<string, string>();
  for (const w of wearLog) for (const id of w.garmentIds) if (w.date > (lastLogged.get(id) ?? '')) lastLogged.set(id, w.date);
  const idle = active
    .map((g) => {
      const logged = lastLogged.get(g.id);
      const last = logged && logged > (g.lastWornAt ?? '') ? logged : g.lastWornAt;
      return { g, days: idleDays({ ...g, lastWornAt: last }, today) };
    })
    .filter((x) => x.days >= 60)
    .sort((a, b) => b.days - a.days)
    .slice(0, 6);
  const name = (g: Garment) => `${g.name} (${g.id})`;
  return [
    base,
    favorites.length ? `Lieblingsteile: ${favorites.map(name).join(', ')}.` : 'Lieblingsteile: noch keine erkennbar.',
    idle.length ? `Lange nicht getragen: ${idle.map((x) => `${name(x.g)}, ${x.days} Tage`).join('; ')}.` : 'Lange nicht getragen: nichts Auffälliges.',
    ...(prefs ? styleProfileLines(prefs, active) : []),
  ].join('\n');
}

const WEEKDAYS = [tr('Sonntag'), tr('Montag'), tr('Dienstag'), tr('Mittwoch'), tr('Donnerstag'), tr('Freitag'), tr('Samstag')];
const WEEKDAYS_SHORT = [tr('So'), tr('Mo'), tr('Di'), tr('Mi'), tr('Do'), tr('Fr'), tr('Sa')];
const MONTHS = [tr('Januar'), tr('Februar'), tr('März'), tr('April'), tr('Mai'), tr('Juni'), tr('Juli'), tr('August'), tr('September'), tr('Oktober'), tr('November'), tr('Dezember')];

const parseIso = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/** „Mittwoch, 9. Dezember 2026“ */
export function chatLongDate(iso: string): string {
  const d = parseIso(iso);
  return `${WEEKDAYS[d.getDay()]}, ${d.getDate()}. ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** „Morgen“, „Fr 11.“ … für die Planen-Chips. */
export function planDayLabel(iso: string, today: string): string {
  if (iso === addDays(today, 1)) return tr('Morgen');
  if (iso === today) return tr('Heute');
  const d = parseIso(iso);
  return `${WEEKDAYS_SHORT[d.getDay()]} ${d.getDate()}.`;
}

/** Die nächsten Tage zum Planen (ab morgen). */
export function planDays(today: string, count = 7): string[] {
  return Array.from({ length: count }, (_, i) => addDays(today, i + 1));
}

/**
 * Lage für die Stylistin (wechselt täglich, wird nicht gecacht): Datum, Jahreszeit,
 * Schranktyp, Wetter und schon geplante Outfits der nächsten Tage.
 */
export function chatContext(input: {
  today: string;
  wardrobeType?: WardrobeType;
  city?: string;
  forecast?: string;
  planned: readonly PlannedOutfit[];
  /** Teile, die gerade in der Wäsche sind, mit dem Tag, an dem sie wieder da sind. */
  laundry?: readonly { id: string; backOn: string }[];
}): string {
  const lines = [`Heute ist ${chatLongDate(input.today)}, Jahreszeit: ${seasonName(seasonOf(parseIso(input.today)))}.`];
  if (input.wardrobeType) lines.push(`Schrank: ${WARDROBE_TYPE_INFO[input.wardrobeType].label}.`);
  if (input.city && input.forecast) lines.push(`Wetter in ${input.city}: ${input.forecast}.`);
  else if (input.city) lines.push(`Wohnort: ${input.city} (keine aktuelle Vorhersage).`);
  else lines.push('Kein Wetter bekannt.');
  const until = addDays(input.today, 7);
  const upcoming = input.planned.filter((p) => p.date >= input.today && p.date <= until).sort((a, b) => (a.date < b.date ? -1 : 1));
  lines.push(
    upcoming.length
      ? `Schon geplant: ${upcoming.map((p) => `${planDayLabel(p.date, input.today)} ${p.garmentIds.join(', ')}`).join('; ')}.`
      : 'Für die nächsten Tage ist noch nichts geplant.',
  );
  if (input.laundry?.length)
    lines.push(
      `Gerade in der Wäsche (vor dem genannten Tag nicht vorschlagen, außer sie fragt ausdrücklich danach): ${input.laundry
        .map((x) => `${x.id} bis ${planDayLabel(x.backOn, input.today)}`)
        .join('; ')}.`,
    );
  return lines.join('\n');
}

/** Selten getragenes Teil für die Startfrage: kein Schuh/Accessoire, am wenigsten getragen, am längsten liegend. */
function rarelyWorn(garments: readonly Garment[], wearLog: readonly WearEntry[], today: string): Garment | undefined {
  const wears = recentWears(wearLog, today);
  const main: Category[] = ['tops', 'bottoms', 'dresses', 'outerwear'];
  return [...garments]
    .filter((g) => !g.archivedAt && main.includes(g.category))
    .sort(
      (a, b) =>
        (wears.get(a.id) ?? 0) - (wears.get(b.id) ?? 0) || a.wearCount - b.wearCount || idleDays(b, today) - idleDays(a, today) || (a.id < b.id ? -1 : 1),
    )[0];
}

/** Vier Startfragen, an Jahreszeit und Schrank angepasst. */
export function starterQuestions(garments: readonly Garment[], wearLog: readonly WearEntry[], today: string): string[] {
  const season = seasonName(seasonOf(parseIso(today)));
  const rare = rarelyWorn(garments, wearLog, today);
  return [
    tr('Was ziehe ich morgen ins Büro an?'),
    tr('Was fehlt mir für den {season}?', { season }),
    rare ? tr('Womit kombiniere ich „{name}“?', { name: rare.name }) : tr('Welche Teile passen am besten zusammen?'),
    tr('Ich bin zu einer Hochzeit eingeladen'),
  ];
}

/** Assistenten-Antwort kompakt als JSON, wie sie das Schema liefert (für den Verlauf). */
function answerJson(m: ChatAnswer): string {
  return JSON.stringify({
    reply: m.reply,
    piece_ids: m.pieces,
    outfits: m.outfits.map((o) => ({
      title: o.title,
      garment_ids: o.garmentIds,
      why: o.why,
    })),
    gaps: m.gaps,
    follow_ups: m.followUps,
  });
}

/**
 * Verlauf für die API: höchstens die letzten 12 Nachrichten, nicht gesendete Fragen fallen heraus,
 * die erste Nachricht ist immer eine Frage. Antworten gehen als kompaktes JSON zurück
 * (ohne Denkblöcke – die bleiben bewusst draußen).
 */
export function historyForApi(messages: readonly ChatMessage[]): { role: 'user' | 'assistant'; content: string }[] {
  const sent = messages.filter((m) => !(m.role === 'user' && m.failed));
  let recent = sent.slice(-CHAT_HISTORY_MESSAGES);
  while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const m of recent) {
    const content = m.role === 'user' ? m.text.slice(0, CHAT_MAX_INPUT) : answerJson(m);
    const last = out[out.length - 1];
    // Zwei Fragen hintereinander (Antwort fehlt): zusammenfassen, damit sich die Rollen abwechseln.
    if (last && last.role === m.role) last.content = `${last.content}\n\n${content}`;
    else out.push({ role: m.role, content });
  }
  return out;
}

/** Titel eines Gesprächs aus der ersten Frage, an einer Wortgrenze gekürzt. */
export function conversationTitle(first: string): string {
  const t = first.replace(/\s+/g, ' ').trim();
  if (t.length <= 48) return t || tr('Gespräch');
  const cut = t.slice(0, 48);
  const space = cut.lastIndexOf(' ');
  return `${(space > 24 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?–-]+$/, '')}…`;
}

/** Teile eines Outfits, die es noch gibt (gelöscht oder aussortiert = weg). */
export function remainingIds(ids: readonly string[], garments: readonly ChatGarment[]): string[] {
  const active = new Set(garments.filter((g) => !g.archivedAt).map((g) => g.id));
  return ids.filter((id) => active.has(id));
}

/** Nur deutliche Neigungen zählen (Gewichte liegen zwischen −3 und +3). */
const PROFILE_MIN = 0.5;

function strongest(map: Record<string, number>, positive: boolean, n: number): string[] {
  return Object.entries(map)
    .filter(([, w]) => (positive ? w >= PROFILE_MIN : w <= -PROFILE_MIN))
    .sort((a, b) => (positive ? b[1] - a[1] : a[1] - b[1]) || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([k]) => k);
}

/**
 * Gelerntes Stilprofil als Prompt-Zeilen (aus Bewertungen, Getragenem und gespeicherten Outfits).
 * Leer, solange nichts gelernt ist. Nicht übersetzen: geht nur an die KI.
 */
export function styleProfileLines(prefs: StylePrefs, garments: readonly Garment[]): string[] {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const pair = (k: string) => k.split('|').join(' + ');
  const likedTags = strongest(prefs.styleTag, true, 5);
  const dislikedTags = strongest(prefs.styleTag, false, 4);
  const likedPairs = strongest(prefs.colorPair, true, 4).map(pair);
  const dislikedPairs = strongest(prefs.colorPair, false, 4).map(pair);
  const likedItems = strongest(prefs.garment, true, 12)
    .map((id) => byId.get(id))
    .filter((g): g is Garment => !!g)
    .slice(0, 5)
    .map((g) => `${g.name} (${g.id})`);
  const lines = [
    likedTags.length ? `mag Stil: ${likedTags.join(', ')}` : '',
    dislikedTags.length ? `meidet Stil: ${dislikedTags.join(', ')}` : '',
    strongest(prefs.color ?? {}, true, 4).length ? `mag Farben: ${strongest(prefs.color ?? {}, true, 4).join(', ')}` : '',
    strongest(prefs.color ?? {}, false, 3).length ? `meidet Farben: ${strongest(prefs.color ?? {}, false, 3).join(', ')}` : '',
    likedPairs.length ? `mag Farbkombis: ${likedPairs.join(', ')}` : '',
    dislikedPairs.length ? `meidet Farbkombis: ${dislikedPairs.join(', ')}` : '',
    likedItems.length ? `oft gewählt: ${likedItems.join(', ')}` : '',
  ].filter(Boolean);
  if (!lines.length) return [];
  return [`Gelerntes Stilprofil (${prefs.feedbackCount} Signale, dazu ggf. Stil-Quiz): ${lines.join('; ')}.`];
}
