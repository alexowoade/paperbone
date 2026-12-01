/**
 * Runs dose reminders in the SnapDose studio: checks the saved schedule on a timer and shows a browser
 * notification for each dose that has just fallen due.
 *
 * Zero backend means no push server, so reminders can only fire while a SnapDose page is open in this
 * browser (scheduled notifications that fire with the page closed are not available on the web). The UI
 * says so. A dose missed while the page was closed is not announced late, beyond a short grace period:
 * a late "take it now" could lead to a double dose.
 */

import { loadSchedule } from './share.js';
import { dosesBetween, reminderText, type DueDose } from './reminders.js';

export const SETTINGS_KEY = 'snapdose.reminders';
/** How late a reminder may still be shown, for a dose that fell due while the page was asleep. */
export const GRACE_MS = 10 * 60 * 1000;
/** How often the saved schedule is checked. Browsers may slow this down in a background tab. */
export const CHECK_EVERY_MS = 30 * 1000;

export type Permission = 'unsupported' | 'default' | 'granted' | 'denied';

interface Settings {
  on: boolean;
  /** Doses up to this time (ms) have been handled. */
  checkedUntil: number;
}

function readSettings(storage: Storage): Settings {
  try {
    const o = JSON.parse(storage.getItem(SETTINGS_KEY) ?? 'null');
    if (o && typeof o.on === 'boolean' && typeof o.checkedUntil === 'number' && Number.isFinite(o.checkedUntil)) return o;
  } catch {
    // Damaged entry: start again with reminders off.
  }
  return { on: false, checkedUntil: 0 };
}

function writeSettings(s: Settings, storage: Storage) {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch (err) {
    console.error('Could not save the reminder setting:', err);
  }
}

export function permission(): Permission {
  if (typeof window === 'undefined' || !('Notification' in window) || !window.isSecureContext) return 'unsupported';
  return Notification.permission as Permission;
}

export function remindersOn(storage: Storage = localStorage): boolean {
  return readSettings(storage).on && permission() === 'granted';
}

/** True when the user pressed "Turn off reminders" earlier; their choice is kept until they turn them on. */
export function turnedOffByUser(storage: Storage = localStorage): boolean {
  try {
    return storage.getItem(SETTINGS_KEY) !== null && !readSettings(storage).on;
  } catch {
    return false;
  }
}

/**
 * Asks for notification permission and, if granted, turns reminders on from now. Call it straight from
 * a click handler: Firefox and Safari only show the permission prompt for a user gesture.
 */
export async function enableReminders(now = Date.now(), storage: Storage = localStorage): Promise<Permission> {
  const current = permission();
  if (current === 'unsupported') return current;
  const result = current === 'default' ? ((await Notification.requestPermission()) as Permission) : current;
  if (result === 'granted') {
    void registerWorker();
    // Only doses from now on: earlier ones today are not announced when reminders are first turned on.
    writeSettings({ on: true, checkedUntil: now }, storage);
  }
  return result;
}

export function disableReminders(storage: Storage = localStorage): void {
  writeSettings({ ...readSettings(storage), on: false }, storage);
}

/** The service worker lets Android Chrome show notifications, where `new Notification()` is not allowed. */
export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js');
  } catch (err) {
    console.error('Could not register the reminder service worker:', err);
    return null;
  }
}

/** Shows one notification the way every reminder is shown, so a test reminder behaves like a real one. */
async function notify(title: string, body: string, tag: string): Promise<void> {
  const options: NotificationOptions = { body, tag, requireInteraction: true };
  const registration = typeof navigator !== 'undefined' && 'serviceWorker' in navigator
    ? await navigator.serviceWorker.getRegistration()
    : undefined;
  if (registration) {
    await registration.showNotification(title, options);
    return;
  }
  new Notification(title, options); // desktop browsers without a service worker
}

function show(dose: DueDose): Promise<void> {
  const { title, body } = reminderText(dose);
  return notify(title, body, dose.key);
}

export const TEST_REMINDER = {
  title: 'Test reminder from SnapDose',
  body: 'This is how a dose reminder looks, sounds and vibrates on this device. No medicine is due now.',
};

/**
 * Shows a test reminder now, through the same path and options as a dose reminder, so the user can
 * check permission, sound and vibration at once. Each test has its own tag: a notification that
 * replaces one with the same tag may not sound again. Returns false when notifications are not allowed;
 * throws when the browser refuses to show it.
 */
export async function showTestReminder(now = Date.now()): Promise<boolean> {
  if (permission() !== 'granted') return false;
  await notify(TEST_REMINDER.title, TEST_REMINDER.body, `snapdose-test-${now}`);
  return true;
}

/**
 * Shows a notification for every dose on the saved schedule that fell due since the last check (at most
 * GRACE_MS ago), and records that those doses are handled. Returns the doses it showed.
 */
export async function checkReminders(now = Date.now(), storage: Storage = localStorage): Promise<DueDose[]> {
  const settings = readSettings(storage);
  if (!settings.on || permission() !== 'granted') return [];
  const saved = loadSchedule(storage);
  const from = Math.max(settings.checkedUntil, now - GRACE_MS);
  // Only ever forward: if the device clock is set back, doses already announced are not announced again.
  writeSettings({ ...settings, checkedUntil: Math.max(settings.checkedUntil, now) }, storage);
  if (!saved) return [];

  const due = dosesBetween(saved.meds, saved.start, new Date(from), new Date(now));
  for (const dose of due) {
    try {
      await show(dose);
    } catch (err) {
      console.error('Could not show a dose reminder:', err);
    }
  }
  return due;
}
