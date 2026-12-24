/**
 * What a character shows at a given moment: the state and the tick to draw. Pure, so the
 * one-shot rules are tested without a browser.
 */
import { FRAME_MS } from './characterClock';
import { STATES, type CharacterState } from './pixelRig';

/** The still frame shown with reduced motion. */
export const REDUCED_MOTION_TICK = 3;

export interface PlaybackInput {
  state: CharacterState;
  /** State after a one-shot. */
  rest: CharacterState;
  /** When the current one-shot started (ms, same clock as `now`). */
  startedAt: number;
  now: number;
  /** The shared clock tick, for loops. */
  clockTick: number;
  reducedMotion: boolean;
}

/** Length of a one-shot in ms (0 for a loop). */
export function oneShotDurationMs(state: CharacterState): number {
  const info = STATES[state];
  return info.loop ? 0 : (info.ticks ?? 0) * FRAME_MS;
}

/**
 * A one-shot plays from its first frame and ends by elapsed time (so it also ends while the
 * clock is paused or motion is reduced), then `rest` applies. Loops follow the shared clock.
 */
export function playbackFrame(input: PlaybackInput): { state: CharacterState; tick: number; ended: boolean } {
  const { state, rest, startedAt, now, clockTick, reducedMotion } = input;
  const duration = oneShotDurationMs(state);
  if (duration === 0) return { state, tick: reducedMotion ? REDUCED_MOTION_TICK : clockTick, ended: false };
  const elapsed = Math.max(0, now - startedAt);
  if (elapsed >= duration) {
    return { state: rest, tick: reducedMotion ? REDUCED_MOTION_TICK : clockTick, ended: true };
  }
  const last = (STATES[state].ticks ?? 1) - 1;
  return { state, tick: reducedMotion ? REDUCED_MOTION_TICK : Math.min(last, Math.floor(elapsed / FRAME_MS)), ended: false };
}
