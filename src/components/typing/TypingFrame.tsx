/**
 * The screen shared by the steps of the typing challenge: the top and the bottom never move, the
 * page scrolls between them. It is as tall as what the phone keyboard leaves visible.
 */
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { CharacterCue } from '../../logic/characterCues';
import { PuzzleCast } from '../puzzles/PuzzleCast';
import { PuzzleFooter, type PuzzleBoard } from '../puzzles/PuzzleFooter';
import { SessionSky } from '../puzzles/SessionSky';
import { StepPips } from '../puzzles/StepPips';
import { useHeight } from '../recite/ReciteStage';

/** From the bottom of the screen to the rug, less the few pixels it stands above the board. */
const RUG_PX = 30;

export interface VisibleArea {
  top: number;
  height: number;
}

const visibleArea = (): VisibleArea => {
  const v = window.visualViewport;
  // A page enlarged with two fingers is not a keyboard.
  return v && v.scale <= 1.01 ? { top: v.offsetTop, height: v.height } : { top: 0, height: window.innerHeight };
};

function useVisibleArea(): VisibleArea {
  const [area, setArea] = useState(visibleArea);
  useEffect(() => {
    const sync = () => setArea((a) => { const b = visibleArea(); return a.top === b.top && a.height === b.height ? a : b; });
    sync();
    const v = window.visualViewport;
    window.addEventListener('resize', sync);
    v?.addEventListener('resize', sync);
    v?.addEventListener('scroll', sync);
    return () => {
      window.removeEventListener('resize', sync);
      v?.removeEventListener('resize', sync);
      v?.removeEventListener('scroll', sync);
    };
  }, []);
  return area;
}

/** Scrolls `box` so that `el` is about a third from its top, unless it is already in its upper half. */
export function follow(el: Element | null, box: HTMLElement | null, reduced: boolean): void {
  if (!el || !box) return;
  const y = el.getBoundingClientRect().top - box.getBoundingClientRect().top;
  if (y >= 40 && y <= box.clientHeight * 0.55) return;
  box.scrollTo({ top: box.scrollTop + y - box.clientHeight * 0.36, behavior: reduced ? 'auto' : 'smooth' });
}

interface TypingFrameProps {
  /** A new value starts at the top, with the keyboard on the title. */
  stepKey: string;
  testId: string;
  title: string;
  line?: string;
  /** The three steps of level 1; without them the top has only the close button. */
  steps?: { labels: string[]; done: number; current: number } | null;
  dawn: number;
  cast: { cue: CharacterCue; streak: number; flares: number } | null;
  bottom?: React.ReactNode;
  board?: PuzzleBoard | null;
  onContinue?: () => void;
  /** The typing step keeps the keyboard on its strip. */
  ownsFocus?: boolean;
  onResize?: () => void;
  scroller: React.RefObject<HTMLDivElement | null>;
  onExit: () => void;
  children: React.ReactNode;
}

export const TypingFrame: React.FC<TypingFrameProps> = (p) => {
  const area = useVisibleArea();
  const content = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const bottomHeight = useHeight(bottom);
  const [boardHeight, setBoardHeight] = useState(0);

  useEffect(() => {
    p.scroller.current?.scrollTo(0, 0);
    if (!p.ownsFocus) title.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.stepKey]);
  const { onResize } = p;
  useEffect(() => {
    onResize?.();
  }, [area.height, bottomHeight, onResize]);

  const under = Math.max(0, window.innerHeight - area.top - area.height);
  const up = under + (boardHeight > 0 ? boardHeight - 16 : bottomHeight > 0 ? bottomHeight - RUG_PX : 0);
  return (
    <div className="pz-stage ty-stage" data-testid={p.testId} style={{ top: area.top, height: area.height }}>
      <SessionSky calm dawn={p.dawn} />
      <header className="ty-top">
        <button type="button" data-testid="typing-exit-btn" data-sound="back" aria-label="إغلاق الدرس" onClick={p.onExit} className="pz-exit">
          <X className="w-5 h-5" />
        </button>
        {p.steps && <StepPips {...p.steps} />}
      </header>
      <div className="pz-title rc-title ty-title">
        <h1 ref={title} tabIndex={-1}>
          {p.title}
        </h1>
        {p.line !== undefined && (
          <small role="status" data-testid="typing-line">
            {p.line || '\u00a0'}
          </small>
        )}
      </div>
      <div ref={p.scroller} className="ty-scroll">
        <main ref={content} className="pz-main" style={boardHeight > 0 ? { paddingBottom: boardHeight + 24 } : undefined}>
          {p.children}
        </main>
      </div>
      {p.bottom && (
        <div className="ty-bottom">
          <div ref={bottom}>{p.bottom}</div>
        </div>
      )}
      {p.cast && <PuzzleCast {...p.cast} up={up} content={content} studentAway={false} />}
      {p.onContinue && <PuzzleFooter board={p.board ?? null} onContinue={p.onContinue} onHeight={setBoardHeight} />}
    </div>
  );
};
