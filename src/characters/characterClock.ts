/**
 * One shared 8 fps clock for every mounted character. It runs only while someone listens,
 * and stops while the page is hidden or the native app is in the background.
 */
import { onAppBackground, onAppForeground } from '../utils/appLifecycle';

export const FRAME_MS = 125;

export interface ClockEnv {
  setInterval: (fn: () => void, ms: number) => unknown;
  clearInterval: (id: unknown) => void;
}

export interface CharacterClock {
  /** Calls `listener` on every tick; returns the unsubscribe function. */
  subscribe(listener: (tick: number) => void): () => void;
  /** The current tick (it only advances while the clock runs). */
  tick(): number;
  /** Page hidden or app in the background: no ticks. */
  setPaused(reason: 'hidden' | 'background', paused: boolean): void;
  isRunning(): boolean;
}

export function createCharacterClock(env: ClockEnv): CharacterClock {
  const listeners = new Set<(tick: number) => void>();
  const paused = { hidden: false, background: false };
  let timer: unknown = null;
  let current = 0;

  const update = () => {
    const shouldRun = listeners.size > 0 && !paused.hidden && !paused.background;
    if (shouldRun && timer === null) {
      timer = env.setInterval(() => {
        current += 1;
        for (const listener of [...listeners]) listener(current);
      }, FRAME_MS);
    } else if (!shouldRun && timer !== null) {
      env.clearInterval(timer);
      timer = null;
    }
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      update();
      return () => {
        listeners.delete(listener);
        update();
      };
    },
    tick: () => current,
    setPaused(reason, value) {
      paused[reason] = value;
      update();
    },
    isRunning: () => timer !== null,
  };
}

let shared: CharacterClock | null = null;

/** The app's clock, wired to page visibility and the native app lifecycle on first use. */
export function getCharacterClock(): CharacterClock {
  if (shared) return shared;
  const clock = createCharacterClock({
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
  });
  if (typeof document !== 'undefined') {
    const sync = () => {
      const hidden = document.visibilityState === 'hidden';
      clock.setPaused('hidden', hidden);
      if (!hidden) clock.setPaused('background', false);
    };
    document.addEventListener('visibilitychange', sync);
    sync();
  }
  onAppBackground(() => clock.setPaused('background', true));
  onAppForeground(() => clock.setPaused('background', false));
  shared = clock;
  return clock;
}
