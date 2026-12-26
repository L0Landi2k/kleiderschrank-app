import { t, tp } from '../i18n';
import { cleanMemberName, HOUSEHOLD } from './household';
import { cleanText, OPTION_LETTERS, type PollSlot } from './polls';
import { CATEGORIES, type Category } from './types';

/**
 * Freunde und Gruppen: Outfits schicken und bewerten. Regeln für App **und** Server (server/src/friends.ts).
 *
 * - Freunde verbinden sich per Einladung (7 Tage, einmal gültig) oder Anfrage; beide müssen zustimmen, auch bei Gruppen.
 * - Eine Frage zeigt ein Outfit („Gefällt mir“ oder „Lieber anders“) oder 2–4 zur Wahl (A–D). Sie geht an Freunde,
 *   Gruppen und/oder per Link an Menschen ohne App.
 * - Bewertet wird immer das Outfit, nie die Person (Store-Regel). Kein Daumen runter, sondern „Lieber anders“ mit Tipp.
 * - Alles ist nach 7 Tagen überall gelöscht. Freunde sehen nur, was man ihnen schickt: kein Schrank, kein Tagebuch, keine Preise.
 */

const DAY = 86_400_000;

export const FRIENDS = {
  nameMax: HOUSEHOLD.nameMax,
  inviteTtlMs: 7 * DAY,
  inviteCodeLength: HOUSEHOLD.inviteCodeLength,
  /** Gleichzeitig offene Einladungen je Konto (jede gilt für eine Person). */
  maxOpenInvites: 20,
  maxFriends: 50,
  /** Gruppen, in denen man Mitglied sein kann, und Personen je Gruppe (mit Gründerin). */
  maxGroups: 10,
  maxGroupMembers: 12,
  groupNameMax: 30,
  maxQuestion: 80,
  maxMessage: 140,
  maxOptions: 4,
  maxTitle: 40,
  /** Bilder je Outfit: am Modell liegen Basisbild, Ebenen und Jackensäume übereinander. */
  maxSlots: 16,
  maxImages: 20,
  imageMaxSide: 800,
  maxImageBytes: 900 * 1024,
  maxTotalBytes: 8 * 1024 * 1024,
  ttlDays: 7,
  maxActive: 20,
  maxPerDay: 20,
  answersPerDay: 200,
  /** Antworten über den Link: je Netz und insgesamt je Frage. */
  linkAnswersPerIp: 8,
  linkAnswersMax: 100,
  linkAnswersPerIpHour: 60,
  /** So viele verschiedene Meldungen sperren eine Frage, bis wir sie geprüft haben. */
  reportsToHide: 3,
} as const;

/** Version der „Regeln fürs Teilen“; hochzählen, wenn sich der Inhalt ändert (dann wird neu gefragt). */
export const SHARE_RULES_VERSION = 1;

/** Grund bei „Lieber anders“. */
export const WISHES = ['lighter', 'color', 'casual', 'dressier'] as const;
export type Wish = (typeof WISHES)[number];
export const WISH_LABEL: Record<Wish, string> = {
  lighter: t('Heller'),
  color: t('Andere Farbe'),
  casual: t('Lässiger'),
  dressier: t('Schicker'),
};
/** Dasselbe mitten im Satz („Schuhe: heller“). */
export const WISH_INLINE: Record<Wish, string> = {
  lighter: t('heller'),
  color: t('andere Farbe'),
  casual: t('lässiger'),
  dressier: t('schicker'),
};
export const isWish = (v: unknown): v is Wish => WISHES.includes(v as Wish);

/** Teil im Tipp („Schuhe: heller“), ohne Artikel. */
export const PART_LABEL: Record<Category, string> = {
  tops: t('Oberteil'),
  bottoms: t('Unterteil'),
  dresses: t('Kleid'),
  outerwear: t('Jacke'),
  shoes: t('Schuhe'),
  bags: t('Tasche'),
  jewelry: t('Schmuck'),
  accessories: t('Accessoire'),
};

/** Fertige Fragen zum Antippen. */
export const QUICK_QUESTIONS = [t('Zu schick?'), t('Fürs Büro?'), t('Passen die Schuhe?')] as const;
export const DEFAULT_QUESTION = t('Wie findest du das Outfit?');
export const DEFAULT_CHOICE_QUESTION = t('Welches soll ich anziehen?');
export const QUICK_GROUPS = [t('Familie'), t('Büro'), t('Hochzeit')] as const;

// ── Frage (Outfit) ──────────────────────────────────────────────────────────────

