/**
 * App lifecycle signals. When the native app goes to the background, `App` stops audio and
 * ambience, saves progress, and emits this event: recorders stop and discard (§8).
 */
export const APP_BACKGROUND_EVENT = 'hadithduo:background';

export function emitAppBackground(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(APP_BACKGROUND_EVENT));
}

export function onAppBackground(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(APP_BACKGROUND_EVENT, handler);
  return () => window.removeEventListener(APP_BACKGROUND_EVENT, handler);
}

/** The native app is back in the foreground (animations may run again). */
export const APP_FOREGROUND_EVENT = 'hadithduo:foreground';

export function emitAppForeground(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(APP_FOREGROUND_EVENT));
}

export function onAppForeground(handler: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(APP_FOREGROUND_EVENT, handler);
  return () => window.removeEventListener(APP_FOREGROUND_EVENT, handler);
}
