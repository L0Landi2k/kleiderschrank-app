/**
 * Neue App-Version im Store (App **und** Server).
 *
 * Stille Updates (OTA) laufen über `services/updates`. Hier geht es nur um neue Store-Fassungen (Icon, native Teile, Versionssprung).
 * Der Workflow „Store: Stand abgleichen“ fragt beide Stores und meldet dem Server, welche Build-Nummer wirklich zu haben ist;
 * die App vergleicht sie mit ihrer eigenen.
 */

export type StorePlatform = 'android' | 'ios';
/** `test` = interner Test (Play) bzw. externe TestFlight-Gruppe, `public` = für alle im Store. */
export type StoreChannel = 'test' | 'public';

export interface StoreBuild {
  build: number;
  version: string;
}

export type StoreReleases = Partial<Record<StorePlatform, Partial<Record<StoreChannel, StoreBuild>>>>;

export const isStorePlatform = (v: unknown): v is StorePlatform => v === 'android' || v === 'ios';
export const isStoreChannel = (v: unknown): v is StoreChannel => v === 'test' || v === 'public';

/** Store-Fassungen beginnen bei 2; die APK aus GitHub und Entwicklungs-Builds haben 1 und lassen sich nicht über den Store erneuern. */
const FIRST_STORE_BUILD = 2;

export interface StoreUpdate extends StoreBuild {
  platform: StorePlatform;
  channel: StoreChannel;
}

/**
 * Steht im Store eine neuere Fassung als die installierte? Ohne öffentliche Fassung sind alle Testerinnen; danach nur Konten mit
 * Tester-Zugang und wer eine neuere als die öffentliche Fassung hat (die gibt es nur im Test).
 */
export function storeUpdateFor(platform: string, installed: string | number | null | undefined, releases: StoreReleases | undefined, tester: boolean): StoreUpdate | null {
  const own = Number(installed);
  if (!isStorePlatform(platform) || !Number.isInteger(own) || own < FIRST_STORE_BUILD) return null;
  const known = releases?.[platform];
  const inTest = tester || !known?.public || own > known.public.build;
  const channel: StoreChannel = inTest && known?.test ? 'test' : 'public';
  const latest = known?.[channel];
  return latest && latest.build > own ? { ...latest, platform, channel } : null;
}

/** „Später“ blendet den Hinweis für diese Fassung so lange aus. */
export const STORE_UPDATE_SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;

export function storeUpdateSnoozed(snoozed: { build: number; at: number } | null, build: number, now: number): boolean {
  return !!snoozed && snoozed.build === build && now - snoozed.at < STORE_UPDATE_SNOOZE_MS;
}

const TESTFLIGHT_URL = 'https://testflight.apple.com/join/pu4Pnqd8';
const APP_STORE_URL = 'https://apps.apple.com/app/id6849567537';
const PLAY_URL = 'https://play.google.com/store/apps/details?id=de.tuckly.app';

/** Seite, auf der „Aktualisieren“ steht (Play zeigt Testerinnen dort die Testfassung). */
export function storeUpdateUrl(update: Pick<StoreUpdate, 'platform' | 'channel'>): string {
  if (update.platform === 'android') return PLAY_URL;
  return update.channel === 'test' ? TESTFLIGHT_URL : APP_STORE_URL;
}
