// Warteschlange für Instagram: Format, Prüfung und Auswahl. Ohne Netz und Datenbank, Tests in __tests__/queue.test.ts.

export type PostKind = 'reel' | 'probe-reel' | 'karussell' | 'bild' | 'story';

export interface Post {
  /** Eindeutig und unveränderlich, z. B. "V02-A". Eine bereits gepostete Kennung wird nie noch einmal gepostet. */
  id: string;
  art: PostKind;
  /** Zeitpunkt mit Zeitzone, z. B. "2027-01-05T17:00:00+01:00". */
  zeit: string;
  /** Öffentliche https-Adressen: ein Video/Bild, beim Karussell 2 bis 10 JPEGs. */
  medien: string[];
  text?: string;
  /** Titelbild (JPEG) für Reels. */
  titelbild?: string;
  /** Pflichtangabe: true, sobald Tilly, ein KI-Clip oder ein KI-Bild vorkommt. */
  ki: boolean;
  /** Erst true, wenn Andreas den Beitrag (oder Beiträge dieser Art) freigegeben hat. */
  freigegeben: boolean;
}

export interface Queue {
  pausiert: boolean;
  hoechstensProTag: number;
  beitraege: Post[];
}

const KINDS: PostKind[] = ['reel', 'probe-reel', 'karussell', 'bild', 'story'];
/** Später als so viele Stunden nach der geplanten Zeit wird nicht mehr nachgeholt. */
export const MAX_LATE_HOURS = 12;

const isHttps = (url: unknown) => typeof url === 'string' && /^https:\/\/[!-~]+$/.test(url);

/** Alle Fehler der Datei in Klartext; leer = in Ordnung. */
export function checkQueue(queue: Queue): string[] {
  const errors: string[] = [];
  if (typeof queue.pausiert !== 'boolean') errors.push('pausiert muss true oder false sein');
  if (!Number.isInteger(queue.hoechstensProTag) || queue.hoechstensProTag < 0 || queue.hoechstensProTag > 10)
    errors.push('hoechstensProTag muss zwischen 0 und 10 liegen');
  const seen = new Set<string>();
  for (const p of queue.beitraege) {
    const fail = (text: string) => errors.push(`${p.id}: ${text}`);
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(p.id ?? '')) fail('ungültige Kennung');
    if (seen.has(p.id)) fail('Kennung doppelt');
    seen.add(p.id);
    if (!KINDS.includes(p.art)) fail(`unbekannte Art „${p.art}“`);
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)$/.test(p.zeit ?? '') || Number.isNaN(Date.parse(p.zeit)))
      fail('Zeit braucht Datum, Uhrzeit und Zeitzone');
    const media = Array.isArray(p.medien) ? p.medien : [];
    if (!media.length || !media.every(isHttps)) fail('medien braucht öffentliche https-Adressen');
    if (p.art === 'karussell' ? media.length < 2 || media.length > 10 : media.length !== 1) fail('falsche Zahl an Medien');
    if (p.titelbild !== undefined && !isHttps(p.titelbild)) fail('titelbild braucht eine https-Adresse');
    const text = p.text ?? '';
    if (text.length > 2200) fail('Text länger als 2.200 Zeichen');
    if ((text.match(/#[\p{L}\p{N}_]+/gu) ?? []).length > 30) fail('mehr als 30 Hashtags');
    if (typeof p.ki !== 'boolean') fail('ki muss true oder false sein');
    if (typeof p.freigegeben !== 'boolean') fail('freigegeben muss true oder false sein');
  }
  return errors;
}

/** Beginn des Tages in Deutschland (YYYY-MM-DD), für die Tagesgrenze. */
export const berlinDay = (ms: number) =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).format(ms);

/** Fällige, freigegebene Beiträge, die noch nicht begonnen wurden, älteste zuerst; zu späte getrennt. */
export function duePosts(queue: Queue, started: Set<string>, now: number): { due: Post[]; missed: Post[] } {
  const open = queue.beitraege
    .filter((p) => p.freigegeben && !started.has(p.id) && Date.parse(p.zeit) <= now)
    .sort((a, b) => Date.parse(a.zeit) - Date.parse(b.zeit));
  const late = (p: Post) => now - Date.parse(p.zeit) > MAX_LATE_HOURS * 3600_000;
  return { due: open.filter((p) => !late(p)), missed: open.filter(late) };
}

/** Felder für POST /me/media (beim Karussell: der umschließende Container, `children` kommt vom Worker). */
export function containerFields(post: Post, children?: string[]): Record<string, unknown> {
  const url = post.medien[0];
  const isVideo = /\.(mp4|mov)(\?|$)/i.test(url);
  const fields: Record<string, unknown> = {};
  if (post.text && post.art !== 'story') fields.caption = post.text;
  if (post.ki) fields.is_ai_generated = true;
  if (post.art === 'karussell') return { ...fields, media_type: 'CAROUSEL', children: (children ?? []).join(',') };
  if (post.art === 'bild') return { ...fields, image_url: url };
  if (post.art === 'story') return { ...fields, media_type: 'STORIES', [isVideo ? 'video_url' : 'image_url']: url };
  fields.media_type = 'REELS';
  fields.video_url = url;
  if (post.titelbild) fields.cover_url = post.titelbild;
  // Probe-Reel: nur Nicht-Follower sehen es; geteilt wird es von Hand in der App.
  if (post.art === 'probe-reel') fields.trial_params = { graduation_strategy: 'MANUAL' };
  else fields.share_to_feed = true;
  return fields;
}
