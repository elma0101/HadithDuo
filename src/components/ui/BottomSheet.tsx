/**
 * Bottom sheet (mobile UI §1): slides up over a dimmed screen. A real dialog: focus moves in,
 * stays in, and returns to the button that opened it. Closes with a downward drag (more than
 * 90 px, or a quick flick), a tap outside, Escape or the Android back button (sheetStack).
 * Content taller than 85% of the screen scrolls inside; a drag only starts from the top area
 * or when the content is scrolled to the top, and never from a `data-sheet-still` part (a wheel). On wide screens it is a centred dialog.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pushSheet } from './sheetStack';

const CLOSE_DISTANCE_PX = 90;
const FLICK_PX_PER_MS = 0.5;
const SHEET_MS = 320;
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function reducedMotion(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function wideScreen(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(min-width: 900px)').matches);
}

/** Everything outside the open sheets is inert (focus can't leave a dialog). */
let inertCount = 0;
function setAppInert(on: boolean): void {
  const root = document.getElementById('root');
  if (!root) return;
  inertCount = Math.max(0, inertCount + (on ? 1 : -1));
  root.inert = inertCount > 0;
}

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  /** Id of the sheet's title (or use `label`). */
  labelledBy?: string;
  label?: string;
  testId?: string;
  children: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({ open, onClose, labelledBy, label, testId, children }) => {
  const [present, setPresent] = useState(open);
  const [shown, setShown] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<Element | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const close = useCallback(() => onCloseRef.current(), []);

  // Mount, then slide in on the next frame; slide out, then unmount.
  useLayoutEffect(() => {
    if (open) {
      openerRef.current = document.activeElement;
      setPresent(true);
      return;
    }
    setShown(false);
    const t = window.setTimeout(() => setPresent(false), reducedMotion() ? 0 : SHEET_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!present || !open) return;
    // Apply the closed position first, so the change to open is animated.
    sheetRef.current?.getBoundingClientRect();
    setShown(true);
  }, [present, open]);

  // Dialog: inert app, focus in, back button, Escape; focus back to the opener on close.
  useEffect(() => {
    if (!present) return;
    setAppInert(true);
    const first = sheetRef.current?.querySelector<HTMLElement>('[data-sheet-focus]') ?? sheetRef.current;
    first?.focus({ preventScroll: true });
    const unregister = pushSheet(close);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      } else if (e.key === 'Tab' && sheetRef.current) {
        const items = [...sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        if (items.length === 0) {
          e.preventDefault();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && (document.activeElement === first || document.activeElement === sheetRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      unregister();
      setAppInert(false);
      const opener = openerRef.current;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
    };
  }, [present, close]);

  // Drag to close. Touch: from the top area, or from the content when it is scrolled to the
  // top and the finger moves down. Mouse: from the top area only.
  const drag = useRef<{ y0: number; dy: number; lastY: number; lastT: number; v: number; active: boolean; fromTop: boolean } | null>(null);
  const movedRef = useRef(false);

  const applyDrag = (dy: number | null) => {
    const el = sheetRef.current;
    if (!el) return;
    if (dy === null) {
      el.dataset.dragging = 'false';
      el.style.transform = '';
    } else {
      el.dataset.dragging = 'true';
      el.style.transform = `translateY(${dy}px)`;
    }
  };

  const startDrag = (y: number, target: EventTarget | null) => {
    drag.current = null;
    if (wideScreen()) return;
    if (target instanceof Element && target.closest('[data-sheet-still]')) return;
    const fromTop = target instanceof Element && Boolean(target.closest('[data-sheet-top]'));
    drag.current = { y0: y, dy: 0, lastY: y, lastT: performance.now(), v: 0, active: false, fromTop };
    movedRef.current = false;
  };

  const moveDrag = (y: number): boolean => {
    const d = drag.current;
    if (!d) return false;
    const dy = y - d.y0;
    const now = performance.now();
    d.v = (y - d.lastY) / Math.max(1, now - d.lastT);
    d.lastY = y;
    d.lastT = now;
    if (!d.active) {
      const atTop = (bodyRef.current?.scrollTop ?? 0) <= 0;
      if (dy > 6 && (d.fromTop || atTop)) d.active = true;
      else if (Math.abs(dy) > 6) {
        drag.current = null; // a scroll, not a drag
        return false;
      } else return false;
    }
    d.dy = Math.max(0, dy);
    movedRef.current = true;
    applyDrag(d.dy);
    return true;
  };

  const endDrag = () => {
    const d = drag.current;
    drag.current = null;
    // Only the click that ends this drag is ignored, never a later tap.
    window.setTimeout(() => {
      movedRef.current = false;
    }, 0);
    if (!d?.active) return;
    if (d.dy > CLOSE_DISTANCE_PX || (d.v > FLICK_PX_PER_MS && d.dy > 16)) {
      applyDrag(null);
      sheetRef.current!.style.transform = `translateY(${d.dy}px)`;
      requestAnimationFrame(() => {
        if (sheetRef.current) sheetRef.current.style.transform = '';
        close();
      });
    } else {
      applyDrag(null);
    }
  };

  // touchmove must be non-passive to stop the page from scrolling while dragging.
  useEffect(() => {
    const el = sheetRef.current;
    if (!el || !present) return;
    const onMove = (e: TouchEvent) => {
      if (moveDrag(e.touches[0].clientY)) e.preventDefault();
    };
    el.addEventListener('touchmove', onMove, { passive: false });
    return () => el.removeEventListener('touchmove', onMove);
  });

  if (!present) return null;

  return createPortal(
    <>
      <div className="ui-dim" data-open={shown} onClick={close} aria-hidden="true" data-testid="sheet-backdrop" data-sound={open ? 'back' : 'none'} />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
        dir="rtl"
        className="ui-sheet"
        data-open={shown}
        data-testid={testId ?? 'bottom-sheet'}
        onTouchStart={(e) => startDrag(e.touches[0].clientY, e.target)}
        onTouchEnd={endDrag}
        onTouchCancel={endDrag}
        onPointerDown={(e) => {
          if (e.pointerType !== 'mouse') return;
          if (!(e.target instanceof Element) || !e.target.closest('[data-sheet-top]')) return;
          startDrag(e.clientY, e.target);
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') moveDrag(e.clientY);
        }}
        onPointerUp={(e) => {
          if (e.pointerType === 'mouse') endDrag();
        }}
        onClickCapture={(e) => {
          // A drag never also taps the button under the finger.
          if (movedRef.current) {
            e.stopPropagation();
            e.preventDefault();
            movedRef.current = false;
          }
        }}
      >
        <div className="ui-sheet-grip" data-sheet-top aria-hidden="true" />
        <div ref={bodyRef} className="ui-sheet-body">
          {children}
        </div>
      </div>
    </>,
    document.body
  );
};
