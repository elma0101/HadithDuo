/**
 * A page that slides in from the left over the tabs (settings, reader). Closed pages are
 * `visibility: hidden` and inert, so nothing in them can take focus or scroll the app sideways.
 */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { SessionSky } from '../puzzles/SessionSky';
import { PixelIcon } from '../ui/PixelIcon';

const MOVE_MS = 280;
/** The tabs and pages sit just after nightfall, low enough that the moon is above the screen. */
export const TABS_DAWN = 0.25;

interface PushPageProps {
  open: boolean;
  label: string;
  testId: string;
  /** With a title, the page gets a header with a back button and scrolls; without, the content does both itself. */
  title?: string;
  onBack?: () => void;
  /** Where focus goes back on close when the opener is unknown (taps don't focus buttons on iOS). */
  returnFocusTo?: string;
  children: React.ReactNode;
}

export const PushPage: React.FC<PushPageProps> = ({ open, label, testId, title, onBack, returnFocusTo, children }) => {
  // Keep the content while sliding out.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const pageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (open) {
      setMounted(true);
      return;
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), MOVE_MS);
    return () => window.clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open || !mounted) return;
    // Apply the closed position first, so the change to open is animated.
    pageRef.current?.getBoundingClientRect();
    setShown(true);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [open, mounted]);

  // Focus moves in once the page is visible, and back to the opener when it closes.
  // Read during render: by commit time the tabs are inert and have dropped focus.
  const openerRef = useRef<Element | null>(null);
  const wasOpen = useRef(open);
  if (open && !wasOpen.current && typeof document !== 'undefined') openerRef.current = document.activeElement;
  wasOpen.current = open;
  useEffect(() => {
    if (shown) {
      (backRef.current ?? pageRef.current)?.focus({ preventScroll: true });
      return;
    }
    if (open) return;
    const opener = openerRef.current;
    const target =
      opener instanceof HTMLElement && opener !== document.body && opener.isConnected
        ? opener
        : returnFocusTo
        ? document.querySelector<HTMLElement>(returnFocusTo)
        : null;
    if (target && !target.closest('[inert]')) target.focus({ preventScroll: true });
  }, [shown, open, returnFocusTo]);

  return (
    <div
      ref={pageRef}
      role="region"
      aria-label={label}
      tabIndex={-1}
      className="ui-push"
      data-open={shown}
      data-testid={testId}
      inert={!open}
    >
      {mounted && (
        <>
          <SessionSky dawn={TABS_DAWN} calm still={!shown} />
          {title && (
            <header className="ui-push-head ui-column">
              <button ref={backRef} type="button" className="ui-icon-btn tb-board" aria-label="رجوع" data-testid={`${testId}-back`} data-sound="back" onClick={onBack}>
                <PixelIcon name="i-back" />
              </button>
              <h1 className="tb-ink">{title}</h1>
            </header>
          )}
          {title ? (
            <div ref={scrollRef} className="ui-push-scroll">
              {children}
            </div>
          ) : (
            children
          )}
        </>
      )}
    </div>
  );
};
