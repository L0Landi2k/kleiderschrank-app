import { requireOptionalNativeModule } from 'expo';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import { openTab } from '@/components/nav';
import { isoDate } from '@/domain/catalog';
import { EVENING_REMINDER_DAYS, eveningReminderTimes } from '@/domain/planning';
import { activeGarments } from '@/domain/rotation';
import { t } from '@/i18n';
import { useReminders } from '@/store/reminders';
import { useWardrobe } from '@/store/wardrobe';
import { colors } from '@/theme';

import { markNudgeOpened, plannedNudges, settleDelivered } from './nudges';
import { planStaleNotification } from './plan';

/**
 * Lokale Benachrichtigungen (kein Server nötig): Ladenhüter-Hinweis mit den Aktionen
 * „Outfit damit“ und „Aussortieren“ sowie die tägliche Outfit-Erinnerung.
 *
 * Das native Modul steckt erst in App-Versionen ab diesem Stand. Ältere installierte Apps
 * bekommen den Code per Update trotzdem; dort bleibt alles still und die Ladenhüter-Liste
 * in der App funktioniert wie gewohnt.
 */

type Lib = typeof import('expo-notifications');

const STALE_ID = 'stale-reminder';
const DAILY_ID = 'daily-outfit';
/** Abend-Erinnerungen als Einzeltermine (evening-0 …), damit Abende mit fertigem Plan ausgelassen werden. */
const EVENING_PREFIX = 'evening-';
/** Weitere Hinweise (Reise, Wetter, Serie …) als „nudge-<kennung>“. */
const NUDGE_PREFIX = 'nudge-';
const STALE_CATEGORY = 'stale';
const CHANNEL_ROTATION = 'rotation';
const CHANNEL_DAILY = 'daily';
const CHANNEL_TIPS = 'tips';

