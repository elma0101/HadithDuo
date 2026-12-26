/** The screen of one step of a new card: sky, stars, title, puzzle, characters and board. */
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { characterCue, type SessionSituation } from '../../logic/characterCues';
import { useCueMemory } from '../CharacterRow';
import { PuzzleCast } from './PuzzleCast';
import { PuzzleFooter, type PuzzleBoard } from './PuzzleFooter';
import { SessionSky, SkyVeil } from './SessionSky';
import { StepPips } from './StepPips';
import { formatNumber } from '../../logic/numbers';

interface NewCardStageProps {
  stepKey: string;
  title: string;
  labels: string[];
  current: number;
  /** The current step is finished (its star is lit and the sky has moved). */
  finished: boolean;
  card: { id: string; tier: number; step: string; name: string };
  /** Cards of the session. */
  position: number;
  total: number;
  /** What the student reacts to; the rules are in logic/characterCues.ts. */
  situation: SessionSituation;
  charactersEnabled: boolean;
  /** Counts the checks: the same reaction twice plays twice. */
  event: number;
  streak: number;
  flares: number;
  studentAway?: boolean;
  board: PuzzleBoard | null;
  onContinue: () => void;
  /** A main button at the bottom, when the step has one. */
  action?: React.ReactNode;
  /** Read aloud by screen readers when it changes. */
  announcement: string;
  onExit: () => void;
  children: React.ReactNode;
}

const ACTION_UP_PX = 58;

export const NewCardStage: React.FC<NewCardStageProps> = (p) => {
  const [boardHeight, setBoardHeight] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const cue = useCueMemory((memory) => characterCue(p.situation, memory));
  const done = p.current + (p.finished ? 1 : 0);

  // A new step starts at its top, and the keyboard starts from its title.
  useEffect(() => {
    root.current?.scrollIntoView({ block: 'start' });
    title.current?.focus({ preventScroll: true });
  }, [p.stepKey]);

  const up = boardHeight > 0 ? boardHeight - 16 : p.action ? ACTION_UP_PX : 0;
  return (
    <div ref={root} data-testid="flashcard-session-view" className="pz-stage">
      <SessionSky dawn={done / p.labels.length} />
      <header className="pz-top">
        <SkyVeil dawn={done / p.labels.length} />
        <button type="button" data-testid="flashcard-exit-btn" data-sound="back" aria-label="إغلاق الجلسة والعودة إلى المسار" onClick={p.onExit} className="pz-exit">
          <X className="w-5 h-5" />
        </button>
        <StepPips labels={p.labels} done={done} current={p.current} />
        <span className="pz-count" aria-label={`المقطع ${formatNumber(p.position)} من ${formatNumber(p.total)}`}>
          {formatNumber(p.position)}/{formatNumber(p.total)}
        </span>
      </header>
      <main
        ref={content}
        className="pz-main"
        data-testid="flashcard-card"
        data-card-id={p.card.id}
        data-card-tier={p.card.tier}
        data-card-step={p.card.step}
        data-card-revealed="false"
        style={{ paddingBottom: boardHeight > 0 ? boardHeight + 24 : p.action ? 96 : 24 }}
      >
        <span className="sr-only" data-testid="flashcard-tier-badge">
          {p.card.name}
        </span>
        <h1 ref={title} tabIndex={-1} className="pz-title">
          {p.title}
        </h1>
        <React.Fragment key={p.stepKey}>{p.children}</React.Fragment>
      </main>
      {p.charactersEnabled && <PuzzleCast cue={{ ...cue, key: `${cue.key}|${p.event}` }} streak={p.streak} flares={p.flares} up={up} content={content} studentAway={Boolean(p.studentAway)} />}
      {p.action && <div className="pz-action">{p.action}</div>}
      <PuzzleFooter board={p.board} onContinue={p.onContinue} onHeight={setBoardHeight} />
      <p className="sr-only" aria-live="polite" data-testid="puzzle-announcement">
        {p.announcement}
      </p>
    </div>
  );
};