export interface AskPart {
  category: Category;
  /** Nur für die Erstellerin (Tauschen, Heute tragen); Freunde bekommen sie nie. */
  garmentId?: string;
}

/** Wie das Outfit gezeigt wird: freigestellte Teile, neutrales Studio-Modell oder persönliches Modell. */
export const ASK_VIEWS = ['collage', 'model', 'own'] as const;
export type AskView = (typeof ASK_VIEWS)[number];

export interface AskOption {
  title: string;
  parts: AskPart[];
  /** Bilder in Zeichenreihenfolge (Prozent der Fläche). `part` = welches Teil das ist; fehlt beim Modell. */
  slots: (PollSlot & { part?: number })[];
}

export interface AskInput {
  question: string;
  view: AskView;
  /** Seitenverhältnis der Fläche (Breite/Höhe). */
  aspect: number;
  options: AskOption[];
}

export type AskInputError = 'options' | 'empty' | 'slots' | 'images';

const num = (v: unknown, min: number, max: number): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 100) / 100 : null);
const GARMENT_ID = /^[\w-]{1,64}$/;

/** Eingabe prüfen und bereinigen (Server vor dem Speichern). Jedes Bild muss benutzt sein. */
export function validateAsk(raw: unknown, imageCount: number): { ok: true; value: AskInput } | { ok: false; error: AskInputError } {
  const body = (raw ?? {}) as Record<string, unknown>;
  if (imageCount < 1 || imageCount > FRIENDS.maxImages) return { ok: false, error: 'images' };
  if (!Array.isArray(body.options) || body.options.length < 1 || body.options.length > FRIENDS.maxOptions) return { ok: false, error: 'options' };
  const used = new Set<number>();
  const options: AskOption[] = [];
  for (const o of body.options as unknown[]) {
    const opt = (o ?? {}) as Record<string, unknown>;
    if (!Array.isArray(opt.parts) || !Array.isArray(opt.slots) || !opt.parts.length || !opt.slots.length) return { ok: false, error: 'empty' };
    if (opt.slots.length > FRIENDS.maxSlots || opt.parts.length > FRIENDS.maxSlots) return { ok: false, error: 'slots' };
    const parts: AskPart[] = [];
    for (const p of opt.parts as Record<string, unknown>[]) {
      if (!CATEGORIES.includes(p?.category as Category)) return { ok: false, error: 'slots' };
      parts.push({ category: p.category as Category, ...(typeof p.garmentId === 'string' && GARMENT_ID.test(p.garmentId) ? { garmentId: p.garmentId } : {}) });
    }
    const slots: AskOption['slots'] = [];
    for (const s of opt.slots as Record<string, unknown>[]) {
      const img = s?.img;
      if (typeof img !== 'number' || !Number.isInteger(img) || img < 0 || img >= imageCount) return { ok: false, error: 'images' };
      const [left, top, width, height] = [num(s.left, -10, 110), num(s.top, -10, 110), num(s.width, 0, 120), num(s.height, 0, 120)];
      if (left == null || top == null || !width || !height) return { ok: false, error: 'slots' };
      const part = typeof s.part === 'number' && Number.isInteger(s.part) && s.part >= 0 && s.part < parts.length ? s.part : undefined;
      used.add(img);
      slots.push({ img, left, top, width, height, ...(part === undefined ? {} : { part }) });
    }
    options.push({ title: cleanText(opt.title, FRIENDS.maxTitle), parts, slots });
  }
  if (used.size !== imageCount) return { ok: false, error: 'images' };
  return {
    ok: true,
    value: {
      question: cleanText(body.question, FRIENDS.maxQuestion) || (options.length > 1 ? DEFAULT_CHOICE_QUESTION : DEFAULT_QUESTION),
      view: ASK_VIEWS.includes(body.view as AskView) ? (body.view as AskView) : 'collage',
      aspect: num(body.aspect, 0.4, 2) ?? 0.75,
      options,
    },
  };
}

/** So sieht ein Freund das Outfit: ohne Teil-Kennungen. */
export const publicOptions = (options: AskOption[]): AskOption[] => options.map((o) => ({ ...o, parts: o.parts.map(({ category }) => ({ category })) }));

// ── Antwort ─────────────────────────────────────────────────────────────────────

export type Answer =
  | { kind: 'heart'; message?: string }
  | { kind: 'change'; part?: number; wish?: Wish; message?: string }
  | { kind: 'pick'; option: number; message?: string };

