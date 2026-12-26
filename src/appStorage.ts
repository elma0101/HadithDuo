/**
 * App start-up storage: picks the durable storage (Preferences in the native app,
 * localStorage on the web), copies web progress into native storage on the first native
 * launch, loads progress and the device id before the first render.
 */
import { CLIENT_CONTENT_OPTIONS } from './content/clientContent';
import { getLocalDateIso } from './logic/dates';
import type { UserProgress } from './logic/lessonEngine';
import { createProgressionContext } from './logic/manuscriptMap';
import { copyWebProgressToNative, createProgressSaver, loadProgressFrom, type ProgressSaver } from './logic/progressPersistence';
import type { LoadOptions } from './logic/progressStorage';
import { createLocalStorageAdapter, createMemoryAdapter, createPreferencesAdapter, type StorageAdapter } from './logic/storageAdapter';
import { initCircle } from './utils/circle';
import { initDeviceId } from './utils/deviceId';
import { isNativeApp } from './platform';

export function loadOptions(): LoadOptions {
  const todayIso = getLocalDateIso();
  return {
    todayIso,
    // The "simulate next day" offset exists only in dev builds.
    allowDayOffset: Boolean(import.meta.env?.DEV),
    progression: createProgressionContext({ contentOptions: CLIENT_CONTENT_OPTIONS, todayIso }),
  };
}

export function webAdapter(): StorageAdapter {
  return typeof window !== 'undefined' && window.localStorage ? createLocalStorageAdapter(window.localStorage) : createMemoryAdapter();
}

/** Native app: date the intro splash was last shown (it shows at most once a day). */
export const INTRO_SHOWN_KEY = 'hadithduo_intro_shown_on';

export interface StartupState {
  progress: UserProgress;
  storage: StorageAdapter;
  saver: ProgressSaver;
  /** The intro splash was already shown today (native app only). */
  introShownToday: boolean;
}

export async function loadStartupState(): Promise<StartupState> {
  let storage = webAdapter();
  if (isNativeApp()) {
    try {
      const { Preferences } = await import('@capacitor/preferences');
      const native = createPreferencesAdapter(Preferences);
      await copyWebProgressToNative(native, storage, getLocalDateIso());
      storage = native;
    } catch {
      // Preferences unavailable: keep localStorage rather than losing progress
    }
  }
  const { progress } = await loadProgressFrom(storage, loadOptions());
  await initDeviceId(storage);
  await initCircle(storage);
  const introShownToday = isNativeApp() && (await storage.get(INTRO_SHOWN_KEY).catch(() => null)) === getLocalDateIso();
  return { progress, storage, saver: createProgressSaver(storage), introShownToday };
}
