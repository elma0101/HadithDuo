/** The screen shared by reciting, the result and the session end: sky, header, content, characters and a fixed board. */
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { CharacterCue } from '../../logic/characterCues';
import { PuzzleCast } from '../puzzles/PuzzleCast';
import { SessionSky, SkyVeil } from '../puzzles/SessionSky';

/** What stays the same from one screen of a session to the next. */
export interface StageFrame {
  testId: string;
  /** 0 (night) to 1 (sunrise). */
  dawn: number;
  exit: { testId: string; label: string; onExit: () => void };
  /** The stars of the card, or a bar. */
  trail: React.ReactNode;
  count: { text: string; label: string };
  /** `data-*` attributes of the content. */
  data: Record<`data-${string}`, string | number>;
}

interface ReciteStageProps {
  frame: StageFrame;
  /** A new value moves the keyboard and the screen reader to the title. */
  focusKey: string;
  cast?: { cue: CharacterCue; lantern: { cue: Pick<CharacterCue, 'state' | 'rest' | 'key'>; glow: number } } | null;
  board: React.ReactNode;
  children: React.ReactNode;
}

/** Height of the fixed board, which grows and shrinks with its content. */
export function useHeight(ref: React.RefObject<HTMLElement | null>): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setHeight(el.offsetHeight);
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(el);
    return () => sizes.disconnect();
  }, [ref]);
  return height;
}

export const ReciteStage: React.FC<ReciteStageProps> = ({ frame, focusKey, cast, board, children }) => {
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLElement>(null);
  const boardRef = useRef<HTMLDivElement>(null);
  const height = useHeight(boardRef);

  useEffect(() => {
    root.current?.scrollIntoView({ block: 'start' });
  }, []);
  useEffect(() => {
    root.current?.querySelector<HTMLElement>('[data-stage-title]')?.focus({ preventScroll: true });
  }, [focusKey]);

  return (
    <div ref={root} data-testid={frame.testId} className="pz-stage">
      <SessionSky dawn={frame.dawn} />
      <header className="pz-top">
        <SkyVeil dawn={frame.dawn} />
        <button type="button" data-testid={frame.exit.testId} data-sound="back" aria-label={frame.exit.label} onClick={frame.exit.onExit} className="pz-exit">
          <X className="w-5 h-5" />
        </button>
        {frame.trail}
        <span className="pz-count" aria-label={frame.count.label}>
          {frame.count.text}
        </span>
      </header>
      <main ref={content} className="pz-main" {...frame.data} style={{ paddingBottom: `calc(${height + 32}px + var(--safe-bottom))` }}>
        {children}
      </main>
      {cast && <PuzzleCast cue={cast.cue} lantern={cast.lantern} streak={0} flares={0} up={Math.max(0, height - 16)} content={content} studentAway={false} />}
      <div ref={boardRef} className="pz-foot rc-board" data-open="">
        {board}
      </div>
    </div>
  );
};

/** Progress of a session of reviews: a bar of gold blocks. */
export const TrailBar: React.FC<{ value: number; max: number; label: string }> = ({ value, max, label }) => (
  <div className="rc-trail" role="progressbar" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
    <i style={{ width: `${(100 * value) / Math.max(1, max)}%` }} />
  </div>
);
