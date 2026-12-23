/**
 * Loading and saving progress through a StorageAdapter (async), the one-time copy of web
 * progress into native storage, and the debounced saver with an immediate flush.
 */
import type { UserProgress } from './lessonEngine';
import { loadProgress, PROGRESS_KEY_V4, PROGRESS_KEY_V5, type LoadOptions, type ProgressSource } from './progressStorage';
import type { StorageAdapter } from './storageAdapter';
import { DEVICE_ID_KEY } from '../utils/deviceId';

/** Keys that hold the learner's data (progress, the v4 safety copy, the device id). */
export const PERSISTED_KEYS = [PROGRESS_KEY_V5, PROGRESS_KEY_V4, DEVICE_ID_KEY] as const;
/** Set in native storage once the web data was copied (or found absent), never repeated. */
export const WEB_COPY_DONE_KEY = 'hadithduo_web_copy_done';

/** Reads progress (v5, else v4 migrated, else fresh) from any adapter. */
export async function loadProgressFrom(
  adapter: StorageAdapter,
  options: LoadOptions
): Promise<{ progress: UserProgress; source: ProgressSource }> {
  const values = new Map<string, string>();
  for (const key of [PROGRESS_KEY_V5, PROGRESS_KEY_V4]) {
    const value = await adapter.get(key).catch(() => null);
    if (value !== null) values.set(key, value);
  }
  return loadProgress({ getItem: (k) => values.get(k) ?? null, setItem: () => {} }, options);
}

/**
 * First native launch: if native storage has no progress and the WebView's localStorage
 * has v5 or v4 progress, copy the learner's keys across. Runs once (marker key); the web
 * copy is left in place as a safety copy.
 */
export async function copyWebProgressToNative(native: StorageAdapter, web: StorageAdapter, todayIso: string): Promise<'copied' | 'none' | 'skipped'> {
  if ((await native.get(WEB_COPY_DONE_KEY)) !== null) return 'skipped';
  const nativeHasProgress = (await native.get(PROGRESS_KEY_V5)) !== null || (await native.get(PROGRESS_KEY_V4)) !== null;
  let result: 'copied' | 'none' = 'none';
  if (!nativeHasProgress) {
    const webHasProgress = (await web.get(PROGRESS_KEY_V5)) !== null || (await web.get(PROGRESS_KEY_V4)) !== null;
    if (webHasProgress) {
      for (const key of PERSISTED_KEYS) {
        const value = await web.get(key);
        if (value !== null && (await native.get(key)) === null) await native.set(key, value);
      }
      result = 'copied';
    }
  }
  await native.set(WEB_COPY_DONE_KEY, todayIso);
  return result;
}

export interface ProgressSaver {
  /** Saves after `delayMs` without a newer change (debounced). */
  schedule(progress: UserProgress): void;
  /** Saves the latest scheduled progress now (app going to the background, page hide). */
  flush(): Promise<void>;
}

export function createProgressSaver(
  adapter: StorageAdapter,
  options: {
    delayMs?: number;
    setTimer?: (fn: () => void, ms: number) => unknown;
    clearTimer?: (handle: unknown) => void;
  } = {}
): ProgressSaver {
  const delayMs = options.delayMs ?? 400;
  const setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let pending: UserProgress | null = null;
  let timer: unknown = null;
  let writing: Promise<void> = Promise.resolve();

  const write = async () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
    const snapshot = pending;
    pending = null;
    if (!snapshot) return writing;
    writing = writing.then(() => adapter.set(PROGRESS_KEY_V5, JSON.stringify(snapshot)).catch(() => {}));
    return writing;
  };

  return {
    schedule(progress) {
      pending = progress;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(() => void write(), delayMs);
    },
    flush: () => write(),
  };
}
