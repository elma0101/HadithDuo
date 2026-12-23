/**
 * Daily reminder notifications (Phase 4 §4), native app only. A thin layer over
 * `@capacitor/local-notifications`: the schedule itself is pure logic in
 * `src/logic/reminders.ts`.
 *
 * - Permission is requested only from `requestReminderPermission()` (called when the learner
 *   picks a time), never on launch. `syncReminders()` never prompts: without permission it
 *   only cancels.
 * - Inexact alarms (`allowWhileIdle`, `isExactNotification: false`); the exact-alarm
 *   permission is removed from the Android manifest.
 * - `syncReminders()` cancels every pending reminder and schedules the next 7 days again.
 *   Ids are stable per day, and calls are serialized, so nothing is ever duplicated.
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { LocalNotificationsPlugin } from '@capacitor/local-notifications';
import type { UserProgress } from '../logic/lessonEngine';
import type { SessionContext } from '../logic/manuscriptMap';
import { buildReminderSchedule } from '../logic/reminders';
import { isNativeApp } from '../platform';

/** 'unavailable' = web build, or the plugin failed. */
export type ReminderPermission = 'granted' | 'denied' | 'prompt' | 'unavailable';

export const REMINDER_KIND = 'daily-reminder';
const CHANNEL_ID = 'daily-reminder';

/** App-local native plugin (MainActivity.java / CapacitorView.swift). */
const AppSettings = registerPlugin<{
  openNotificationSettings(): Promise<void>;
}>('AppSettings');

/**
 * Runs `fn` with the plugin. Never return the plugin itself from an async function: a
 * Capacitor plugin is a proxy, so awaiting it calls `.then()` on the native plugin, which
 * rejects ("LocalNotifications.then() is not implemented").
 */
async function withPlugin<T>(fn: (notifications: LocalNotificationsPlugin) => Promise<T>): Promise<T> {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  return fn(LocalNotifications);
}

function toPermission(display: string): ReminderPermission {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'prompt'; // 'prompt' | 'prompt-with-rationale'
}

export async function getReminderPermission(): Promise<ReminderPermission> {
  if (!isNativeApp()) return 'unavailable';
  try {
    return await withPlugin(async (notifications) => toPermission((await notifications.checkPermissions()).display));
  } catch {
    return 'unavailable';
  }
}

/** Shows the system dialog if the permission can still be asked; resolves to the result. */
export async function requestReminderPermission(): Promise<ReminderPermission> {
  if (!isNativeApp()) return 'unavailable';
  try {
    return await withPlugin(async (notifications) => {
      const current = toPermission((await notifications.checkPermissions()).display);
      if (current !== 'prompt') return current;
      return toPermission((await notifications.requestPermissions()).display);
    });
  } catch {
    return 'unavailable';
  }
}

/** Opens this app's notification settings (to re-enable a denied permission). */
export async function openReminderSettings(): Promise<void> {
  if (!isNativeApp()) return;
  try {
    await AppSettings.openNotificationSettings();
  } catch {
    // nothing else to try
  }
}

let channelReady: Promise<void> | null = null;

function ensureChannel(): Promise<void> {
  if (Capacitor.getPlatform() !== 'android') return Promise.resolve();
  channelReady ??= withPlugin((notifications) =>
    notifications.createChannel({
      id: CHANNEL_ID,
      name: 'التذكير اليومي',
      description: 'تذكير واحد في اليوم بمراجعاتك ومقاطعك الجديدة',
      importance: 3,
      visibility: 1,
    })
  ).catch(() => {
    channelReady = null;
  });
  return channelReady;
}

async function doSync(
  notifications: LocalNotificationsPlugin,
  progress: UserProgress,
  ctx: SessionContext
): Promise<void> {
  const pending = await notifications.getPending();
  if (pending.notifications.length > 0) {
    await notifications.cancel({
      notifications: pending.notifications.map(({ id }) => ({ id })),
    });
  }
  if (!progress.reminder.enabled) return;
  // Never prompt from here: without permission, the reminders simply stay cancelled.
  if (toPermission((await notifications.checkPermissions()).display) !== 'granted') return;

  const entries = buildReminderSchedule(progress, progress.reminder, new Date(), ctx);
  if (entries.length === 0) return;
  await ensureChannel();
  await notifications.schedule({
    notifications: entries.map((entry) => ({
      id: entry.id,
      title: entry.title,
      body: entry.body,
      schedule: { at: entry.at, allowWhileIdle: true },
      isExactNotification: false,
      channelId: CHANNEL_ID,
      smallIcon: 'ic_stat_hadithduo',
      iconColor: '#f2b857',
      extra: { kind: REMINDER_KIND, dateIso: entry.dateIso },
    })),
  });
}

let queue: Promise<void> = Promise.resolve();

/** Cancel and reschedule the next 7 days. No-op on the web. Errors are swallowed. */
export function syncReminders(progress: UserProgress, ctx: SessionContext = {}): Promise<void> {
  if (!isNativeApp()) return Promise.resolve();
  queue = queue.then(() => withPlugin((notifications) => doSync(notifications, progress, ctx))).catch(() => {});
  return queue;
}

/**
 * Calls `handler` when the learner taps a daily reminder. On a cold start the plugin keeps
 * the tap until this listener is added.
 */
export function onReminderTap(handler: () => void): () => void {
  if (!isNativeApp()) return () => {};
  let remove: (() => void) | null = null;
  let cancelled = false;
  void withPlugin((notifications) =>
    notifications.addListener('localNotificationActionPerformed', (action) => {
      if (action.actionId === 'tap' && action.notification.extra?.kind === REMINDER_KIND) handler();
    })
  )
    .then((sub) => {
      remove = () => void sub.remove();
      if (cancelled) remove();
    })
    .catch(() => {});
  return () => {
    cancelled = true;
    remove?.();
  };
}