/** Antwort prüfen: Herz/„Lieber anders“ nur bei einem Outfit, Wahl nur bei mehreren. null = passt nicht. */
export function cleanAnswer(raw: unknown, options: Pick<AskOption, 'parts'>[]): Answer | null {
  const a = (raw ?? {}) as Record<string, unknown>;
  const message = cleanText(a.message, FRIENDS.maxMessage) || undefined;
  const note = message ? { message } : {};
  if (options.length > 1) {
    return a.kind === 'pick' && typeof a.option === 'number' && Number.isInteger(a.option) && a.option >= 0 && a.option < options.length ? { kind: 'pick', option: a.option, ...note } : null;
  }
  if (a.kind === 'heart') return { kind: 'heart', ...note };
  if (a.kind !== 'change') return null;
  const part = typeof a.part === 'number' && Number.isInteger(a.part) && a.part >= 0 && a.part < options[0].parts.length ? { part: a.part } : {};
  return { kind: 'change', ...part, ...(isWish(a.wish) ? { wish: a.wish } : {}), ...note };
}

/** „Schuhe: heller“, „Schuhe tauschen“, „Heller“ oder leer. */
export function tipText(answer: Answer, parts: AskPart[]): string {
  if (answer.kind !== 'change') return '';
  const part = answer.part !== undefined && parts[answer.part] ? PART_LABEL[parts[answer.part].category] : null;
  if (part && answer.wish) return `${part}: ${WISH_INLINE[answer.wish]}`;
  if (part) return t('{part} tauschen', { part });
  return answer.wish ? WISH_LABEL[answer.wish] : '';
}

export interface AskAnswer {
  id: string;
  /** Konto (null = über den Link). */
  userId: string | null;
  /** null = Link ohne Namen. */
  name: string | null;
  at: number;
  answer: Answer;
}

export type WornState = 'same' | 'changed';

/** Frage, wie die App sie zeigt (eigene mit Teil-Kennungen, fremde ohne). */
export interface Ask {
  id: string;
  from: { userId: string; name: string };
  mine: boolean;
  createdAt: number;
  expiresAt: number;
  question: string;
  view: AskView;
  aspect: number;
  options: AskOption[];
  /** Grundadresse der Bilder; Bild n liegt unter `${images}/${n}`. */
  images: string;
  /** Gruppen, über die ich die Frage sehe (bzw. bei eigenen: an die sie ging). */
  groupIds: string[];
  /** Direkt gefragte Personen (nur bei eigenen). */
  to: { userId: string; name: string }[];
  link: string | null;
  answers: AskAnswer[];
  myAnswer: Answer | null;
  /** Neue Antworten seit dem letzten Öffnen (nur bei eigenen). */
  unread: number;
  seen: boolean;
  worn: WornState | null;
}

export interface Tally {
  hearts: number;
  changes: number;
  picks: number[];
  total: number;
}

export function tally(answers: readonly Pick<AskAnswer, 'answer'>[], optionCount: number): Tally {
  const out: Tally = { hearts: 0, changes: 0, picks: Array.from({ length: optionCount }, () => 0), total: answers.length };
  for (const { answer } of answers) {
    if (answer.kind === 'heart') out.hearts++;
    else if (answer.kind === 'change') out.changes++;
    else if (answer.option < optionCount) out.picks[answer.option]++;
  }
  return out;
}

/** Ergebnis in Worten (Screenreader und Mitteilungen). */
export function tallyText(sum: Tally): string {
  if (!sum.total) return t('Noch keine Antwort');
  if (sum.picks.length > 1) return sum.picks.map((n, i) => `${OPTION_LETTERS[i]} ${n}`).join(' · ');
  return [
    sum.hearts ? tp(sum.hearts, 'ein Herz', '{count} Herzen') : '',
    sum.changes ? tp(sum.changes, 'einmal „Lieber anders“', '{count}-mal „Lieber anders“') : '',
  ]
    .filter(Boolean)
    .join(', ');
}

export const askExpiresAt = (createdAt: number) => createdAt + FRIENDS.ttlDays * DAY;

// ── Menschen und Gruppen ────────────────────────────────────────────────────────

export interface Friend {
  userId: string;
  name: string;
  /** Verbundener Partner aus „Partner & Familie“: gehört automatisch dazu. */
  partner: boolean;
  /** Zuletzt etwas geschickt (ms) oder null. */
  lastAskedAt: number | null;
}

export interface FriendGroup {
  id: string;
  name: string;
  owner: boolean;
  /** Ich bin eingeladen, habe aber noch nicht zugestimmt. */
  invited: boolean;
  invitedBy: string | null;
  members: { userId: string; name: string; pending: boolean; friend: boolean; me: boolean }[];
}

