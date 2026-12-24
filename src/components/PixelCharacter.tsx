/**
 * One pixel character on a 56 × 56 canvas (characters prompt §2). Decorative only: hidden
 * from screen readers, never clickable, and it never covers a control.
 *
 * - Loops follow one shared 8 fps clock, which stops when nothing is mounted, when the
 *   page is hidden and when the native app goes to the background.
 * - A one-shot plays from its first frame and ends by elapsed time, then `rest` applies;
 *   a new `playKey` (a new event) restarts it at once.
 * - Reduced motion: one still frame per state, and the state still changes.
 */
import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { getCharacterClock } from '../characters/characterClock';
import {
  CHARACTER_SIZE_DEFAULT,
  CHARACTER_SIZE_SHORT,
  crispCharacterSize,
  SHORT_SCREEN_MAX_HEIGHT,
} from '../characters/characterSize';
import { oneShotDurationMs, playbackFrame } from '../characters/playback';
import { frame, SIZE, STATES, type CharacterId, type CharacterState } from '../characters/pixelRig';

export interface PixelCharacterProps {
  who: CharacterId;
  state: CharacterState;
  /** State after a one-shot (default: the loop itself, or `idle`). */
  rest?: CharacterState;
  /** Identifies the event; a new value replays a one-shot. */
  playKey?: string;
  /** Target size in CSS px (rounded down to whole device pixels). Default 112, 84 on short screens. */
  size?: number;
  className?: string;
}

// ---- media queries ------------------------------------------------------------------

function mediaStore(query: string) {
  return {
    subscribe(onChange: () => void) {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener('change', onChange);
      return () => mq.removeEventListener('change', onChange);
    },
    get: () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false),
  };
}

const reducedMotionStore = mediaStore('(prefers-reduced-motion: reduce)');
const shortScreenStore = mediaStore(`(max-height: ${SHORT_SCREEN_MAX_HEIGHT}px)`);

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(reducedMotionStore.subscribe, reducedMotionStore.get, () => false);
}

export function useShortScreen(): boolean {
  return useSyncExternalStore(shortScreenStore.subscribe, shortScreenStore.get, () => false);
}

/** Size in CSS px for a target, crisp at the current device pixel ratio. */
export function useCharacterSize(target?: number): number {
  const short = useShortScreen();
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return crispCharacterSize(target ?? (short ? CHARACTER_SIZE_SHORT : CHARACTER_SIZE_DEFAULT), dpr);
}

// ---- painting -----------------------------------------------------------------------

const rgbCache = new Map<string, [number, number, number]>();
function rgb(hex: string): [number, number, number] {
  let value = rgbCache.get(hex);
  if (!value) {
    const h = hex.length === 4 ? hex.replace(/^#(.)(.)(.)$/, '#$1$1$2$2$3$3') : hex;
    value = [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    rgbCache.set(hex, value);
  }
  return value;
}

/** Draws one frame (same pixels as `draw`, painted in one `putImageData`). */
export function paintCharacter(ctx: CanvasRenderingContext2D, who: CharacterId, state: CharacterState, tick: number): void {
  const grid = frame(who, state, tick);
  const image = ctx.createImageData(SIZE, SIZE);
  const data = image.data;
  for (let i = 0; i < grid.length; i++) {
    const c = grid[i];
    if (!c) continue;
    const [r, g, b] = rgb(c);
    const o = i * 4;
    data[o] = r;
    data[o + 1] = g;
    data[o + 2] = b;
    data[o + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

// ---- component ----------------------------------------------------------------------

export const PixelCharacter: React.FC<PixelCharacterProps> = ({ who, state, rest, playKey, size, className }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const px = useCharacterSize(size);
  const restState: CharacterState = rest ?? (STATES[state].loop ? state : 'idle');

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const clock = getCharacterClock();
    const startedAt = performance.now();
    let drawn = '';
    const render = () => {
      const f = playbackFrame({
        state,
        rest: restState,
        startedAt,
        now: performance.now(),
        clockTick: clock.tick(),
        reducedMotion,
      });
      const key = `${f.state}|${f.tick}`;
      if (key === drawn) return;
      drawn = key;
      paintCharacter(ctx, who, f.state, f.tick);
      ctx.canvas.dataset.shownState = f.state;
    };
    render();
    // The one-shot ends by time even if the clock is paused or motion is reduced.
    const duration = oneShotDurationMs(state);
    const endTimer = duration > 0 ? setTimeout(render, duration + 20) : null;
    const unsubscribe = reducedMotion ? null : clock.subscribe(render);
    return () => {
      unsubscribe?.();
      if (endTimer !== null) clearTimeout(endTimer);
    };
  }, [who, state, restState, playKey, reducedMotion]);

  return (
    <canvas
      ref={canvasRef}
      width={SIZE}
      height={SIZE}
      aria-hidden="true"
      data-testid="pixel-character"
      data-character={who}
      data-character-state={state}
      className={className}
      style={{ width: px, height: px, display: 'block', imageRendering: 'pixelated', pointerEvents: 'none' }}
    />
  );
};