let cached: Lib | null | undefined;
/** Auch für Push-Nachrichten der Freunde (services/friends/push.ts). */
export function lib(): Lib | null {
  if (cached !== undefined) return cached;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cached = requireOptionalNativeModule('ExpoNotificationScheduler') ? (require('expo-notifications') as Lib) : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function remindersAvailable(): boolean {
  return lib() != null;
}

let initialized = false;
let handled: string | undefined;

type ResponseLike = { actionIdentifier: string; notification: { request: { identifier: string; content: { data?: Record<string, unknown> | null } } } };

function handleResponse(n: Lib, response: ResponseLike): void {
  // Dieselbe Antwort kommt beim Start ggf. zweimal (Listener und „letzte Antwort“).
  const key = `${response.notification.request.identifier}|${response.actionIdentifier}`;
  if (handled === key) return;
  handled = key;
  const data = response.notification.request.content.data ?? {};
  const garmentId = typeof data.garmentId === 'string' ? data.garmentId : undefined;
  const go = () => {
    if (data.type === 'friends') {
      // Push vom Server: nur eigene Seiten öffnen.
      router.push((typeof data.path === 'string' && data.path.startsWith('/friends') ? data.path : '/friends') as never);
      return;
    }
    if (data.type === 'nudge') {
      if (typeof data.nudgeId === 'string') markNudgeOpened(data.nudgeId);
      const param = typeof data.param === 'string' ? data.param : undefined;
      switch (data.to) {
        case 'tomorrow':
          openTab('/(tabs)/today', { day: 'tomorrow' });
          return;
        case 'diary':
          router.navigate('/(tabs)/diary' as never);
          return;
        case 'recap':
          router.push((param ? `/recap/${param}` : '/(tabs)/diary') as never);
          return;
        case 'trip':
          router.push((param ? `/trip/${param}` : '/trip') as never);
          return;
        case 'plans':
          router.push((param ? `/plans?offer=${param}` : '/plans') as never);
          return;
        case 'week':
          router.push('/week' as never);
          return;
        case 'wardrobe':
          openTab('/(tabs)');
          return;
        case 'child':
          router.push((param ? `/household/child/${param}` : '/household') as never);
          return;
        default:
          // „Outfit mit diesem Teil“, solange es das Teil noch gibt.
          openTab('/(tabs)/today', param && useWardrobe.getState().garments.some((g) => g.id === param) ? { anchor: param } : undefined);
          return;
      }
    }
    if (data.type === 'daily' || data.type === 'evening') {
      openTab('/(tabs)/today', data.type === 'evening' ? { day: 'tomorrow' } : undefined);
      return;
    }
    const garment = garmentId ? useWardrobe.getState().garments.find((g) => g.id === garmentId) : undefined;
    if (!garment) {
      router.push('/shelf');
    } else if (response.actionIdentifier === 'archive') {
      if (!garment.archivedAt) useWardrobe.getState().archiveGarment(garment.id);
      router.push({ pathname: '/shelf', params: { tab: 'archived' } });
    } else if (response.actionIdentifier === 'outfit') {
      openTab('/(tabs)/today', { anchor: garment.id });
    } else {
      router.push('/shelf');
    }
  };
  // Beim Kaltstart ist die Navigation noch nicht bereit: kurz warten, bis der Speicher geladen ist.
  const tryGo = (attempt: number) => {
    if (useWardrobe.getState().hydrated || attempt > 40) {
      try {
        go();
      } catch {
        if (attempt <= 40) setTimeout(() => tryGo(attempt + 1), 250);
      }
    } else setTimeout(() => tryGo(attempt + 1), 250);
  };
  tryGo(0);
  n.clearLastNotificationResponse();
}

/** Einmal beim App-Start: Darstellung, Kanäle, Aktionen und Reaktion auf Antippen einrichten. */
export function initReminders(): void {
  const n = lib();
  if (!n || initialized) return;
  initialized = true;
  try {
    n.setNotificationHandler({
      handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
    });
    if (Platform.OS === 'android') {
      void n.setNotificationChannelAsync(CHANNEL_ROTATION, {
        name: t('Lange nicht getragen'),
        description: t('Hinweise auf Teile, die schon lange ungetragen im Schrank hängen'),
        importance: n.AndroidImportance.DEFAULT,
        lightColor: colors.highlight,
      });
      void n.setNotificationChannelAsync(CHANNEL_DAILY, {
        name: t('Outfit des Tages'),
        description: t('Tägliche Erinnerung an deine Outfit-Vorschläge'),
        importance: n.AndroidImportance.DEFAULT,
        lightColor: colors.highlight,
      });
      void n.setNotificationChannelAsync(CHANNEL_TIPS, {
        name: t('Hinweise'),
        description: t('Reise, Wetter, Termine, Lieblingsteile, Kinder und mehr: höchstens ein Hinweis am Tag'),
        importance: n.AndroidImportance.DEFAULT,
        lightColor: colors.highlight,
      });
    }
    void n.setNotificationCategoryAsync(STALE_CATEGORY, [
      { identifier: 'outfit', buttonTitle: t('Outfit damit'), options: { opensAppToForeground: true } },
      { identifier: 'archive', buttonTitle: t('Aussortieren'), options: { opensAppToForeground: true, isDestructive: true } },
    ]);
    n.addNotificationResponseReceivedListener((r) => handleResponse(n, r));
    const last = n.getLastNotificationResponse();
    if (last) handleResponse(n, last);
  } catch {
    // Benachrichtigungen sind Beiwerk und dürfen den Start nie stören.
  }
}

/** Fragt (falls nötig) die Erlaubnis ab. */
export async function requestReminderPermission(): Promise<boolean> {
  const n = lib();
  if (!n) return false;
  try {
    const current = await n.getPermissionsAsync();
    if (current.granted) return true;
    if (!current.canAskAgain) return false;
    return (await n.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/**
 * Geplante Benachrichtigungen an Schrank und Einstellungen anpassen. Läuft beim Start und
 * nach jeder relevanten Änderung; plant jeweils höchstens eine Ladenhüter-Meldung und die
 * tägliche Erinnerung.
 */
export async function syncReminders(): Promise<void> {
  const n = lib();
  if (!n) return;
  try {
    const settings = useReminders.getState();
    const wanted = settings.staleNotify || settings.dailyNotify || settings.eveningNotify;
    const granted = wanted ? (await n.getPermissionsAsync()).granted : false;

    const now = new Date();
    // Weitere Hinweise: Zugestelltes ins Protokoll, Geplantes abbestellen (wird unten neu geplant).
    const history = settleDelivered(now.getTime());
    for (const old of useReminders.getState().nudgeScheduled) await n.cancelScheduledNotificationAsync(`${NUDGE_PREFIX}${old.id}`).catch(() => undefined);
    useReminders.getState().set({ nudgeScheduled: [] });
    // Hinweise gibt es nur, wenn die Erlaubnis da ist (die fragen wir erst nach dem ersten Outfit).
    const nudgesGranted = granted || (useReminders.getState().asked && (await n.getPermissionsAsync()).granted);

    await n.cancelScheduledNotificationAsync(STALE_ID).catch(() => undefined);
    await n.cancelScheduledNotificationAsync(DAILY_ID).catch(() => undefined);
    for (let i = 0; i < EVENING_REMINDER_DAYS; i++) await n.cancelScheduledNotificationAsync(`${EVENING_PREFIX}${i}`).catch(() => undefined);

    const nudges = nudgesGranted ? await plannedNudges(now, history).catch(() => []) : [];
    for (const nudge of nudges) {
      await n.scheduleNotificationAsync({
        identifier: `${NUDGE_PREFIX}${nudge.id}`,
        content: {
          title: nudge.title,
          body: nudge.body,
          data: { type: 'nudge', nudgeId: nudge.id, kind: nudge.kind, to: nudge.target.to, ...(nudge.target.param ? { param: nudge.target.param } : {}) },
          color: colors.highlight,
        },
        trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: nudge.at, channelId: CHANNEL_TIPS },
      });
    }
    useReminders.getState().set({ nudgeScheduled: nudges.map((x) => ({ id: x.id, kind: x.kind, at: x.at.getTime() })) });
    // An Abenden mit einem Hinweis (Wetter, Termin, Serie) fällt die Abend-Erinnerung weg: eine Meldung reicht.
    const eveningsTaken = new Set(nudges.filter((x) => x.at.getHours() >= 17).map((x) => isoDate(x.at)));

    if (!granted) return;
    // Eine geplante Meldung, deren Zeitpunkt vorbei ist, wurde zugestellt: Teil als gemeldet merken.
    let notified = settings.notified;
    if (settings.pending && settings.pending.at <= now.getTime()) {
      notified = { ...notified, [settings.pending.garmentId]: isoDate(new Date(settings.pending.at)) };
      settings.set({ notified, pending: null });
    }

    if (settings.staleNotify) {
      const state = useWardrobe.getState();
      const plan = planStaleNotification(activeGarments(state.garments), {
        now,
        staleDays: settings.staleDays,
        notified,
        lastSuggested: state.lastSuggested,
      });
      if (plan) {
        await n.scheduleNotificationAsync({
          identifier: STALE_ID,
          content: {
            title: plan.title,
            body: plan.body,
            categoryIdentifier: STALE_CATEGORY,
            data: { type: 'stale', garmentId: plan.garmentId },
            color: colors.highlight,
          },
          trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: plan.at, channelId: CHANNEL_ROTATION },
        });
        settings.set({ pending: { garmentId: plan.garmentId, at: plan.at.getTime() } });
      } else {
        settings.set({ pending: null });
      }
    }

    if (settings.dailyNotify) {
      await n.scheduleNotificationAsync({
        identifier: DAILY_ID,
        content: {
          title: t('Dein Outfit für heute'),
          body: t('Deine Vorschläge für heute sind fertig. Einmal tippen, anziehen, los.'),
          data: { type: 'daily' },
          color: colors.highlight,
        },
        trigger: { type: n.SchedulableTriggerInputTypes.DAILY, hour: settings.dailyHour, minute: 15, channelId: CHANNEL_DAILY },
      });
    }

    if (settings.eveningNotify) {
      const { planned, garments } = useWardrobe.getState();
      const times = eveningReminderTimes(now, settings.eveningHour, planned, garments).filter((d) => !eveningsTaken.has(isoDate(d)));
      for (const [i, date] of times.entries()) {
        await n.scheduleNotificationAsync({
          identifier: `${EVENING_PREFIX}${i}`,
          content: {
            title: t('Outfit für morgen festlegen?'),
            body: t('Such dir jetzt in Ruhe dein Outfit für morgen aus. Dann ist der Morgen entspannt.'),
            data: { type: 'evening' },
            color: colors.highlight,
          },
          trigger: { type: n.SchedulableTriggerInputTypes.DATE, date, channelId: CHANNEL_DAILY },
        });
      }
    }
  } catch {
    // Siehe oben: nie den eigentlichen Ablauf stören.
  }
}
