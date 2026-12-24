/**
 * Light vibrations (mobile UI §7), native app only. Does nothing on the web and never throws.
 * Never during a recitation recording: the microphone would pick it up.
 */
import { isNativeApp } from '../../platform';

type HapticsModule = typeof import('@capacitor/haptics');

let loading: Promise<HapticsModule | null> | null = null;
let suppressed = false;

function load(): Promise<HapticsModule | null> | null {
  if (!isNativeApp()) return null;
  loading ??= import('@capacitor/haptics').catch(() => null);
  return loading;
}

/** Recitation recording on/off: no vibration while the microphone listens. */
export function setHapticsSuppressed(value: boolean): void {
  suppressed = value;
}

function run(play: (m: HapticsModule) => Promise<unknown>): void {
  if (suppressed) return;
  try {
    void load()
      ?.then((m) => (m ? play(m) : undefined))
      .catch(() => {});
  } catch {
    // never throws
  }
}

/** Tabs, switches, goal choice. */
export function tapLight(): void {
  run((m) => m.Haptics.impact({ style: m.ImpactStyle.Light }));
}

/** A finished hadith, a right answer in a session. */
export function success(): void {
  run((m) => m.Haptics.notification({ type: m.NotificationType.Success }));
}
