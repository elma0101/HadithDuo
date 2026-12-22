/** Where the app runs: the native Capacitor app, a touch device, or a desktop browser. */
import { Capacitor } from '@capacitor/core';

export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** Native app, or a browser whose primary pointer cannot hover (phones, tablets). */
export function isTouchDevice(): boolean {
  if (isNativeApp()) return true;
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(hover: none)').matches;
}
