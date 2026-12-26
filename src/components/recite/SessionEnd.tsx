/** The end of a session at sunrise: a gold star per passage, three gold bars and the road to the next hadith. */
import React, { useEffect, useRef, useState } from 'react';
import type { CharacterCue } from '../../logic/characterCues';
import { pointsNoun } from '../../logic/countedNouns';
import { usePrefersReducedMotion } from '../PixelCharacter';
import { PixelGoldButton } from '../puzzles/PixelGoldButton';
import { PuzzleCast } from '../puzzles/PuzzleCast';
import { SessionSky } from '../puzzles/SessionSky';
import { formatNumber, percentText, plusText } from '../../logic/numbers';

const MAX_STARS = 6;
const STONES = 5;
const ACTION_UP_PX = 58;
/** The link under the gold button. */
const LINK_PX = 48;

const Star: React.FC<{ lit: boolean; delay?: number }> = ({ lit, delay }) => (
  <span className="rc-star">
    <img src="/path/star-locked-base.png" alt="" />
    <img src="/path/star-locked-face.png" alt="" />
    {lit && (
      <>
        <img className={delay === undefined ? '' : 'is-new'} style={{ animationDelay: `${delay ?? 0}s` }} src="/path/star-learned-base.png" alt="" />
        <img className={delay === undefined ? '' : 'is-new'} style={{ animationDelay: `${delay ?? 0}s` }} src="/path/star-learned-face.png" alt="" />
      </>
    )}
  </span>
);

/** Counts up to `target` in about a second; the final number at once with reduced motion. */
function useCountUp(target: number, reduced: boolean): number {
  const [shown, setShown] = useState(reduced ? target : 0);
  useEffect(() => {
    if (reduced || target <= 0) {
      setShown(target);
      return;
    }
    let step = 0;
    const id = window.setInterval(() => {
      step += 1;
      setShown(Math.round((target * Math.min(step, 16)) / 16));
      if (step >= 16) window.clearInterval(id);
    }, 60);
    return () => window.clearInterval(id);
  }, [target, reduced]);
  return shown;
}

export interface SessionEndProps {
  testId: string;
  title: string;
  /** Finished passages: one star each. */
  stars: number;
  /** The line under the title, before the points. */
  summary: string;
  points?: number;
  bars: { label: string; value: number; testId?: string }[];
  /** What is missing before the next hadith opens; `done` from 0 to 1. */
  road?: { line: string; done: number } | null;
  notes?: { text: string; testId?: string }[];
  charactersEnabled: boolean;
  lantern: Pick<CharacterCue, 'state' | 'rest' | 'key'>;
  lanternTestId: string;
  button: { testId: string; onClick: () => void };
  /** The way forward, as the gold button; returning to the path becomes a link under it. */
  next?: { label: string; testId: string; onClick: () => void } | null;
}

export const SessionEnd: React.FC<SessionEndProps> = (p) => {
  const reduced = usePrefersReducedMotion();
  const content = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [filled, setFilled] = useState(reduced);
  const points = useCountUp(p.points ?? 0, reduced);
  const shown = Math.min(MAX_STARS, p.stars);
  const cheering = p.lantern.state === 'celebrate';

  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
    const id = window.setTimeout(() => setFilled(true), 500);
    return () => window.clearTimeout(id);
  }, []);

  const lit = p.road ? Math.max(1, Math.min(STONES - 1, Math.round(p.road.done * STONES))) : 0;
  return (
    <div className="pz-stage">
      <SessionSky dawn={1} />
      <main ref={content} data-testid={p.testId} className={`pz-main rc-end ${p.next ? 'has-next' : ''}`}>
        {shown > 0 && (
          <div className={`rc-stars ${p.stars > 4 ? 'is-many' : ''}`} aria-hidden="true" data-testid="session-stars" data-solid="">
            {Array.from({ length: shown }, (_, i) => (
              <Star key={i} lit delay={0.25 + i * 0.22} />
            ))}
            {p.stars > shown && <b>{plusText(p.stars - shown)}</b>}
          </div>
        )}
        <h1 ref={title} tabIndex={-1}>
          {p.title}
        </h1>
        <p className="rc-sub" data-solid="" hidden={!p.summary && !p.points}>
          {p.summary}
          {Boolean(p.points) && (
            <>
              {p.summary && '، '}
              <span aria-hidden="true">
                {plusText(points)} {pointsNoun(p.points!)}
              </span>
              <span className="sr-only">
                {formatNumber(p.points!)} {pointsNoun(p.points!)}
              </span>
            </>
          )}
        </p>
        <div className="pz-obj pz-page rc-bars" data-solid="">
          {p.bars.map((bar) => (
            <div key={bar.label}>
              <span>{bar.label}</span>
              <u aria-hidden="true">
                <i style={{ width: filled ? `${bar.value}%` : 0 }} />
              </u>
              <b data-testid={bar.testId}>{percentText(bar.value)}</b>
            </div>
          ))}
        </div>
        {p.road && (
          <div data-testid="current-hadith-requirement" data-solid="">
            <div className="rc-road" aria-hidden="true">
              <Star lit />
              {Array.from({ length: STONES }, (_, i) => (
                <s key={i} data-lit={i < lit || undefined} />
              ))}
              <Star lit={false} />
            </div>
            <p className="rc-sub">{p.road.line}</p>
          </div>
        )}
        {p.notes?.map((note) => (
          <p key={note.text} className="rc-sub is-quiet" data-testid={note.testId} data-solid="">
            {note.text}
          </p>
        ))}
      </main>
      {p.charactersEnabled && (
        <PuzzleCast
          cue={{ who: 'student', state: cheering ? 'happy' : 'idle', rest: 'idle', line: null, key: 'session-end' }}
          lantern={{ cue: p.lantern, glow: cheering ? 3 : 1, testId: p.lanternTestId }}
          streak={0}
          flares={cheering ? 1 : 0}
          up={ACTION_UP_PX + (p.next ? LINK_PX : 0)}
          content={content}
          studentAway={false}
        />
      )}
      <div className="pz-action">
        {p.next ? (
          <>
            <PixelGoldButton data-testid={p.next.testId} onClick={p.next.onClick}>
              {p.next.label}
            </PixelGoldButton>
            <button type="button" data-sound="back" className="rc-link rc-back" data-testid={p.button.testId} onClick={p.button.onClick}>
              العودة إلى المسار
            </button>
          </>
        ) : (
          <PixelGoldButton data-testid={p.button.testId} onClick={p.button.onClick}>
            العودة إلى المسار
          </PixelGoldButton>
        )}
      </div>
    </div>
  );
};
