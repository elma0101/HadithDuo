/**
 * Phone shell: app lifecycle and the Android back button.
 * - Every platform: progress is saved immediately when the page is hidden.
 * - Native app: going to the background calls `onBackground` (stop audio, ambience,
 *   recording); the Android back button calls `onBack`, which returns 'exit' at the root.
 */
import { useEffect, useRef } from 'react';
import { isNativeApp } from '../platform';

export interface NativeShellHandlers {
  onSave: () => void;
  onBackground: () => void;
  /** Native app back in the foreground (optional). */
  onResume?: () => void;
  onBack: () => 'handled' | 'exit';
}

export function useNativeShell(handlers: NativeShellHandlers): void {
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') ref.current.onSave();
    };
    const onPageHide = () => ref.current.onSave();
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('pagehide', onPageHide);

    let removeNative: (() => void) | null = null;
    let cancelled = false;
    if (isNativeApp()) {
      void import('@capacitor/app').then(async ({ App: CapApp }) => {
        const subs = [
          await CapApp.addListener('appStateChange', ({ isActive }) => {
            if (isActive) {
              ref.current.onResume?.(); // no audio resumes automatically
              return;
            }
            ref.current.onBackground();
            ref.current.onSave();
          }),
          await CapApp.addListener('backButton', () => {
            if (ref.current.onBack() === 'exit') void CapApp.exitApp();
          }),
        ];
        removeNative = () => subs.forEach((s) => void s.remove());
        if (cancelled) removeNative();
      });
    }
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('pagehide', onPageHide);
      removeNative?.();
    };
  }, []);
}
