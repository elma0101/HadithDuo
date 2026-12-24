/** Small motion helpers of the puzzles. Every one of them does nothing with reduced motion. */
import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

/** Timers that stop when the puzzle leaves the screen; with reduced motion they are almost immediate. */
export function useLater(reduced: boolean): (ms: number, fn: () => void) => void {
  const timers = useRef(new Set<number>());
  useEffect(() => {
    const set = timers.current;
    return () => {
      set.forEach((id) => window.clearTimeout(id));
      set.clear();
    };
  }, []);
  return useCallback(
    (ms, fn) => {
      const id = window.setTimeout(() => {
        timers.current.delete(id);
        fn();
      }, reduced ? Math.min(ms, 40) : ms);
      timers.current.add(id);
    },
    [reduced]
  );
}

/**
 * Elements marked `data-flip="id"` glide from where they were to where React puts them next.
 * Call the returned function just before the state change; an element may change its parent.
 */
export function useGlide(root: RefObject<HTMLElement | null>, reduced: boolean, ms = 300): () => void {
  const before = useRef<Map<string, DOMRect> | null>(null);
  const focused = useRef<string | null>(null);
  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from || !root.current) return;
    for (const el of root.current.querySelectorAll<HTMLElement>('[data-flip]')) {
      const id = el.dataset.flip!;
      const a = from.get(id);
      // A tile that moved to another place is a new element: the keyboard focus goes with it.
      if (focused.current === id && document.activeElement !== el) el.focus({ preventScroll: true });
      if (!a || reduced) continue;
      const b = el.getBoundingClientRect();
      const dx = a.left + a.width / 2 - (b.left + b.width / 2);
      const dy = a.top + a.height / 2 - (b.top + b.height / 2);
      if (Math.abs(dx) + Math.abs(dy) < 1) continue;
      el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }], {
        duration: ms,
        easing: 'cubic-bezier(.2,.9,.3,1.1)',
      });
    }
    focused.current = null;
  });
  return useCallback(() => {
    if (!root.current) return;
    before.current = new Map(
      [...root.current.querySelectorAll<HTMLElement>('[data-flip]')].map((el) => [el.dataset.flip!, el.getBoundingClientRect()])
    );
    const active = document.activeElement as HTMLElement | null;
    focused.current = active && root.current.contains(active) ? active.dataset.flip ?? null : null;
  }, [root]);
}

/** Small lights leave the edges of an object, outwards: never over its text, gone in 0.7 s. */
export function sparkAround(el: Element | null, count: number, reduced: boolean): void {
  if (!el || reduced) return;
  const r = el.getBoundingClientRect();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.2;
    // On the border of the box, in this direction.
    const [cx, cy] = [Math.cos(angle), Math.sin(angle)];
    const reach = Math.min(r.width / 2 / Math.max(0.001, Math.abs(cx)), r.height / 2 / Math.max(0.001, Math.abs(cy)));
    const s = document.createElement('i');
    s.className = 'pz-spark';
    s.style.left = `${r.left + r.width / 2 + cx * reach - 3}px`;
    s.style.top = `${r.top + r.height / 2 + cy * reach - 3}px`;
    s.style.setProperty('--x', `${Math.round((cx * 34) / 6) * 6}px`);
    s.style.setProperty('--y', `${Math.round((cy * 34) / 6) * 6}px`);
    document.body.append(s);
    window.setTimeout(() => s.remove(), 720);
  }
}

/** Is a point inside a box, or within `margin` px of it? */
export function isNear(x: number, y: number, box: DOMRect, margin: number): boolean {
  return x > box.left - margin && x < box.right + margin && y > box.top - margin && y < box.bottom + margin;
}
