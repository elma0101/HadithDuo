/**
 * The student and the lantern on their rug, on the clouds. They move up with the board and
 * fade out when the card needs their place: they never cover text.
 */
import React, { useLayoutEffect, useState, type RefObject } from 'react';
import type { CharacterCue } from '../../logic/characterCues';
import { PixelCharacter } from '../PixelCharacter';

/** From the bottom of the screen to the characters' heads, at rest. */
const CAST_TOP_PX = 34 + 104;
const CLEARANCE_PX = 8;

interface PuzzleCastProps {
  cue: CharacterCue;
  /** Right first answers in a row. */
  streak: number;
  /** Counts right answers: each one makes the lantern flare. */
  flares: number;
  /** Space taken at the bottom by the board or the button. */
  up: number;
  /** The puzzle, whose `data-solid` parts must stay uncovered. */
  content: RefObject<HTMLElement | null>;
  /** The student is on the staircase. */
  studentAway: boolean;
  /** Reciting and the session end: the lantern listens, thinks or celebrates, with its own glow. */
  lantern?: { cue: Pick<CharacterCue, 'state' | 'rest' | 'key'>; glow: number; testId?: string };
}

export const PuzzleCast: React.FC<PuzzleCastProps> = ({ cue, streak, flares, up, content, studentAway, lantern }) => {
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const root = content.current;
    if (!root) return;
    const measure = () => {
      const bottoms = [...root.querySelectorAll('[data-solid]:not(.is-lifted)')].map((el) => el.getBoundingClientRect().bottom);
      setFits(Math.max(0, ...bottoms) < window.innerHeight - CAST_TOP_PX - CLEARANCE_PX - up);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(root);
    const changes = new MutationObserver(measure);
    changes.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-solid', 'data-state'] });
    // The page rises into place: its first position is not its last.
    root.addEventListener('animationend', measure);
    window.addEventListener('resize', measure);
    // The page or a container around it (review preview) may scroll.
    document.addEventListener('scroll', measure, { passive: true, capture: true });
    return () => {
      sizes.disconnect();
      changes.disconnect();
      root.removeEventListener('animationend', measure);
      window.removeEventListener('resize', measure);
      document.removeEventListener('scroll', measure, { capture: true });
    };
  }, [content, up]);

  const glow = lantern?.glow ?? Math.max(1, Math.min(3, streak + 1));
  return (
    <div
      className="pz-cast"
      aria-hidden="true"
      data-testid="session-character"
      data-character-state={cue.state}
      data-hidden={!fits || undefined}
      style={{ transform: `translateY(${-up}px)` }}
    >
      <div className="pz-glow" data-size={glow} data-testid="lantern-glow">
        <i key={flares} data-flare={flares > 0 || undefined} />
      </div>
      {!studentAway && (
        <div className="pz-student">
          <PixelCharacter who={cue.who} state={cue.state} rest={cue.rest} playKey={cue.key} size={112} />
        </div>
      )}
      <div className="pz-lantern" data-testid={lantern?.testId} data-character-state={lantern?.cue.state}>
        <PixelCharacter
          who="lantern"
          state={lantern?.cue.state ?? (flares > 0 ? 'happy' : 'idle')}
          rest={lantern?.cue.rest ?? 'idle'}
          playKey={lantern?.cue.key ?? `flare-${flares}`}
          size={112}
        />
      </div>
      <div className="pz-rug" />
    </div>
  );
};