export interface FriendsOverview {
  enabled: boolean;
  /** Push-Nachrichten kann der Server schicken. */
  push?: boolean;
  profile: { name: string; rules: number; blocked?: boolean } | null;
  friends: Friend[];
  requests: { userId: string; name: string; at: number }[];
  /** Offene Einladungen (nur Zahl; Codes kennt nur das Gerät). */
  openInvites: number;
  groups: FriendGroup[];
  asks: Ask[];
  blocked: { userId: string; name: string }[];
}

export const EMPTY_OVERVIEW: FriendsOverview = { enabled: false, profile: null, friends: [], requests: [], openInvites: 0, groups: [], asks: [], blocked: [] };

export const cleanFriendName = cleanMemberName;

export function cleanGroupName(raw: unknown): string | null {
  return cleanText(typeof raw === 'string' ? raw.replace(/[<>]/g, ' ') : '', FRIENDS.groupNameMax) || null;
}

/** Wartet auf meine Antwort (fremde, laufende, unbeantwortete Fragen), neueste zuerst. */
export const openForMe = (asks: readonly Ask[], now = Date.now()): Ask[] =>
  asks.filter((a) => !a.mine && !a.myAnswer && !a.worn && a.expiresAt > now).sort((a, b) => b.createdAt - a.createdAt);

/** Was „Heute“ im Kopf zeigt: erst eine offene Frage, sonst neue Antworten, sonst nichts. */
export type TodayHint = { kind: 'question'; ask: Ask; more: number } | { kind: 'answers'; ask: Ask; count: number } | { kind: 'request'; name: string } | null;

export function todayHint(o: Pick<FriendsOverview, 'asks' | 'requests' | 'groups'>, now = Date.now()): TodayHint {
  const open = openForMe(o.asks, now).filter((a) => !a.seen);
  if (open.length) return { kind: 'question', ask: open[0], more: open.length - 1 };
  const answered = o.asks.filter((a) => a.mine && a.unread > 0 && a.expiresAt > now).sort((a, b) => b.createdAt - a.createdAt)[0];
  if (answered) return { kind: 'answers', ask: answered, count: answered.unread };
  if (o.requests.length) return { kind: 'request', name: o.requests[0].name };
  return null;
}

/** Zahl der Dinge, die auf mich warten (Punkt an der Zeile im Profil). */
export const waitingCount = (o: Pick<FriendsOverview, 'asks' | 'requests' | 'groups'>, now = Date.now()): number =>
  openForMe(o.asks, now).length + o.asks.filter((a) => a.mine && a.unread > 0).length + o.requests.length + o.groups.filter((g) => g.invited).length;

/** „vor 5 Minuten“, „gestern“ – grob, denn mehr braucht es bei 7 Tagen nicht. */
export function agoText(at: number, now = Date.now()): string {
  const min = Math.floor(Math.max(0, now - at) / 60_000);
  if (min < 2) return t('gerade eben');
  if (min < 60) return t('vor {count} Minuten', { count: min });
  const days = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / DAY);
  if (days <= 0) return tp(Math.floor(min / 60), 'vor einer Stunde', 'vor {count} Stunden');
  if (days === 1) return t('gestern');
  if (days < 14) return t('vor {count} Tagen', { count: days });
  return t('vor {count} Wochen', { count: Math.floor(days / 7) });
}

/** „noch 6 Tage“ bzw. „nur noch heute“. */
export function leftText(expiresAt: number, now = Date.now()): string {
  // Gerundet, damit direkt nach dem Schicken „noch 7 Tage“ dasteht und nicht 6.
  const days = Math.round((expiresAt - now) / DAY);
  return expiresAt - now >= DAY ? tp(days, 'noch einen Tag', 'noch {count} Tage') : t('nur noch heute');
}

/** „Lena, Jonas und Mia“; ab dem vierten Namen „Lena, Jonas und 3 weitere“. */
export function namesText(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= 3) return t('{names} und {last}', { names: names.slice(0, -1).join(', '), last: names[names.length - 1] });
  return t('{names} und {count} weitere', { names: names.slice(0, 2).join(', '), count: names.length - 2 });
}

/** Text zum Verschicken des Links. */
export const askShareText = (question: string, url: string): string => [question, t('Sag mir kurz, was du meinst (ohne App, ohne Anmeldung): {url}', { url })].join('\n');
export const inviteShareText = (url: string): string => t('Verbinde dich mit mir in Tuckly, dann können wir uns Outfits schicken: {url}', { url });

/** Farbton einer Person (Kreis mit Anfangsbuchstabe), immer gleich für dieselbe Kennung. */
export const PERSON_TONES = 5;
export function personTone(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % PERSON_TONES;
}
