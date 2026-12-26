/** «تحدي الكتابة»: listen, meaning and typing for level 1; typing alone for the other levels; then the end of the level. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ComprehensionExercise, HadithStage } from '../../data/hadithJibril';
import { summaryLanternCue, type CharacterCue } from '../../logic/characterCues';
import { deterministicShuffle, formatHadithText } from '../../logic/lessonEngine';
import type { MnemonicTier, MnemonicTierEvaluation } from '../../logic/mnemonicEngine';
import { checkChoice, NEW_PUZZLE_ATTEMPT } from '../../logic/puzzleAttempts';
import type { VoiceId, VoiceSource } from '../../logic/speechPrompt';
import { levelEndLines } from '../../logic/typingRun';
import { splitArabicWords } from '../../logic/wordTimestamps';
import { pressSound } from '../../utils/buttonSounds';
import { playSoundEffect } from '../../utils/sound';
import { usePrefersReducedMotion } from '../PixelCharacter';
import { ListenAudioButton, ListenStep, VoiceNote } from '../puzzles/ListenStep';
import { MeaningPuzzle } from '../puzzles/MeaningPuzzle';
import { PixelGoldButton } from '../puzzles/PixelGoldButton';
import type { PuzzleBoard } from '../puzzles/PuzzleFooter';
import { SessionEnd } from '../recite/SessionEnd';
import { tapLight } from '../ui/haptics';
import { follow, TypingFrame } from './TypingFrame';
import { TypingStep } from './TypingStep';
import { usePassageVoice } from './usePassageVoice';

const STEPS = ['الاستماع', 'المعنى', 'الكتابة'];
const stepsAt = (current: number, finished = false) => ({ labels: STEPS, current, done: current + (finished ? 1 : 0) });
const student = (state: 'idle' | 'happy', key: string): CharacterCue => ({ who: 'student', state, rest: 'idle', line: null, key });

interface TypingChallengeProps {
  stage: HadithStage;
  nextStage: HadithStage | null;
  tier: MnemonicTier;
  soundEnabled: boolean;
  autoReadVoice: boolean;
  tashkeelEnabled: boolean;
  charactersEnabled: boolean;
  voiceName: VoiceId;
  voiceSource: VoiceSource;
  onSwitchToFreeVoice: () => void;
  onVoiceActivityChange?: (active: boolean) => void;
  onCompleteTier: (evaluation: MnemonicTierEvaluation) => void;
  onLaunchTier: (tier: MnemonicTier) => void;
  onNextStage: () => void;
  onOpenReader: () => void;
  onExit: () => void;
}

const Listening: React.FC<TypingChallengeProps & { reduced: boolean; onStart: () => void }> = (p) => {
  const { stage } = p;
  const scroller = useRef<HTMLDivElement>(null);
  const words = useMemo(() => splitArabicWords(formatHadithText(stage.text, p.tashkeelEnabled)), [stage.text, p.tashkeelEnabled]);
  const voice = usePassageVoice({
    id: stage.id,
    text: stage.text,
    words,
    voiceName: p.voiceName,
    voiceSource: p.voiceSource,
    auto: p.soundEnabled && p.autoReadVoice,
    onActivity: p.onVoiceActivityChange,
  });
  const { activeWord } = voice.audio;
  useEffect(() => {
    if (activeWord >= 0) follow(scroller.current?.querySelector(`[data-word-idx="${activeWord}"]`) ?? null, scroller.current, p.reduced);
  }, [activeWord, p.reduced]);

  const { onStart } = p;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.repeat || (e.target instanceof Element && e.target.closest('button'))) return;
      e.preventDefault();
      pressSound('main');
      onStart();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onStart]);

  return (
    <TypingFrame
      stepKey="listen"
      testId="typing-listen"
      title="استمع واقرأ بتركيز"
      line={stage.title}
      steps={stepsAt(0)}
      dawn={1 / 6}
      cast={p.charactersEnabled ? { cue: student('idle', 'listen'), streak: 0, flares: 0 } : null}
      scroller={scroller}
      onExit={p.onExit}
      bottom={
        <div className="ty-actions">
          {voice.error && <VoiceNote message={voice.error} onUseFreeVoice={voice.isRateLimit && p.voiceSource === 'gemini' ? p.onSwitchToFreeVoice : undefined} />}
          <ListenAudioButton testId="card-audio-pill" audio={voice.audio} disabled={!p.soundEnabled} onToggle={voice.toggle} />
          <PixelGoldButton data-testid="start-questions-btn" onClick={onStart}>
            ابدأ
          </PixelGoldButton>
        </div>
      }
    >
      <ListenStep words={words} audio={voice.audio} proseTestId="stage-preview-text" />
    </TypingFrame>
  );
};

const Meaning: React.FC<TypingChallengeProps & { reduced: boolean; question: ComprehensionExercise; onContinue: () => void }> = (p) => {
  const { question } = p;
  const scroller = useRef<HTMLDivElement>(null);
  const attempt = useRef(NEW_PUZZLE_ATTEMPT);
  const [solved, setSolved] = useState(false);
  const [board, setBoard] = useState<PuzzleBoard | null>(null);
  const [said, setSaid] = useState('');
  const options = useMemo(() => deterministicShuffle(question.options, question.id), [question]);
  return (
    <TypingFrame
      stepKey="meaning"
      testId="typing-meaning"
      title={question.instruction}
      steps={stepsAt(1, solved)}
      dawn={(solved ? 3 : 2) / 6}
      cast={p.charactersEnabled ? { cue: student(solved ? 'happy' : 'idle', `meaning-${solved}`), streak: 0, flares: solved ? 1 : 0 } : null}
      board={board}
      onContinue={p.onContinue}
      scroller={scroller}
      onExit={p.onExit}
    >
      <MeaningPuzzle
        options={options}
        format={(text) => formatHadithText(text, p.tashkeelEnabled)}
        reduced={p.reduced}
        onTouch={tapLight}
        onCheck={(option) => {
          const check = checkChoice(attempt.current, option === question.correctAnswer);
          attempt.current = check.attempt;
          playSoundEffect(check.result === 'right' ? 'correct' : 'wrong', p.soundEnabled);
          setSaid(check.result === 'right' ? 'إجابة صحيحة' : 'ليست هذه، جرّب غيرها');
          if (check.result === 'right') setSolved(true);
          return check;
        }}
        onDone={() => setBoard({ title: 'إجابة صحيحة', explanation: formatHadithText(question.explanation, p.tashkeelEnabled) })}
      />
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </TypingFrame>
  );
};

export const TypingChallenge: React.FC<TypingChallengeProps> = (p) => {
  const { stage, nextStage, tier } = p;
  const reduced = usePrefersReducedMotion();
  const question = useMemo(() => stage.exercises.find((e): e is ComprehensionExercise => e.type === 'comprehension'), [stage]);
  const [phase, setPhase] = useState<'listen' | 'meaning' | 'typing' | 'end'>(tier === 1 ? 'listen' : 'typing');
  const [end, setEnd] = useState<{ evaluation: MnemonicTierEvaluation; words: number; hints: number } | null>(null);
  const again = () => setPhase(tier === 1 && question ? 'meaning' : 'typing');

  if (phase === 'listen') return <Listening {...p} reduced={reduced} onStart={() => setPhase(question ? 'meaning' : 'typing')} />;
  if (phase === 'meaning' && question) return <Meaning {...p} reduced={reduced} question={question} onContinue={() => setPhase('typing')} />;
  if (phase === 'end' && end) {
    const { evaluation } = end;
    const clean = tier === 4 && evaluation.tier4CleanPassed;
    const { title, line } = levelEndLines(evaluation, end.words, end.hints);
    const next =
      tier < 4
        ? { label: 'المستوى التالي', testId: 'advance-next-tier-cta', onClick: () => p.onLaunchTier((tier + 1) as MnemonicTier) }
        : !clean
        ? { label: 'أعد هذا المستوى', testId: 'retry-tier4-clean-cta', onClick: again }
        : nextStage
        ? { label: 'المقطع التالي', testId: 'next-stage-cta', onClick: p.onNextStage }
        : { label: 'اقرأ الحديث كاملًا', testId: 'grand-complete-reader-cta', onClick: p.onOpenReader };
    return (
      <SessionEnd
        testId="tier-complete-summary"
        data={{ 'data-tier': tier, 'data-tier4-clean': String(clean) }}
        level={tier}
        title={title}
        stars={0}
        summary={line}
        bars={[
          { label: 'الدقة', value: evaluation.accuracyPct, testId: 'tier-summary-accuracy' },
          { label: 'إتقان المقطع', value: evaluation.masteryAwardedPct, testId: 'tier-summary-mastery' },
          ...(evaluation.coldRecallAccuracyPct !== null ? [{ label: 'المقطع السابق', value: evaluation.coldRecallAccuracyPct, testId: 'tier-summary-cold' }] : []),
        ]}
        charactersEnabled={p.charactersEnabled}
        lantern={summaryLanternCue(tier < 4 || clean)}
        lanternTestId="summary-lantern"
        next={next}
        button={{ testId: 'view-stages-path-btn', label: 'المسار', onClick: p.onExit }}
        again={tier < 4 || clean ? { label: 'أعد المستوى', testId: 'retry-tier-btn', onClick: again } : null}
      />
    );
  }
  return (
    <TypingStep
      stage={stage}
      tier={tier}
      tashkeel={p.tashkeelEnabled}
      soundEnabled={p.soundEnabled}
      charactersEnabled={p.charactersEnabled}
      reduced={reduced}
      steps={tier === 1 ? stepsAt(2) : null}
      dawn={3 / 6}
      onFinish={(evaluation, words, hints) => {
        p.onCompleteTier(evaluation);
        setEnd({ evaluation, words, hints });
        setPhase('end');
      }}
      onExit={p.onExit}
    />
  );
};
