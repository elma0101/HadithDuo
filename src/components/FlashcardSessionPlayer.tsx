import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { HADITH_STAGES } from '../data/hadithJibril';
import {
  DailySessionItem,
  FlashcardCardStep,
  FlashcardRating,
  formatIntervalLabelAr,
  getCardAnchorWords,
  getCardFirstLetterCueLine,
  getInitialFlashcardCardStep,
  getNewCardTrailSteps,
  getNextTrailStep,
  type SilentConfidenceTelemetry,
} from '../logic/flashcardEngine';
import { scheduleReview } from '../logic/spacing';
import {
  deterministicShuffle,
  formatHadithText,
  getScheduleDay,
  UserProgress,
} from '../logic/lessonEngine';
import { computeHadithMasteryMetrics } from '../logic/manuscriptMap';
import {
  checkChoice,
  checkOrder,
  NEW_PUZZLE_ATTEMPT,
  sameHadithWords,
  type PuzzleAttempt,
  type PuzzleCheck,
} from '../logic/puzzleAttempts';
import {
  buildWeightedWordTimings,
  computeOralSliceCutoffWordCount,
  findActiveWordIndex,
  splitArabicWords,
  WordTiming,
} from '../logic/wordTimestamps';
import { playButtonSound, pressSound } from '../utils/buttonSounds';
import { playSoundEffect } from '../utils/sound';
import {
  playArabicVoice,
  resumeVoicePlayback,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import { getHadith, JIBRIL_HADITH_ID } from '../content/registry';
import type { HadithRequirement } from '../logic/hadithProgress';
import { isMicrophoneOn, type RecitationFlowStatus } from '../hooks/useRecitationFlow';
import {
  getWeakWordIndices,
  isFlashcardRatingAllowed,
  lowerRecitationGrade,
  recitationGradeToFlashcardRating,
  type RecitationAssessment,
} from '../logic/recitationScoring';
import type { FlashcardRecitationSummary } from '../logic/flashcardEngine';
import { characterCue, summaryLanternCue, type SessionSituation } from '../logic/characterCues';
import { passagesPhrase, repeatedPassagesLine, reviewsLeftLine } from '../logic/countedNouns';
import { success as hapticSuccess, tapLight } from './ui/haptics';
import { usePrefersReducedMotion } from './PixelCharacter';
import { GapPuzzle } from './puzzles/GapPuzzle';
import { ListenStep } from './puzzles/ListenStep';
import { MeaningPuzzle } from './puzzles/MeaningPuzzle';
import { NewCardStage } from './puzzles/NewCardStage';
import { PixelGoldButton } from './puzzles/PixelGoldButton';
import type { PuzzleBoard } from './puzzles/PuzzleFooter';
import { StairsPuzzle, type PhraseTile } from './puzzles/StairsPuzzle';
import { StepPips } from './puzzles/StepPips';
import { ThreadPuzzle } from './puzzles/ThreadPuzzle';
import { HadithPage } from './puzzles/HadithPage';
import type { Lamp } from './recite/LampRating';
import { OpeningPage, ReciteStep } from './recite/ReciteStep';
import { TrailBar, type StageFrame } from './recite/ReciteStage';
import { ResultStep } from './recite/ResultStep';
import { SessionEnd } from './recite/SessionEnd';
import { formatNumber } from '../logic/numbers';

interface FlashcardSessionPlayerProps {
  progress: UserProgress;
  initialItems: DailySessionItem[];
  isExtraPractice?: boolean;
  /** Repeating a hadith on request: ratings do not move the review dates, so none is shown. */
  isRepeat?: boolean;
  onRateCard: (
    cardId: string,
    rating: FlashcardRating,
    telemetry?: SilentConfidenceTelemetry,
    recitation?: FlashcardRecitationSummary
  ) => void;
  /** The last passage was rated. */
  onFinished?: () => void;
  onVoiceActivityChange?: (active: boolean) => void;
  /** True while the microphone is recording (used to mute the Fajr ambience). */
  onRecitationRecordingChange?: (recording: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onOpenTypingChallenge?: () => void;
  /** What the current hadith still needs before the next one unlocks (summary hint). */
  currentHadithRequirement?: HadithRequirement | null;
  onStartChainBoss?: (hadithId: string) => void;
  onExit: () => void;
}

/** The four lamps, from asleep to shining. */
const RATINGS: readonly { id: FlashcardRating; label: string }[] = [
  { id: 'again', label: 'نسيتها' },
  { id: 'hard', label: 'بصعوبة' },
  { id: 'good', label: 'جيدة' },
  { id: 'easy', label: 'متقنة' },
];

const EXERCISE_STEPS: ReadonlySet<FlashcardCardStep> = new Set([
  'ex1_meaning',
  'ex2_fill_blank',
  'ex3_word_order',
  'ex4_spot_bridge',
]);

const STEP_TITLES: Partial<Record<FlashcardCardStep, string>> = {
  listen: 'استمع واقرأ بتركيز',
  ex2_fill_blank: 'أعد الكلمات إلى الصفحة',
  ex3_word_order: 'ابنِ الدرج بالترتيب',
  ex4_spot_bridge: 'مُدّ خيط النور إلى التتمّة',
};

const PRAISE = ['أحسنت!', 'إجابة صحيحة', 'ممتاز!'];

/** What the last check said: the student's reaction and the text for screen readers. */
interface Reaction {
  kind: 'none' | PuzzleCheck['result'];
  /** Counts the checks, so the same answer twice is two events. */
  count: number;
}

const NO_REACTION: Reaction = { kind: 'none', count: 0 };

const REACTION_TEXT: Record<Reaction['kind'], string> = {
  none: '',
  right: 'إجابة صحيحة',
  wrong: 'ليست هذه، جرّب غيرها',
  hint: 'العبارات المضيئة في مكانها، رتّب الباقي',
  settled: 'عادت العبارات إلى ترتيبها الصحيح',
};

const NEW_CARD_STEP_LABELS: { id: FlashcardCardStep; label: string }[] = [
  { id: 'listen', label: 'الاستماع' },
  { id: 'ex1_meaning', label: 'المعنى' },
  { id: 'ex2_fill_blank', label: 'الفراغ' },
  { id: 'ex3_word_order', label: 'الترتيب' },
  { id: 'ex4_spot_bridge', label: 'الربط' },
  { id: 'ex5_mnemonic', label: 'التسميع' },
];

export const FlashcardSessionPlayer: React.FC<FlashcardSessionPlayerProps> = ({
  progress,
  initialItems,
  isExtraPractice = false,
  isRepeat = false,
  onRateCard,
  onFinished,
  onVoiceActivityChange,
  onRecitationRecordingChange,
  onSwitchToFreeVoice,
  onOpenTypingChallenge,
  currentHadithRequirement = null,
  onStartChainBoss,
  onExit,
}) => {
  const [queue, setQueue] = useState<DailySessionItem[]>(() => initialItems);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedUniqueIds, setCompletedUniqueIds] = useState<string[]>([]);
  const [forgottenIds, setForgottenIds] = useState<string[]>([]);
  /** The total when the session began: what it has gained since is this session's points. */
  const [startXp] = useState(progress.xp);
  const [phase, setPhase] = useState<'active' | 'summary'>(() =>
    initialItems.length === 0 ? 'summary' : 'active'
  );

  const currentItem = queue[currentIndex] ?? null;
  // Spaced-repetition "today": local calendar day (+ dev offset).
  const today = getScheduleDay(progress);

  // Per-card progression step (Screen 1 Listen -> Ex1 -> Ex2 -> Ex3 -> Ex4; or Tier 2/3 on Day 2+)
  const [cardStep, setCardStep] = useState<FlashcardCardStep>(() =>
    initialItems[0] ? getInitialFlashcardCardStep(initialItems[0]) : 'listen'
  );
  const [revealed, setRevealed] = useState(false);

  // Exercises 1–4: the puzzles show, the player scores (logic/puzzleAttempts.ts).
  const attemptRef = useRef<PuzzleAttempt>(NEW_PUZZLE_ATTEMPT);
  const [reaction, setReaction] = useState<Reaction>(NO_REACTION);
  const [board, setBoard] = useState<PuzzleBoard | null>(null);
  // Right first answers in a row (the lantern's glow) and right answers so far (its flare). Not saved.
  const [streak, setStreak] = useState(0);
  const [flares, setFlares] = useState(0);
  const reducedMotion = usePrefersReducedMotion();

  // Voice playback state (used on Listen, Oral Pause-and-Complete & Revealed Check)
  const [voiceState, setVoiceState] = useState<VoicePlaybackState>({
    status: 'idle',
    activeKey: null,
    errorMessage: null,
  });
  const [playbackTimeSec, setPlaybackTimeSec] = useState(0);
  const [playbackDurationSec, setPlaybackDurationSec] = useState(0);
  const [exactWordTimings, setExactWordTimings] = useState<WordTiming[] | null>(null);
  const [maxReachedWordIndex, setMaxReachedWordIndex] = useState(-1);
  const [audioHasFinished, setAudioHasFinished] = useState(false);

  // Oral "Pause-and-Complete" Bridge state
  const [oralBridgeEnabled, setOralBridgeEnabled] = useState(false);
  const [oralPauseTriggered, setOralPauseTriggered] = useState(false);
  const [oralTextRevealed, setOralTextRevealed] = useState(false);

  // Silent confidence: hesitation is measured, and no timer is ever shown
  const stepStartMsRef = useRef<number>(
    typeof performance !== 'undefined' ? performance.now() : Date.now()
  );
  const hintsUsedRef = useRef<number>(0);
  const mistakesCountRef = useRef<number>(0);
  const recallElapsedMsRef = useRef<number>(0);

  // Voice recitation (optional): latest result shown with the text, plus the strictest
  // assessment of this card step, which caps the self-rating ("honest mastery").
  const [recitation, setRecitation] = useState<RecitationAssessment | null>(null);
  const [recitationCap, setRecitationCap] = useState<RecitationAssessment | null>(null);
  const [recitationStatus, setRecitationStatus] = useState<RecitationFlowStatus>('idle');
  const [recitationAttempt, setRecitationAttempt] = useState(0);
  const [recorderNotice, setRecorderNotice] = useState(false);

  const formatCardText = useCallback(
    (raw: string) => formatHadithText(raw, progress.tashkeelEnabled),
    [progress.tashkeelEnabled]
  );

  const formattedCurrentText = useMemo(
    () => (currentItem ? formatCardText(currentItem.card.text) : ''),
    [currentItem, formatCardText]
  );

  const cardWords = useMemo(
    () => splitArabicWords(formattedCurrentText),
    [formattedCurrentText]
  );
  const cardWordsLengthRef = useRef(cardWords.length);
  cardWordsLengthRef.current = cardWords.length;

  const effectiveWordTimings: WordTiming[] = useMemo(() => {
    if (exactWordTimings && exactWordTimings.length === cardWords.length) {
      return exactWordTimings;
    }
    if (cardWords.length > 0 && playbackDurationSec > 0) {
      return buildWeightedWordTimings(cardWords, playbackDurationSec);
    }
    return [];
  }, [exactWordTimings, cardWords, playbackDurationSec]);

  const activeWordIdx = useMemo(() => {
    if (voiceState.status !== 'playing') return -1;
    return findActiveWordIndex(effectiveWordTimings, playbackTimeSec);
  }, [voiceState.status, effectiveWordTimings, playbackTimeSec]);

  useEffect(() => {
    if (voiceState.status === 'playing' && activeWordIdx > maxReachedWordIndex) {
      setMaxReachedWordIndex(activeWordIdx);
    }
  }, [voiceState.status, activeWordIdx, maxReachedWordIndex]);

  const oralCutoffWordCount = useMemo(
    () => computeOralSliceCutoffWordCount(cardWords.length, 0.38),
    [cardWords.length]
  );

  const stopCardAudio = useCallback(() => {
    stopVoicePlayback();
    setPlaybackTimeSec(0);
    setOralPauseTriggered(false);
    setVoiceState({ status: 'idle', activeKey: null, errorMessage: null });
    onVoiceActivityChange?.(false);
  }, [onVoiceActivityChange]);

  const playCardVoice = useCallback(
    async (withOralPause = false) => {
      if (!currentItem || !progress.soundEnabled) return;
      setAudioHasFinished(false);
      setOralPauseTriggered(false);
      setMaxReachedWordIndex(-1);
      setPlaybackTimeSec(0);
      setPlaybackDurationSec(0);
      setExactWordTimings(null);

      await playArabicVoice({
        text: currentItem.card.text,
        keyId: `fc-${currentItem.card.id}`,
        styleMode: 'hadith',
        voiceName: progress.voiceName,
        voiceSource: progress.voiceSource,
        requestTimestamps: true,
        pauseAtRatio: withOralPause ? 0.38 : undefined,
        onPausedAtSlice: () => {
          setOralPauseTriggered(true);
          onVoiceActivityChange?.(false);
        },
        onStateChange: (next) => {
          setVoiceState(next);
          onVoiceActivityChange?.(next.status === 'playing' || next.status === 'loading');
        },
        onTimeUpdate: (curr: number, dur: number) => {
          setPlaybackTimeSec(curr);
          if (dur > 0) setPlaybackDurationSec(dur);
        },
        onTimestampsReady: (timings) => {
          setExactWordTimings(timings);
        },
        onEnded: () => {
          setAudioHasFinished(true);
          setOralPauseTriggered(false);
          setMaxReachedWordIndex(Math.max(0, cardWordsLengthRef.current - 1));
        },
      });
    },
    [
      currentItem,
      progress.soundEnabled,
      progress.voiceName,
      progress.voiceSource,
      onVoiceActivityChange,
    ]
  );

  const playCardVoiceRef = useRef(playCardVoice);
  playCardVoiceRef.current = playCardVoice;

  const resetExercise = useCallback(() => {
    attemptRef.current = NEW_PUZZLE_ATTEMPT;
    setReaction(NO_REACTION);
    setBoard(null);
  }, []);

  const resetSilentStepTimer = useCallback(() => {
    stepStartMsRef.current =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
  }, []);

  // Reset per-card state ONLY when switching to a different card index/session phase
  const lastAutoReadKeyRef = useRef<string | null>(null);
  useEffect(() => {
    stopCardAudio();
    setRevealed(false);
    setAudioHasFinished(false);
    setOralTextRevealed(false);
    setOralPauseTriggered(false);
    setMaxReachedWordIndex(-1);
    setPlaybackTimeSec(0);
    setPlaybackDurationSec(0);
    setExactWordTimings(null);

    hintsUsedRef.current = 0;
    mistakesCountRef.current = 0;
    recallElapsedMsRef.current = 0;
    resetSilentStepTimer();
    setRecitation(null);
    setRecitationCap(null);
    setRecitationStatus('idle');

    if (!currentItem || phase !== 'active') {
      resetExercise();
      setOralBridgeEnabled(false);
      return;
    }

    const initialStep = getInitialFlashcardCardStep(currentItem);
    setCardStep(initialStep);
    setOralBridgeEnabled(initialStep === 'tier2_anchor' && progress.soundEnabled);
    resetExercise();

    if (initialStep === 'listen') {
      const autoKey = `${currentIndex}-${currentItem.card.id}`;
      if (
        progress.autoReadVoice &&
        progress.soundEnabled &&
        lastAutoReadKeyRef.current !== autoKey
      ) {
        lastAutoReadKeyRef.current = autoKey;
        const timer = window.setTimeout(() => {
          void playCardVoiceRef.current(false);
        }, 180);
        return () => window.clearTimeout(timer);
      }
    }
    return undefined;
  }, [
    currentIndex,
    currentItem?.card.id,
    phase,
    progress.autoReadVoice,
    progress.soundEnabled,
    stopCardAudio,
    resetExercise,
    resetSilentStepTimer,
  ]);

  useEffect(() => {
    return () => {
      stopVoicePlayback();
      onVoiceActivityChange?.(false);
    };
  }, [onVoiceActivityChange]);

  // Shuffled choices for Ex1, Ex2 & Ex4 (Spot-Bridge)
  const ex1Options = useMemo(() => {
    if (!currentItem) return [];
    return deterministicShuffle(
      currentItem.card.comprehension.options,
      `${currentItem.card.id}-ex1-${currentIndex}`
    );
  }, [currentItem, currentIndex]);

  const ex2Options = useMemo(() => {
    if (!currentItem) return [];
    return deterministicShuffle(
      currentItem.card.fillBlank?.options ?? [],
      `${currentItem.card.id}-ex2-${currentIndex}`
    );
  }, [currentItem, currentIndex]);

  const ex4SpotBridgeOptions = useMemo(() => {
    if (!currentItem) return [];
    return deterministicShuffle(
      currentItem.card.spotBridge?.options ?? [],
      `${currentItem.card.id}-ex4-${currentIndex}`
    );
  }, [currentItem, currentIndex]);

  const wordBankTokens = useMemo<PhraseTile[]>(() => {
    if (!currentItem) return [];
    const tokens = (currentItem.card.wordOrder?.correctTokens ?? []).map((text, idx) => ({
      uid: `${currentItem.card.id}-tok-${idx}`,
      text,
    }));
    return deterministicShuffle(tokens, `${currentItem.card.id}-ex3-${currentIndex}`);
  }, [currentItem, currentIndex]);

  // Navigation between Easy -> Hard steps inside a new card
  const handleStartPracticeFromListen = useCallback(() => {
    stopCardAudio();
    resetExercise();
    setCardStep('ex1_meaning');
    resetSilentStepTimer();
  }, [stopCardAudio, progress.soundEnabled, resetExercise, resetSilentStepTimer]);

  /** Counts a check. Only the first one of an exercise reaches the scheduler and the points. */
  const applyCheck = (check: PuzzleCheck): PuzzleCheck => {
    if (check.timed) {
      const elapsed = Math.max(0, Math.round(performance.now() - stepStartMsRef.current));
      if (elapsed > 14000) recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, elapsed);
    }
    mistakesCountRef.current += check.mistakes;
    hintsUsedRef.current += check.hints;
    attemptRef.current = check.attempt;

    const right = check.result === 'right';
    const firstTry = right && !check.attempt.mistaken && !check.attempt.hinted;
    setStreak((n) => (firstTry ? n + 1 : right ? n : 0));
    if (right) {
      setFlares((n) => n + 1);
      hapticSuccess();
    }
    // Some phrases in place: neither right nor wrong.
    if (check.result === 'hint') playButtonSound('tap');
    else playSoundEffect(right ? 'correct' : 'wrong', progress.soundEnabled);
    setReaction((r) => ({ kind: check.result, count: r.count + 1 }));
    return check;
  };

  const openBoard = (explanation: string) => {
    const { mistaken, hinted } = attemptRef.current;
    const title =
      reaction.kind === 'settled'
        ? 'هذا هو الترتيب'
        : mistaken || hinted
        ? 'إجابة صحيحة'
        : streak >= 3
        ? `${formatNumber(streak)} ${streak <= 10 ? 'إجابات' : 'إجابة'} متتالية!`
        : PRAISE[streak % PRAISE.length];
    setBoard({ title, explanation: formatCardText(explanation) });
  };
  const openBoardRef = useRef(openBoard);
  openBoardRef.current = openBoard;

  const handleAdvanceWarmupStep = useCallback(() => {
    if (!currentItem || !board) return;
    resetExercise();
    // Steps a card does not have (generated content) are skipped.
    setCardStep(getNextTrailStep(currentItem.card, cardStep));
    resetSilentStepTimer();
  }, [currentItem, board, progress.soundEnabled, resetExercise, cardStep, resetSilentStepTimer]);

  const handleRevealCard = useCallback(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const frontElapsed = Math.max(0, Math.round(now - stepStartMsRef.current));
    recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, frontElapsed);
    stopCardAudio();
    setRevealed(true);
  }, [stopCardAudio, progress.soundEnabled]);

  const handleOralRevealAndResume = useCallback(async () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const frontElapsed = Math.max(0, Math.round(now - stepStartMsRef.current));
    recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, frontElapsed);
    setOralTextRevealed(true);
    setOralPauseTriggered(false);

    if (cardStep === 'tier2_anchor') {
      setRevealed(true);
    }

    const resumed = await resumeVoicePlayback();
    if (!resumed && progress.soundEnabled) {
      await playCardVoice(false);
    }
  }, [cardStep, playCardVoice, progress.soundEnabled]);

  const handleRecitationStatus = useCallback(
    (status: RecitationFlowStatus) => {
      setRecitationStatus(status);
      onRecitationRecordingChange?.(isMicrophoneOn(status));
      if (status === 'recording') {
        stopCardAudio();
        // Silent confidence: hesitation = time until the learner starts reciting aloud.
        if (recallElapsedMsRef.current === 0) {
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          recallElapsedMsRef.current = Math.max(1, Math.round(now - stepStartMsRef.current));
        }
      }
    },
    [onRecitationRecordingChange, stopCardAudio]
  );

  const handleRecitationAssessed = useCallback((assessment: RecitationAssessment) => {
    setRecitation(assessment);
    setRecitationCap((prev) =>
      prev && lowerRecitationGrade(prev.grade, assessment.grade) === prev.grade ? prev : assessment
    );
    setRevealed(true);
  }, []);

  const handleRecitationRetry = useCallback(() => {
    setRecitation(null);
    setRevealed(false);
    setRecitationAttempt((n) => n + 1);
  }, []);

  const ratingCap = recitationCap?.grade
    ? recitationGradeToFlashcardRating(recitationCap.grade)
    : null;

  const currentTelemetry = useMemo<SilentConfidenceTelemetry | undefined>(() => {
    if (!revealed) return undefined;
    return {
      responseTimeMs: recallElapsedMsRef.current,
      hintsUsed: hintsUsedRef.current,
      mistakesCount: mistakesCountRef.current,
    };
  }, [revealed]);

  const handleRate = useCallback(
    (rating: FlashcardRating) => {
      if (!currentItem || !revealed) return;
      if (!isFlashcardRatingAllowed(rating, ratingCap)) return;
      stopCardAudio();

      const telemetrySnapshot: SilentConfidenceTelemetry = {
        responseTimeMs: recallElapsedMsRef.current,
        hintsUsed: hintsUsedRef.current,
        mistakesCount: mistakesCountRef.current,
      };

      const recitationSummary: FlashcardRecitationSummary | undefined =
        recitationCap?.grade
          ? {
              score: recitationCap.score,
              grade: recitationCap.grade,
              weakWordIndices: getWeakWordIndices(recitationCap.words),
              receipt: recitationCap.receipt,
            }
          : undefined;
      onRateCard(currentItem.card.id, rating, telemetrySnapshot, recitationSummary);

      if (rating === 'again') {
        setForgottenIds((prev) => (prev.includes(currentItem.card.id) ? prev : [...prev, currentItem.card.id]));
        playSoundEffect('wrong', progress.soundEnabled);

        const nextTier = Math.max(1, currentItem.tier - 1) as 1 | 2 | 3;
        const requeuedItem: DailySessionItem = {
          ...currentItem,
          tier: nextTier,
          isNew: false,
          isDueReview: false,
        };

        setQueue((prevQueue) => {
          const copy = [...prevQueue];
          const insertAt = Math.min(copy.length, currentIndex + 3);
          copy.splice(insertAt, 0, requeuedItem);
          return copy;
        });
        setCurrentIndex((prev) => prev + 1);
        return;
      }

      if (rating !== 'hard') playSoundEffect('correct', progress.soundEnabled);
      setCompletedUniqueIds((prev) =>
        prev.includes(currentItem.card.id) ? prev : [...prev, currentItem.card.id]
      );

      if (currentIndex + 1 >= queue.length) {
        onFinished?.();
        setPhase('summary');
      } else {
        setCurrentIndex((prev) => prev + 1);
      }
    },
    [
      currentItem,
      revealed,
      ratingCap,
      recitationCap,
      stopCardAudio,
      onRateCard,
      onFinished,
      progress.soundEnabled,
      currentIndex,
      queue.length,
    ]
  );

  // Keyboard shortcuts: Enter advances; Space reveals the text (1-4 belong to the puzzles and the lamps)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (phase !== 'active' || !currentItem) return;
      // While recording / analysing a recitation, Space must not reveal the card.
      if (recitationStatus !== 'idle') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

      const isFlashcardStep =
        cardStep === 'ex5_mnemonic' ||
        cardStep === 'tier2_anchor' ||
        cardStep === 'tier3_blind';

      // A focused button does its own job.
      if (target instanceof Element && target.closest('button')) return;

      if (e.key === 'Enter') {
        if (cardStep === 'listen') {
          e.preventDefault();
          pressSound('main');
          handleStartPracticeFromListen();
        } else if (board) {
          e.preventDefault();
          pressSound('main');
          handleAdvanceWarmupStep();
        } else if (isFlashcardStep && !revealed) {
          e.preventDefault();
          pressSound(null);
          handleRevealCard();
        }
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (cardStep === 'listen') {
          e.preventDefault();
          pressSound('main');
          handleStartPracticeFromListen();
          return;
        }
        if (isFlashcardStep && !revealed) {
          e.preventDefault();
          pressSound(null);
          handleRevealCard();
          return;
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    currentItem,
    recitationStatus,
    cardStep,
    board,
    revealed,
    handleStartPracticeFromListen,
    handleAdvanceWarmupStep,
    handleRevealCard,
  ]);

  const summaryHadithId = (isRepeat && initialItems[0]?.hadithId) || currentHadithRequirement?.hadithId || JIBRIL_HADITH_ID;
  const masteryAfter = useMemo(
    () =>
      computeHadithMasteryMetrics(progress, HADITH_STAGES, {
        hadithId: summaryHadithId,
        contentOptions: CLIENT_CONTENT_OPTIONS,
      }),
    [progress, summaryHadithId]
  );
  const currentSnapshot = currentItem
    ? progress.flashcardStates?.[currentItem.card.id] ?? currentItem.progressSnapshot ?? undefined
    : undefined;

  const ratingPreviews = useMemo(() => {
    if (!currentItem) return null;
    const ratings: FlashcardRating[] = ['again', 'hard', 'good', 'easy'];
    return ratings.map((r) => {
      const simulated = scheduleReview(
        currentSnapshot,
        currentItem.card.id,
        r,
        today,
        currentTelemetry
      );
      return {
        rating: r,
        intervalLabel: formatIntervalLabelAr(Math.max(0, simulated.dueDay - today), r),
      };
    });
  }, [currentItem, currentSnapshot, today, currentTelemetry]);

  const totalUniqueCards = useMemo(() => {
    const ids = new Set(queue.map((q) => q.card.id));
    return Math.max(1, ids.size);
  }, [queue]);

  if (phase === 'summary') {
    const need = isRepeat ? null : currentHadithRequirement;
    const road =
      need?.missing === 'chain_boss'
        ? { line: 'سمّع الحديث كاملًا لينفتح الحديث التالي', done: 0.6 }
        : need?.missing === 'reviews'
        ? { line: reviewsLeftLine(need.reviewsRemaining), done: 1 - need.reviewsRemaining / Math.max(1, need.cardCount) }
        : null;
    const empty = initialItems.length === 0;
    return (
      <SessionEnd
        testId="flashcard-session-summary"
        title={
          empty
            ? 'لا توجد بطاقات مستحقة الآن'
            : isRepeat
            ? 'أتممت إعادة الحديث!'
            : isExtraPractice
            ? 'اكتملت المراجعة الإضافية'
            : 'اكتملت جلسة اليوم'
        }
        stars={completedUniqueIds.length}
        summary={empty ? '' : passagesPhrase(completedUniqueIds.length)}
        points={progress.xp - startXp}
        bars={[
          { label: 'الدقة', value: masteryAfter.accuracyPct },
          { label: 'الرسوخ', value: masteryAfter.retentionPct },
          { label: 'الإتقان', value: masteryAfter.masteryPct },
        ]}
        road={road}
        notes={[
          ...(isRepeat
            ? [
                { text: 'التكرار يثبّت الحفظ، ولا يزيد النقاط', testId: 'repeat-points-note' },
                { text: 'مواعيد مراجعاتك بقيت كما هي.', testId: 'repeat-schedule-note' },
              ]
            : []),
          ...(forgottenIds.length > 0 ? [{ text: repeatedPassagesLine(forgottenIds.length) }] : []),
        ]}
        charactersEnabled={progress.charactersEnabled}
        lantern={summaryLanternCue(!empty)}
        lanternTestId="summary-lantern"
        button={{ testId: 'flashcard-summary-back-btn', onClick: onExit }}
        next={
          need?.missing === 'chain_boss' && onStartChainBoss
            ? { label: 'سمّع الحديث كاملًا', testId: 'summary-chain-boss-btn', onClick: () => onStartChainBoss(need.hadithId) }
            : null
        }
      />
    );
  }

  if (!currentItem) return null;

  const cueWords = getCardFirstLetterCueLine(currentItem.card, progress.tashkeelEnabled);
  const anchorText = getCardAnchorWords(currentItem.card, formatCardText);
  const isVoiceLoading = voiceState.status === 'loading';
  const isVoicePlaying = voiceState.status === 'playing';
  const isVoicePaused = voiceState.status === 'paused' || oralPauseTriggered;
  const inNewCardTrail = NEW_CARD_STEP_LABELS.some((s) => s.id === cardStep);
  const trailSteps = getNewCardTrailSteps(currentItem.card);
  const stepLabels = NEW_CARD_STEP_LABELS.filter((s) => trailSteps.includes(s.id));
  const activeStepIdx = stepLabels.findIndex((s) => s.id === cardStep);
  // What the character reacts to (all decisions are in logic/characterCues.ts).
  const characterSituation: SessionSituation = {
    cardId: currentItem.card.id,
    visit: currentIndex,
    step: cardStep,
    describesPerson: currentItem.card.describesPerson,
    audioPlaying: isVoicePlaying,
    revealed,
    feedback: reaction.kind === 'right' ? 'correct' : reaction.kind === 'settled' ? 'wrong' : null,
    partialNudge: reaction.kind === 'hint' || reaction.kind === 'wrong',
    recorder: recitationStatus,
    recorderNotice,
    grade: revealed && recitation?.status === 'graded' ? recitation.grade : null,
    attempt: recitationAttempt,
  };

  if (!revealed && (cardStep === 'listen' || EXERCISE_STEPS.has(cardStep))) {
    const { card } = currentItem;
    const puzzle = { format: formatCardText, reduced: reducedMotion, onTouch: tapLight };
    const choice = (isRight: boolean) => applyCheck(checkChoice(attemptRef.current, isRight));
    const finish = (explanation: string) => () => openBoardRef.current(explanation);
    return (
      <NewCardStage
        stepKey={`${currentIndex}|${card.id}|${cardStep}`}
        title={
          cardStep === 'ex1_meaning'
            ? card.comprehension.instruction
            : cardStep === 'listen' && oralBridgeEnabled
            ? 'أكمل المقطع بصوتك'
            : STEP_TITLES[cardStep] ?? ''
        }
        labels={stepLabels.map((s) => s.label)}
        current={activeStepIdx}
        finished={attemptRef.current.solved && reaction.kind !== 'none'}
        card={{
          id: card.id,
          tier: currentItem.tier,
          step: cardStep,
          name: `مقطع ${formatNumber(card.order)} · ${card.topicCue}`,
        }}
        position={Math.min(completedUniqueIds.length + 1, totalUniqueCards)}
        total={totalUniqueCards}
        situation={characterSituation}
        charactersEnabled={progress.charactersEnabled}
        event={reaction.count}
        streak={streak}
        flares={flares}
        studentAway={cardStep === 'ex3_word_order'}
        board={board}
        onContinue={handleAdvanceWarmupStep}
        announcement={REACTION_TEXT[reaction.kind]}
        onExit={() => {
          stopCardAudio();
          onExit();
        }}
        action={
          cardStep === 'listen' ? (
            <PixelGoldButton data-testid="tier1-start-practice-btn" onClick={handleStartPracticeFromListen}>
              ابدأ التدرّب
            </PixelGoldButton>
          ) : undefined
        }
      >
        {cardStep === 'listen' && (
          <ListenStep
            words={cardWords}
            audio={{
              loading: isVoiceLoading,
              playing: isVoicePlaying,
              paused: isVoicePaused,
              finished: audioHasFinished,
              activeWord: activeWordIdx,
              reachedWord: maxReachedWordIndex,
            }}
            controls={{
              soundEnabled: progress.soundEnabled,
              errorMessage: voiceState.errorMessage,
              onUseFreeVoice: progress.voiceSource === 'gemini' ? onSwitchToFreeVoice : undefined,
              oral: { enabled: oralBridgeEnabled, revealed: oralTextRevealed, shownWords: oralCutoffWordCount },
              onToggleAudio: () => {
                if (isVoicePlaying) {
                  stopCardAudio();
                } else {
                  setOralTextRevealed(false);
                  void playCardVoice(oralBridgeEnabled);
                }
              },
              onToggleOral: () => {
                stopCardAudio();
                const next = !oralBridgeEnabled;
                setOralBridgeEnabled(next);
                setOralTextRevealed(false);
                setAudioHasFinished(false);
                setMaxReachedWordIndex(-1);
                if (next) void playCardVoice(true);
              },
              onRevealOral: () => void handleOralRevealAndResume(),
            }}
          />
        )}
        {cardStep === 'ex1_meaning' && (
          <div data-testid="flashcard-step-ex1">
            <MeaningPuzzle
              {...puzzle}
              options={ex1Options}
              onCheck={(option) => choice(option === card.comprehension.correctAnswer)}
              onDone={finish(card.comprehension.explanation)}
            />
          </div>
        )}
        {cardStep === 'ex2_fill_blank' && card.fillBlank && (
          <div data-testid="flashcard-step-ex2">
            <GapPuzzle
              {...puzzle}
              warmup={card.fillBlank}
              options={ex2Options}
              onCheck={(option) => choice(sameHadithWords(option, card.fillBlank!.correctAnswer))}
              onDone={finish(card.fillBlank.explanation)}
            />
          </div>
        )}
        {cardStep === 'ex3_word_order' && card.wordOrder && (
          <div data-testid="flashcard-step-ex3">
            <StairsPuzzle
              {...puzzle}
              warmup={card.wordOrder}
              tiles={wordBankTokens}
              walker={progress.charactersEnabled}
              onCheck={(placed) => applyCheck(checkOrder(attemptRef.current, card.wordOrder!.correctTokens, placed))}
              onDone={finish(card.wordOrder.explanation)}
            />
          </div>
        )}
        {cardStep === 'ex4_spot_bridge' && card.spotBridge && (
          <div data-testid="flashcard-step-ex4-spot-bridge">
            <ThreadPuzzle
              {...puzzle}
              warmup={card.spotBridge}
              options={ex4SpotBridgeOptions}
              onCheck={(option) => choice(sameHadithWords(option, card.spotBridge!.correctAnswer))}
              onDone={finish(card.spotBridge.explanation)}
            />
          </div>
        )}
      </NewCardStage>
    );
  }

  const { card } = currentItem;
  const position = Math.min(completedUniqueIds.length + 1, totalUniqueCards);
  const frame: StageFrame = {
    testId: 'flashcard-session-view',
    dawn: inNewCardTrail ? activeStepIdx / stepLabels.length : 5 / 6,
    exit: {
      testId: 'flashcard-exit-btn',
      label: 'إغلاق الجلسة والعودة إلى المسار',
      onExit: () => {
        stopCardAudio();
        onExit();
      },
    },
    trail: inNewCardTrail ? (
      <StepPips labels={stepLabels.map((s) => s.label)} done={activeStepIdx + (revealed ? 1 : 0)} current={activeStepIdx} />
    ) : (
      <TrailBar value={completedUniqueIds.length} max={totalUniqueCards} label="التقدّم في الجلسة" />
    ),
    count: {
      text: `${formatNumber(position)}/${formatNumber(totalUniqueCards)}`,
      label: `المقطع ${formatNumber(position)} من ${formatNumber(totalUniqueCards)}`,
    },
    data: {
      'data-testid': 'flashcard-card',
      'data-card-id': card.id,
      'data-card-tier': currentItem.tier,
      'data-card-step': cardStep,
      'data-card-revealed': revealed ? 'true' : 'false',
    },
  };
  const visitKey = `${currentIndex}-${card.id}-${cardStep}-${recitationAttempt}`;
  const cueOf = (memory: Parameters<typeof characterCue>[1]) => characterCue(characterSituation, memory);

  if (revealed) {
    return (
      <ResultStep
        key={`result-${visitKey}`}
        frame={frame}
        assessment={recitation}
        words={cardWords}
        formatText={formatCardText}
        plainTestIds={{ page: 'flashcard-revealed-panel', text: 'flashcard-revealed-text' }}
        voice={{
          loading: isVoiceLoading,
          playing: isVoicePlaying,
          error: voiceState.errorMessage,
          onToggle: () => (isVoicePlaying ? stopCardAudio() : void playCardVoice(false)),
          onUseFreeVoice: progress.voiceSource === 'gemini' ? onSwitchToFreeVoice : undefined,
          reading: isVoicePlaying ? (i) => (i === activeWordIdx ? 'on' : i > maxReachedWordIndex ? 'wait' : undefined) : undefined,
        }}
        part={{ soundEnabled: progress.soundEnabled, voiceName: progress.voiceName, voiceSource: progress.voiceSource, onActivity: onVoiceActivityChange }}
        onRetry={() => {
          stopCardAudio();
          handleRecitationRetry();
        }}
        charactersEnabled={progress.charactersEnabled}
        cueOf={cueOf}
        lamps={RATINGS.map(
          ({ id, label }, i): Lamp => ({
            id,
            art: i as Lamp['art'],
            label,
            // Repeating a hadith moves no review, so only «again» says when.
            note: !isRepeat || id === 'again' ? ratingPreviews?.[i].intervalLabel ?? '' : '',
            testId: `rate-${id}`,
            allowed: isFlashcardRatingAllowed(id, ratingCap),
            suggested: ratingCap === id,
            answers: id !== 'hard',
          })
        )}
        plainPrompt="كيف كان حفظك لهذا المقطع؟"
        onPick={(id) => handleRate(id as FlashcardRating)}
      />
    );
  }

  const hadithTitle = getHadith(currentItem.hadithId, CLIENT_CONTENT_OPTIONS)?.title ?? '';
  const anchorCount = splitArabicWords(anchorText).length;
  const heardOpening = cardStep === 'tier2_anchor' && (isVoicePlaying || isVoicePaused);
  const shownCount = heardOpening ? oralCutoffWordCount : anchorCount;
  return (
    <ReciteStep
      key={visitKey}
      frame={frame}
      title="سمّع المقطع من ذاكرتك"
      // Reviews mix hadiths, so they name their hadith; without any cue the topic is on the page.
      subtitle={currentItem.isNew ? card.topicCue : cardStep === 'tier3_blind' ? hadithTitle : `${hadithTitle}: ${card.topicCue}`}
      charactersEnabled={progress.charactersEnabled}
      cueOf={cueOf}
      revealTestId="flashcard-reveal-btn"
      onReveal={handleRevealCard}
      targetType="card"
      targetId={card.id}
      mode={cardStep === 'tier2_anchor' ? 'after_anchor' : 'full'}
      soundEnabled={progress.soundEnabled}
      onStatusChange={handleRecitationStatus}
      onAssessed={handleRecitationAssessed}
      onNoticeChange={setRecorderNotice}
    >
      {cardStep === 'ex5_mnemonic' && (
        <div data-testid="flashcard-step-ex5-mnemonic">
          <HadithPage words={cueWords.length}>
            <p className="rc-cues" data-testid="tier1-first-letter-cues">
              {cueWords.map((stub, i) => (
                <React.Fragment key={i}>
                  {i > 0 && ' '}
                  <span>{stub}</span>
                </React.Fragment>
              ))}
            </p>
            {currentItem.isNew && (
              <div className="rc-foot">
                <button
                  type="button"
                  className="rc-hear"
                  disabled={recitationStatus !== 'idle'}
                  onClick={() => {
                    hintsUsedRef.current += 1;
                    setCardStep('listen');
                  }}
                >
                  <i className="rc-ic is-speak" />
                  راجع النص والصوت
                </button>
              </div>
            )}
          </HadithPage>
        </div>
      )}

      {cardStep === 'tier2_anchor' && (
        <div data-testid="flashcard-tier2-anchor">
          <OpeningPage
            total={cardWords.length}
            hidden={cardWords.length - shownCount}
            shownTestId="tier2-anchor-words"
            shown={cardWords.slice(0, shownCount).map((word, i) => (
              <React.Fragment key={i}>
                {i > 0 && ' '}
                <span className="pz-w" data-on={(isVoicePlaying && i === activeWordIdx) || undefined}>
                  {word}
                </span>
              </React.Fragment>
            ))}
            foot={
              progress.soundEnabled && (
                <div className="rc-foot">
                  <button
                    type="button"
                    className="rc-hear"
                    data-testid="tier2-oral-play-btn" data-sound="none"
                    disabled={isVoiceLoading || recitationStatus !== 'idle'}
                    onClick={() => {
                      if (isVoicePlaying) {
                        stopCardAudio();
                      } else {
                        setOralBridgeEnabled(true);
                        void playCardVoice(true);
                      }
                    }}
                  >
                    <i className={`rc-ic ${isVoicePlaying ? 'is-stop' : 'is-speak'}`} />
                    {isVoiceLoading ? 'جاري التحميل...' : isVoicePlaying ? 'إيقاف' : 'استمع إلى أول المقطع'}
                  </button>
                </div>
              )
            }
          />
          {isVoicePaused && (
            <div className="pz-note" data-testid="oral-pause-prompt" data-solid="">
              <span>دورك الآن: أكمل المقطع بصوتك من الذاكرة</span>
              <button type="button" data-testid="oral-reveal-resume-btn" data-sound="none" className="pz-chip" onClick={() => void handleOralRevealAndResume()}>
                أظهر وأكمل التلاوة
              </button>
            </div>
          )}
        </div>
      )}

      {cardStep === 'tier3_blind' && (
        <div data-testid="flashcard-tier3-blind">
          <HadithPage words={1}>
            <p className="pz-had">{card.topicCue}</p>
            {currentItem.hadithId === JIBRIL_HADITH_ID && progress.typingChallengeEnabled && onOpenTypingChallenge && (
              <div className="rc-foot">
                <button type="button" className="rc-hear" data-testid="tier3-typing-challenge-btn" disabled={recitationStatus !== 'idle'} onClick={onOpenTypingChallenge}>
                  تحدي الكتابة الكاملة للمتقنين
                </button>
              </div>
            )}
          </HadithPage>
        </div>
      )}
    </ReciteStep>
  );
};
