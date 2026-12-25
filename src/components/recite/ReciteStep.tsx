/** Reciting from memory: the cues on the page, the characters on their rug and the microphone. */
import React from 'react';
import { useRecitationFlow, type RecitationFlowOptions, type RecitationPhase } from '../../hooks/useRecitationFlow';
import type { CharacterCue, CueMemory } from '../../logic/characterCues';
import { toArabicDigits } from '../../logic/manuscriptMap';
import { useCueMemory } from '../CharacterRow';
import { HadithPage } from '../puzzles/HadithPage';
import { RecitationBoard } from './RecitationBoard';
import { ReciteStage, type StageFrame } from './ReciteStage';

const TITLES: Partial<Record<RecitationPhase, string>> = {
  requesting: 'بانتظار إذن الميكروفون…',
  recording: 'السراج يستمع إليك',
  analysing: 'لحظة، نراجع تسميعك',
};

function countdown(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return toArabicDigits(`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`);
}

interface ReciteStepProps extends RecitationFlowOptions {
  frame: StageFrame;
  title: string;
  subtitle: string;
  charactersEnabled: boolean;
  cueOf: (memory: CueMemory) => CharacterCue & { memory: CueMemory };
  revealTestId: string;
  onReveal: () => void;
  children: React.ReactNode;
}

export const ReciteStep: React.FC<ReciteStepProps> = ({ frame, title, subtitle, charactersEnabled, cueOf, revealTestId, onReveal, children, ...options }) => {
  const flow = useRecitationFlow(options);
  const cue = useCueMemory(cueOf);
  const { phase, level } = flow;
  const recording = phase === 'recording';
  const lantern = recording ? 'listen' : phase === 'analysing' ? 'think' : 'idle';
  const glow = recording ? (level > 0.6 ? 3 : level > 0.25 ? 2 : 1) : phase === 'analysing' ? 2 : 1;
  return (
    <ReciteStage
      frame={frame}
      focusKey={phase === 'checking' ? 'idle' : phase}
      cast={charactersEnabled ? { cue, lantern: { cue: { state: lantern, rest: lantern, key: lantern }, glow } } : null}
      board={<RecitationBoard flow={flow} revealTestId={revealTestId} onReveal={onReveal} />}
    >
      <div className="pz-title rc-title">
        <h1 data-stage-title="" tabIndex={-1}>
          {TITLES[phase] ?? title}
        </h1>
        {recording ? (
          <small data-testid="recitation-countdown" aria-label="الوقت المتبقي">
            {countdown(flow.remainingMs)}
          </small>
        ) : (
          <small>{subtitle}</small>
        )}
      </div>
      {children}
    </ReciteStage>
  );
};

/** The opening words in ink, then one rosette for each hidden word. */
export const OpeningPage: React.FC<{ shown: React.ReactNode; shownTestId: string; total: number; hidden: number; foot?: React.ReactNode }> = ({ shown, shownTestId, total, hidden, foot }) => (
  <HadithPage words={total}>
    <p className="pz-had">
      <span data-testid={shownTestId}>{shown}</span>{' '}
      {Array.from({ length: hidden }, (_, i) => (
        <React.Fragment key={i}>
          <i className="rc-rose" aria-hidden="true" />{' '}
        </React.Fragment>
      ))}
      <span className="sr-only">ثم أكمل من ذاكرتك</span>
    </p>
    {foot}
  </HadithPage>
);
