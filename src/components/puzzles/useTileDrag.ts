/**
 * Tap or drag, with one pointer. A move under 7 px is a tap. Taps act when the finger lifts,
 * because the browser may swallow the click that follows a quick drag; a click with no pointer
 * before it (keyboard, screen reader) does the same thing. A lifted tile follows the finger exactly and tilts by
 * 4° at most; a second finger does nothing; a cancelled drag puts the tile back.
 */
import { useRef, type MouseEvent, type PointerEvent } from 'react';

const TAP_PX = 7;
const MAX_TILT_DEG = 4;
/** A click this soon after the finger lifted belongs to the same touch. */
const SAME_TOUCH_MS = 400;
/** Shared by all tiles: the late click may land on the tile that has just slid under the finger. */
let liftedAt = -Infinity;

export interface TileDragOptions {
  disabled?: boolean;
  /** False: the element itself stays (the string of lights is pulled out of the page). */
  lift?: boolean;
  onTap?: () => void;
  onStart?: () => void;
  onMove?: (x: number, y: number) => void;
  /** True: the drop was accepted, whoever handles it moves the tile. False: it glides back. */
  onDrop: (x: number, y: number) => boolean;
  onCancel?: () => void;
  reduced: boolean;
}

export function useTileDrag({ disabled = false, lift = true, onTap, onStart, onMove, onDrop, onCancel, reduced }: TileDragOptions) {
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);

  const release = (el: HTMLElement, glide: boolean) => {
    const from = el.style.transform;
    el.style.transform = '';
    el.classList.remove('is-lifted');
    if (glide && from && !reduced) {
      el.animate([{ transform: from }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1.15)' });
    }
  };

  const end = (e: PointerEvent<HTMLElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.moved) {
      if (cancelled) return; // the page scrolled instead
      liftedAt = performance.now();
      if (!disabled) onTap?.();
      return;
    }
    liftedAt = performance.now();
    const accepted = !cancelled && onDrop(e.clientX, e.clientY);
    if (!accepted) onCancel?.();
    if (lift) release(e.currentTarget, !accepted);
  };

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (disabled || drag.current || !e.isPrimary || e.button !== 0) return;
      drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const d = drag.current;
      if (!d || d.id !== e.pointerId) return;
      const x = e.clientX - d.x;
      const y = e.clientY - d.y;
      if (!d.moved) {
        if (Math.hypot(x, y) < TAP_PX) return;
        d.moved = true;
        onStart?.();
        if (lift) e.currentTarget.classList.add('is-lifted');
      }
      if (lift) {
        const tilt = reduced ? 0 : Math.max(-MAX_TILT_DEG, Math.min(MAX_TILT_DEG, x / 20));
        e.currentTarget.style.transform = `translate(${x}px,${y}px) rotate(${tilt}deg)`;
      }
      onMove?.(e.clientX, e.clientY);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => end(e, false),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => end(e, true),
    onClick: (e: MouseEvent<HTMLElement>) => {
      if (performance.now() - liftedAt < SAME_TOUCH_MS) {
        e.preventDefault();
        return;
      }
      if (!disabled) onTap?.();
    },
  };
}
