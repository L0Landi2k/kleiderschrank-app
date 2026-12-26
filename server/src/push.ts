import type { Env } from './http';
import { PUSH_TEXTS, textLang } from './friendsText';

/**
 * Push-Nachrichten über den Expo-Dienst (iOS und Android mit einer Schnittstelle). Aus, solange PUSH_ENABLED nicht "1" ist:
 * Dafür braucht es einen Store-Build mit Push-Berechtigung und die Schlüssel von Apple und Google bei Expo (docs/freunde.md).
 * Fehler beim Senden stören nie den eigentlichen Vorgang; die App zeigt Neues beim nächsten Öffnen sowieso.
 */

export type PushKind = 'ask' | 'answer' | 'answer_link' | 'friend' | 'request' | 'group' | 'worn' | 'worn_changed';

export interface PushMessage {
  /** Konto-IDs. */
  to: string[];
  kind: PushKind;
  name: string;
  /** Frage oder Gruppenname. */
  text?: string;
  /** Seite in der App beim Antippen. */
  path: string;
}

const CHANNEL = 'friends';

export async function sendPush(env: Env, message: PushMessage): Promise<void> {
  if (env.PUSH_ENABLED !== '1' || !message.to.length) return;
  try {
    const q = message.to.map(() => '?').join(',');
    const { results } = await env.DB.prepare(`SELECT token, lang FROM push_tokens WHERE user_id IN (${q})`).bind(...message.to).all<{ token: string; lang: string }>();
    for (let i = 0; i < results.length; i += 100) {
      const batch = results.slice(i, i + 100);
      const res = await fetch(env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json', ...(env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}) },
        body: JSON.stringify(
          batch.map(({ token, lang }) => ({
            to: token,
            title: PUSH_TEXTS[textLang(lang)][message.kind].replace('{name}', () => message.name),
            ...(message.text ? { body: message.kind === 'group' ? message.text : `„${message.text}“` } : {}),
            channelId: CHANNEL,
            data: { type: 'friends', path: message.path },
          })),
        ),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Expo ${res.status}`);
      const { data } = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      // App gelöscht oder Erlaubnis entzogen: Adresse vergessen.
      const dead = batch.filter((_, n) => data?.[n]?.details?.error === 'DeviceNotRegistered');
      if (dead.length) await env.DB.batch(dead.map((d) => env.DB.prepare('DELETE FROM push_tokens WHERE token = ?').bind(d.token)));
    }
  } catch (e) {
    console.error('Push nicht zugestellt', String(e).slice(0, 200));
  }
}
