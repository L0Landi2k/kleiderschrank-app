/** Web: keine System-Benachrichtigungen; die Ladenhüter-Liste in der App bleibt verfügbar. */

export function remindersAvailable(): boolean {
  return false;
}

export function initReminders(): void {}

export async function requestReminderPermission(): Promise<boolean> {
  return false;
}

export async function syncReminders(): Promise<void> {}
