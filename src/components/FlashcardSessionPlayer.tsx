import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Flame,
  Keyboard,
  Loader2,
  Mic,
  PauseCircle,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { HADITH_STAGES } from '../data/hadithJibril';
import {
  DailySessionItem,
  FlashcardCardStep,
  FlashcardRating,
  formatIntervalLabelAr,
  getCardAnchorWords,
  getCardFirstLetterCueLine,
  getFlashcardTierTitle,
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
import { computeHadithMasteryMetrics, toArabicDigits } from '../logic/manuscriptMap';
import {
  checkChoice,
  checkOrder,
  NEW_PUZZLE_ATTEMPT,
  puzzleXp,
  sameHadithWords,
  type PuzzleAttempt,
  type PuzzleCheck,
} from '../logic/puzzleAttempts';
import {
  buildWeightedWordTimings,
  computeOralSliceCutoffWordCount,
  findActiveWordIndex,
  resolveWordIlluminationState,
  splitArabicWords,
  WordTiming,
} from '../logic/wordTimestamps';
import { playSoundEffect } from '../utils/sound';
import {
  playArabicVoice,
  resumeVoicePlayback,
  stopVoicePlayback,
  VoicePlaybackState,
} from '../utils/voicePlayer';
import { LearningCloudBackdrop } from './LearningCloudBackdrop';
import { CLIENT_CONTENT_OPTIONS } from '../content/clientContent';
import { getHadith, JIBRIL_HADITH_ID } from '../content/registry';
import type { HadithRequirement } from '../logic/hadithProgress';
import { RecitationFeedback } from './RecitationFeedback';
import { RecitationRecorder, type RecitationFlowStatus } from './RecitationRecorder';
import {
  getWeakWordIndices,
  isFlashcardRatingAllowed,
  lowerRecitationGrade,
  recitationGradeToFlashcardRating,
  type RecitationAssessment,
} from '../logic/recitationScoring';
import type { FlashcardRecitationSummary } from '../logic/flashcardEngine';
import type { SessionSituation } from '../logic/characterCues';
import { SessionCharacter, SummaryLantern } from './SessionCharacter';
import { success as hapticSuccess, tapLight } from './ui/haptics';
import { usePrefersReducedMotion } from './PixelCharacter';
import { GapPuzzle } from './puzzles/GapPuzzle';
import { ListenStep } from './puzzles/ListenStep';
import { MeaningPuzzle } from './puzzles/MeaningPuzzle';
import { NewCardStage } from './puzzles/NewCardStage';
import { PixelGoldButton } from './puzzles/PixelGoldButton';
import type { PuzzleBoard } from './puzzles/PuzzleFooter';
import { SessionSky, SkyVeil } from './puzzles/SessionSky';
import { StairsPuzzle, type PhraseTile } from './puzzles/StairsPuzzle';
import { StepPips } from './puzzles/StepPips';
import { ThreadPuzzle } from './puzzles/ThreadPuzzle';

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
  onVoiceActivityChange?: (active: boolean) => void;
  /** True while the microphone is recording (used to mute the Fajr ambience). */
  onRecitationRecordingChange?: (recording: boolean) => void;
  onSwitchToFreeVoice: () => void;
  onOpenTypingChallenge?: () => void;
  /** What the current hadith still needs before the next one unlocks (summary hint). */
  currentHadithRequirement?: HadithRequirement | null;
  onExit: () => void;
}

const KEY_TO_RATING: Record<string, FlashcardRating> = {
  '1': 'again',
  '2': 'hard',
  '3': 'good',
  '4': 'easy',
  '١': 'again',
  '٢': 'hard',
  '٣': 'good',
  '٤': 'easy',
};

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
  onVoiceActivityChange,
  onRecitationRecordingChange,
  onSwitchToFreeVoice,
  onOpenTypingChallenge,
  currentHadithRequirement = null,
  onExit,
}) => {
  const [queue, setQueue] = useState<DailySessionItem[]>(() => initialItems);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [completedUniqueIds, setCompletedUniqueIds] = useState<string[]>([]);
  const [lapsesCount, setLapsesCount] = useState(0);
  const [earnedXp, setEarnedXp] = useState(0);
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

  // Duolingo-style silent confidence & hesitation tracking (zero visible timer)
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
    playSoundEffect('tap', progress.soundEnabled);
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
    playSoundEffect(right ? 'correct' : check.result === 'hint' ? 'tap' : 'wrong', progress.soundEnabled);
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
        ? `${toArabicDigits(streak)} ${streak <= 10 ? 'إجابات' : 'إجابة'} متتالية!`
        : PRAISE[streak % PRAISE.length];
    setBoard({ title, explanation: formatCardText(explanation) });
  };
  const openBoardRef = useRef(openBoard);
  openBoardRef.current = openBoard;

  const handleAdvanceWarmupStep = useCallback(() => {
    if (!currentItem || !board) return;
    playSoundEffect('tap', progress.soundEnabled);
    const xp = puzzleXp(attemptRef.current);
    if (xp > 0) setEarnedXp((prev) => prev + xp);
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
    playSoundEffect('tap', progress.soundEnabled);
  }, [stopCardAudio, progress.soundEnabled]);

  const handleOralRevealAndResume = useCallback(async () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const frontElapsed = Math.max(0, Math.round(now - stepStartMsRef.current));
    recallElapsedMsRef.current = Math.max(recallElapsedMsRef.current, frontElapsed);
    playSoundEffect('tap', progress.soundEnabled);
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
      onRecitationRecordingChange?.(status === 'recording');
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

      const xpMap: Record<FlashcardRating, number> = {
        again: 2,
        hard: 8,
        good: 12,
        easy: 18,
      };
      setEarnedXp((prev) => prev + xpMap[rating]);
      const recitationSummary: FlashcardRecitationSummary | undefined =
        recitationCap?.grade
          ? {
              score: recitationCap.score,
              grade: recitationCap.grade,
              weakWordIndices: getWeakWordIndices(recitationCap.words),
            }
          : undefined;
      onRateCard(currentItem.card.id, rating, telemetrySnapshot, recitationSummary);

      if (rating === 'again') {
        setLapsesCount((prev) => prev + 1);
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

      playSoundEffect(rating === 'hard' ? 'tap' : 'correct', progress.soundEnabled);
      setCompletedUniqueIds((prev) =>
        prev.includes(currentItem.card.id) ? prev : [...prev, currentItem.card.id]
      );

      if (currentIndex + 1 >= queue.length) {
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
      progress.soundEnabled,
      currentIndex,
      queue.length,
    ]
  );

  // Keyboard shortcuts: 1-4 selects an answer (in the puzzle) or rates the card; Enter advances; Space reveals flashcard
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

      if (e.key === 'Enter') {
        if (target?.closest('button[type="button"]')) return;
        if (cardStep === 'listen') {
          e.preventDefault();
          handleStartPracticeFromListen();
        } else if (board) {
          e.preventDefault();
          handleAdvanceWarmupStep();
        } else if (isFlashcardStep && !revealed) {
          e.preventDefault();
          handleRevealCard();
        }
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (cardStep === 'listen') {
          e.preventDefault();
          handleStartPracticeFromListen();
          return;
        }
        if (isFlashcardStep && !revealed) {
          e.preventDefault();
          handleRevealCard();
          return;
        }
      }

      if (isFlashcardStep && revealed) {
        const mapped = KEY_TO_RATING[e.key];
        if (mapped) {
          e.preventDefault();
          handleRate(mapped);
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
    handleRate,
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
  const currentHadithTitle = currentHadithRequirement
    ? getHadith(currentHadithRequirement.hadithId, CLIENT_CONTENT_OPTIONS)?.title ?? ''
    : '';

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

  const progressRatio = Math.min(
    100,
    Math.round((completedUniqueIds.length / totalUniqueCards) * 100)
  );

  if (phase === 'summary') {
    return (
      <div className="relative min-h-(--screen-h) bg-[#14172b] text-[#faeccb] flex flex-col">
        <LearningCloudBackdrop />
        <main
          data-testid="flashcard-session-summary"
          className="relative z-10 flex-1 flex items-center justify-center px-4 py-8"
        >
          <div className="max-w-lg w-full rounded-2xl border border-[#f2b857]/45 bg-[#171a30]/95 p-6 sm:p-8 text-center space-y-6 shadow-[0_24px_70px_rgba(6,8,18,0.85),inset_0_0_40px_rgba(242,184,87,0.08)]">
            {progress.charactersEnabled ? (
              <SummaryLantern hadItems={initialItems.length > 0} />
            ) : (
              <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-b from-[#ffe496] to-[#d88928] text-[#151018] flex items-center justify-center shadow-[0_0_26px_rgba(242,184,87,0.45)]">
                <CheckCircle2 className="w-8 h-8" />
              </div>
            )}

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#f2b857]">
                {isRepeat ? 'تمرين حرّ' : 'جلسة الحفظ اليومية'}
              </p>
              <h1 className="font-hadith text-2xl sm:text-3xl font-bold text-[#faeccb]">
                {initialItems.length === 0
                  ? 'لا توجد بطاقات مستحقة الآن'
                  : isRepeat
                  ? 'أتممت إعادة الحديث!'
                  : isExtraPractice
                  ? 'اكتملت المراجعة الإضافية'
                  : 'اكتملت جلسة الحفظ اليومية!'}
              </h1>
              <p className="text-xs sm:text-sm text-[#b4bad6] leading-relaxed">
                أنجزت{' '}
                <span className="text-[#ffe496] font-bold tabular-nums">
                  {toArabicDigits(completedUniqueIds.length)}
                </span>{' '}
                مقاطع بتدرّج متكامل من الاستماع إلى التسميع، واكتسبت{' '}
                <span className="text-[#ffe496] font-bold tabular-nums">
                  +{toArabicDigits(earnedXp)}
                </span>{' '}
                نقطة.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 py-3.5 px-3 rounded-xl border border-[#f2b857]/20 bg-[#121528]/85 tabular-nums">
              <div>
                <div className="text-[11px] text-[#989ec2]">الدقة</div>
                <div className="text-base sm:text-lg font-bold text-[#faeccb]">
                  {toArabicDigits(masteryAfter.accuracyPct)}٪
                </div>
              </div>
              <div className="border-x border-[#f2b857]/15">
                <div className="text-[11px] text-[#989ec2]">الرسوخ</div>
                <div className="text-base sm:text-lg font-bold text-[#faeccb]">
                  {toArabicDigits(masteryAfter.retentionPct)}٪
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#f2b857] font-semibold">الإتقان</div>
                <div className="text-base sm:text-lg font-bold text-[#ffe496]">
                  {toArabicDigits(masteryAfter.masteryPct)}٪
                </div>
              </div>
            </div>

            {isRepeat && (
              <p className="text-xs sm:text-sm text-[#b4bad6]" data-testid="repeat-schedule-note">
                مواعيد مراجعاتك بقيت كما هي.
              </p>
            )}

            {!isRepeat &&
              currentHadithRequirement &&
              (currentHadithRequirement.missing === 'chain_boss' ||
                currentHadithRequirement.missing === 'reviews') && (
                <div
                  data-testid="current-hadith-requirement"
                  className="rounded-xl border border-[#f2b857]/30 bg-[#121528]/85 px-4 py-3 text-xs sm:text-sm text-[#faeccb] leading-relaxed"
                >
                  {currentHadithRequirement.missing === 'chain_boss'
                    ? `أتممتَ مقاطع «${currentHadithTitle}» كلّها. بقي التسميع المتصل للحديث كاملًا لفتح الحديث التالي.`
                    : `أتممتَ مقاطع «${currentHadithTitle}» كلّها. بقي ${toArabicDigits(
                        currentHadithRequirement.reviewsRemaining
                      )} من المقاطع تحتاج مراجعة ناجحة (بالمفاتيح أو غيبًا) لفتح الحديث التالي.`}
                </div>
              )}

            {lapsesCount > 0 && (
              <p className="text-xs text-[#b4bad6] tabular-nums">
                تم تثبيت {toArabicDigits(lapsesCount)} إعادة مراجعة داخل الجلسة بنجاح.
              </p>
            )}

            <button
              type="button"
              data-testid="flashcard-summary-back-btn"
              onClick={onExit}
              className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer"
            >
              العودة لمسار الأحاديث
            </button>
          </div>
        </main>
      </div>
    );
  }

  if (!currentItem) return null;

  const tierInfo = getFlashcardTierTitle(currentItem.tier);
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
          name: `مقطع ${toArabicDigits(card.order)} · ${card.topicCue}`,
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
            <PixelGoldButton data-testid="tier1-start-practice-btn" data-hover-sound="start" onClick={handleStartPracticeFromListen}>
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
            soundEnabled={progress.soundEnabled}
            errorMessage={voiceState.errorMessage}
            onUseFreeVoice={progress.voiceSource === 'gemini' ? onSwitchToFreeVoice : undefined}
            oral={{ enabled: oralBridgeEnabled, revealed: oralTextRevealed, shownWords: oralCutoffWordCount }}
            onToggleAudio={() => {
              if (isVoicePlaying) {
                stopCardAudio();
              } else {
                setOralTextRevealed(false);
                void playCardVoice(oralBridgeEnabled);
              }
            }}
            onToggleOral={() => {
              stopCardAudio();
              const next = !oralBridgeEnabled;
              setOralBridgeEnabled(next);
              setOralTextRevealed(false);
              setAudioHasFinished(false);
              setMaxReachedWordIndex(-1);
              if (next) void playCardVoice(true);
            }}
            onRevealOral={() => void handleOralRevealAndResume()}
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

  return (
    <div
      data-testid="flashcard-session-view"
      className="relative min-h-(--screen-h) bg-[#14172b] text-[#faeccb] flex flex-col"
    >
      {inNewCardTrail && currentItem.isNew ? (
        <SessionSky dawn={activeStepIdx / stepLabels.length} />
      ) : (
        <LearningCloudBackdrop />
      )}

      {/* Minimal Calm Session Header */}
      <header className="sticky top-0 z-20 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-[calc(0.5rem+var(--safe-top))] pb-2 flex items-center justify-between gap-4">
        {inNewCardTrail && currentItem.isNew ? (
          <SkyVeil dawn={activeStepIdx / stepLabels.length} />
        ) : (
          <div className="pz-veil is-plain" aria-hidden="true" />
        )}
        <button
          type="button"
          data-testid="flashcard-exit-btn"
          aria-label="إغلاق الجلسة والعودة إلى المسار"
          onClick={() => {
            stopCardAudio();
            onExit();
          }}
          className="w-9 h-9 rounded-xl border border-[#f2b857]/20 hover:border-[#f2b857]/60 bg-[#181b30]/90 text-[#b4bad6] hover:text-[#faeccb] flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>

        {inNewCardTrail && activeStepIdx >= 0 ? (
          <StepPips
            labels={stepLabels.map((step) => step.label)}
            done={activeStepIdx + (revealed ? 1 : 0)}
            current={activeStepIdx}
          />
        ) : (
          <div className="flex-1 max-w-md">
            <div
              role="progressbar"
              aria-valuenow={progressRatio}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-2 rounded-full bg-[#121528] border border-[#f2b857]/20 overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-l from-[#ffe496] to-[#d88928] transition-all duration-300"
                style={{ width: `${progressRatio}%` }}
              />
            </div>
          </div>
        )}

        <div className="text-xs font-semibold text-[#b4bad6] tabular-nums whitespace-nowrap shrink-0 flex items-center gap-2">
          <Flame className="w-3.5 h-3.5 text-[#f2b857]" />
          <span>
            مقطع {toArabicDigits(Math.min(completedUniqueIds.length + 1, totalUniqueCards))} /{' '}
            {toArabicDigits(totalUniqueCards)}
          </span>
        </div>
      </header>

      {/* Main Session Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-4">
        <div className="max-w-2xl w-full space-y-5">
          <SessionCharacter situation={characterSituation} enabled={progress.charactersEnabled} />
          <article
            data-testid="flashcard-card"
            data-card-id={currentItem.card.id}
            data-card-tier={currentItem.tier}
            data-card-step={cardStep}
            data-card-revealed={revealed ? 'true' : 'false'}
            className="rounded-2xl border border-[#f2b857]/35 bg-gradient-to-b from-[#181c34]/96 to-[#14172b]/96 p-5 sm:p-8 shadow-[0_24px_64px_rgba(6,8,18,0.82),inset_0_0_36px_rgba(242,184,87,0.06)] space-y-5"
          >
            {/* Card Metadata Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#f2b857]/15">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#f2b857]">
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span data-testid="flashcard-tier-badge">
                  {currentItem.isDueReview && currentItem.tier >= 2
                    ? tierInfo.badge
                    : currentItem.isNew
                    ? `مقطع ${toArabicDigits(currentItem.card.order)} · ${currentItem.card.topicCue}`
                    : tierInfo.badge}
                </span>
              </div>

              <span data-testid="flashcard-hadith-label" className="text-xs text-[#989ec2] tabular-nums">
                {/* Reviews mix hadiths, so they name their hadith. */}
                {currentItem.isNew
                  ? `مقطع ${toArabicDigits(currentItem.card.order)}`
                  : `${getHadith(currentItem.hadithId, CLIENT_CONTENT_OPTIONS)?.title ?? ''} · مقطع ${toArabicDigits(currentItem.card.order)}`}
              </span>
            </div>


            {/* ==================== EXERCISE 5 & TIER 2/3 FLASHCARD FRONT ==================== */}
            {!revealed &&
              (cardStep === 'ex5_mnemonic' ||
                cardStep === 'tier2_anchor' ||
                cardStep === 'tier3_blind') && (
                <div className="space-y-5">
                  {cardStep === 'ex5_mnemonic' && (
                    <div
                      data-testid="flashcard-step-ex5-mnemonic"
                      className="rounded-xl border border-[#f2b857]/28 bg-[#121528]/92 p-5 sm:p-7 space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#f2b857]">
                          التمرين ٥ · استظهر المقطع برموز البداية
                        </span>
                        {currentItem.isNew && (
                          <button
                            type="button"
                            onClick={() => {
                              hintsUsedRef.current += 1;
                              setCardStep('listen');
                            }}
                            className="text-xs text-[#b4bad6] hover:text-[#ffe496] underline cursor-pointer"
                          >
                            مراجعة القراءة والصوت
                          </button>
                        )}
                      </div>

                      {/* Clean flowing RTL Arabic calligraphy — NO separate square box per word */}
                      <p
                        data-testid="tier1-first-letter-cues"
                        className="font-hadith text-2xl sm:text-[1.75rem] leading-[2.45] text-right text-[#faeccb]"
                      >
                        {cueWords.map((stub, i) => (
                          <React.Fragment key={i}>
                            {i > 0 ? ' ' : ''}
                            <span className="border-b border-dotted border-[#f2b857]/45 pb-0.5 text-[#ffe496]">
                              {stub}
                            </span>
                          </React.Fragment>
                        ))}
                      </p>

                      <p className="text-xs text-[#989ec2]">
                        اسرد المقطع بصوتك متصلاً اعتماداً على الحروف الأولى، ثم اكشف النص للتحقق.
                      </p>
                    </div>
                  )}

                  {cardStep === 'tier2_anchor' && (
                    <div
                      data-testid="flashcard-tier2-anchor"
                      className="rounded-xl border border-[#f2b857]/32 bg-[#121528]/92 p-6 sm:p-8 space-y-4 text-center"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-[#f2b857]">
                          مراجعة التثبيت · كلمتا البداية + أكمل بصوتك
                        </div>
                        {progress.soundEnabled && (
                          <button
                            type="button"
                            data-testid="tier2-oral-play-btn"
                            disabled={isVoiceLoading}
                            onClick={() => {
                              if (isVoicePlaying) {
                                stopCardAudio();
                              } else {
                                setOralBridgeEnabled(true);
                                void playCardVoice(true);
                              }
                            }}
                            className="px-3 py-1 rounded-full text-xs font-semibold border border-[#f2b857]/35 bg-[#1b203a] hover:border-[#ffe496] text-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {isVoiceLoading ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isVoicePlaying ? (
                              <Square className="w-3 h-3 fill-current" />
                            ) : (
                              <Mic className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isVoicePlaying ? 'إيقاف' : 'تلاوة أول المقطع (أكمل بصوتك)'}
                            </span>
                          </button>
                        )}
                      </div>

                      <h2 className="text-sm text-[#b4bad6] font-semibold">
                        {currentItem.card.topicCue}
                      </h2>

                      {isVoicePlaying || isVoicePaused ? (
                        <p className="font-hadith text-xl sm:text-2xl leading-[2.25] text-right">
                          {cardWords.slice(0, oralCutoffWordCount).map((word, idx) => {
                            const st = resolveWordIlluminationState({
                              wordIndex: idx,
                              isPlaying: isVoicePlaying,
                              activeWordIndex: activeWordIdx,
                              maxReachedWordIndex,
                              isCompleted: false,
                            });
                            const cls =
                              st === 'active'
                                ? 'hadith-word-active'
                                : st === 'read'
                                ? 'hadith-word-read'
                                : 'hadith-word-unread';
                            return (
                              <React.Fragment key={idx}>
                                {idx > 0 ? ' ' : ''}
                                <span className={`hadith-word ${cls}`}>{word}</span>
                              </React.Fragment>
                            );
                          })}{' '}
                          <span className="text-[#989ec2]/55 tracking-widest">... ... ...</span>
                        </p>
                      ) : (
                        <p
                          data-testid="tier2-anchor-words"
                          className="font-hadith text-2xl sm:text-3xl text-[#ffe496] leading-relaxed"
                        >
                          {anchorText}{' '}
                          <span className="text-[#989ec2]/55 tracking-widest whitespace-nowrap">
                            ... ...
                          </span>
                        </p>
                      )}

                      {isVoicePaused && (
                        <div
                          data-testid="oral-pause-prompt"
                          className="rounded-xl border border-[#ffe496]/45 bg-[#1a1d36]/95 px-4 py-3 text-xs sm:text-sm font-bold text-[#ffe496] inline-flex items-center gap-2"
                        >
                          <PauseCircle className="w-4 h-4 text-[#f2b857] shrink-0" />
                          <span>دورك الآن: أكمل المقطع بصوتك من الذاكرة</span>
                        </div>
                      )}
                    </div>
                  )}

                  {cardStep === 'tier3_blind' && (
                    <div
                      data-testid="flashcard-tier3-blind"
                      className="rounded-xl border border-[#ffe496]/35 bg-[#111426]/95 p-6 sm:p-8 space-y-3 text-center"
                    >
                      <div className="text-xs font-semibold text-[#ffe496]">
                        استذكار خالص بالعنوان فقط (بدون مفاتيح)
                      </div>
                      <p className="font-hadith text-xl sm:text-2xl text-[#faeccb]/92">
                        اسرد «{currentItem.card.topicCue}» غيباً بلفظه النبوي كاملاً
                      </p>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    {isVoicePaused && cardStep === 'tier2_anchor' ? (
                      <button
                        type="button"
                        data-testid="oral-reveal-resume-btn"
                        onClick={() => void handleOralRevealAndResume()}
                        className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span>أظهر وأكمل التلاوة</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        data-testid="flashcard-reveal-btn"
                        disabled={recitationStatus !== 'idle'}
                        onClick={handleRevealCard}
                        className="tactile-gold w-full px-6 py-3.5 rounded-xl font-bold text-sm sm:text-base cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <Eye className="w-4 h-4 shrink-0" />
                        <span>أظهر النص للتحقق</span>
                      </button>
                    )}

                    <RecitationRecorder
                      key={`${currentIndex}-${currentItem.card.id}-${cardStep}-${recitationAttempt}`}
                      targetType="card"
                      targetId={currentItem.card.id}
                      mode={cardStep === 'tier2_anchor' ? 'after_anchor' : 'full'}
                      soundEnabled={progress.soundEnabled}
                      onStatusChange={handleRecitationStatus}
                      onAssessed={handleRecitationAssessed}
                      onFallbackReveal={handleRevealCard}
                      onNoticeChange={setRecorderNotice}
                    />

                    {cardStep === 'tier3_blind' &&
                      currentItem.hadithId === JIBRIL_HADITH_ID &&
                      progress.typingChallengeEnabled &&
                      onOpenTypingChallenge && (
                        <button
                          type="button"
                          data-testid="tier3-typing-challenge-btn"
                          onClick={onOpenTypingChallenge}
                          className="w-full px-4 py-2.5 rounded-xl border border-[#f2b857]/30 bg-[#1a1e38] hover:border-[#ffe496] text-xs font-semibold text-[#faeccb] inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                        >
                          <Keyboard className="w-4 h-4 text-[#f2b857]" />
                          <span>تحدي الكتابة الكاملة للمتقنين</span>
                        </button>
                      )}
                  </div>
                </div>
              )}

            {/* ==================== FLASHCARD BACK (REVEALED + FSRS RATING) ==================== */}
            {revealed && (
              <div className="space-y-5">
                {recitation && (
                  <RecitationFeedback
                    assessment={recitation}
                    formatText={formatCardText}
                    soundEnabled={progress.soundEnabled}
                    voiceName={progress.voiceName}
                    voiceSource={progress.voiceSource}
                    onRetry={handleRecitationRetry}
                    onVoiceActivityChange={onVoiceActivityChange}
                  />
                )}
                {!recitation && (
                <div
                  data-testid="flashcard-revealed-panel"
                  className="rounded-xl border border-[#ffe496]/42 bg-[#161b34]/95 p-5 sm:p-6 space-y-4 shadow-[inset_0_0_30px_rgba(242,184,87,0.08)]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#ffe496]">
                      النص النبوي للمراجعة والتحقق
                    </span>

                    <button
                      type="button"
                      disabled={isVoiceLoading || !progress.soundEnabled}
                      onClick={() => {
                        if (isVoicePlaying) {
                          stopCardAudio();
                        } else {
                          void playCardVoice(false);
                        }
                      }}
                      className="px-3 py-1 rounded-full text-xs border border-[#f2b857]/25 bg-[#1e2340] text-[#faeccb] hover:border-[#ffe496] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {isVoicePlaying ? (
                        <Square className="w-3 h-3 fill-current text-[#ffe496]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5 text-[#f2b857]" />
                      )}
                      <span>{isVoicePlaying ? 'إيقاف' : 'استمع'}</span>
                    </button>
                  </div>

                  <p
                    data-testid="flashcard-revealed-text"
                    className="font-hadith text-xl sm:text-2xl leading-[2.25] text-[#faeccb]"
                  >
                    {isVoicePlaying || audioHasFinished
                      ? cardWords.map((word, idx) => {
                          const st = resolveWordIlluminationState({
                            wordIndex: idx,
                            isPlaying: isVoicePlaying,
                            activeWordIndex: activeWordIdx,
                            maxReachedWordIndex,
                            isCompleted: audioHasFinished,
                          });
                          const cls =
                            st === 'active'
                              ? 'hadith-word-active'
                              : st === 'read'
                              ? 'hadith-word-read'
                              : 'hadith-word-unread';
                          return (
                            <React.Fragment key={idx}>
                              {idx > 0 ? ' ' : ''}
                              <span className={`hadith-word ${cls}`}>{word}</span>
                            </React.Fragment>
                          );
                        })
                      : formattedCurrentText}
                  </p>
                </div>
                )}

                <div className="space-y-3">
                  <div className="text-xs text-center text-[#b4bad6]">
                    {ratingCap
                      ? 'التقييم المقترح من تسميعك محدَّد، ويمكنك اختيار تقييم أدنى فقط.'
                      : 'كيف كان استحضارك للمقطع؟ (يمكنك استخدام المفاتيح ١–٤)'}
                  </div>

                  <div
                    role="group"
                    aria-label="تقييم استحضار البطاقة"
                    className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
                  >
                    {ratingPreviews?.map(({ rating, intervalLabel }, idx) => {
                      const meta: Record<
                        FlashcardRating,
                        { label: string; style: string }
                      > = {
                        again: {
                          label: 'نسيتها',
                          style:
                            'border-[#c96a63]/55 bg-[#2d1a22]/90 hover:bg-[#3a212b] text-[#f6d6cf]',
                        },
                        hard: {
                          label: 'بصعوبة',
                          style:
                            'border-[#989ec2]/35 bg-[#1e223d] hover:border-[#f2b857]/55 text-[#e4e7f5]',
                        },
                        good: {
                          label: 'جيدة',
                          style:
                            'border-[#f2b857]/55 bg-[#232645] hover:bg-[#2a2e52] text-[#faeccb]',
                        },
                        easy: {
                          label: 'متقنة',
                          style:
                            'border-[#ffe496] bg-gradient-to-b from-[#f5c768] to-[#cf7b1c] text-[#151018] font-bold hover:brightness-105',
                        },
                      };
                      const cfg = meta[rating];
                      const allowed = isFlashcardRatingAllowed(rating, ratingCap);
                      const suggested = ratingCap === rating;
                      return (
                        <button
                          key={rating}
                          type="button"
                          data-testid={`rate-${rating}`}
                          data-suggested={suggested ? 'true' : undefined}
                          disabled={!allowed}
                          aria-label={suggested ? `${cfg.label} (مقترح من تسميعك)` : undefined}
                          onClick={() => handleRate(rating)}
                          className={`rounded-xl border px-3 py-3 text-center transition-all cursor-pointer flex flex-col items-center gap-1 ${cfg.style} ${
                            suggested ? 'ring-2 ring-[#ffe496] ring-offset-2 ring-offset-[#14172b]' : ''
                          } ${!allowed ? 'opacity-35 cursor-not-allowed grayscale' : ''}`}
                        >
                          {suggested && (
                            <span className="text-[10px] font-bold leading-none">★ مقترح</span>
                          )}
                          <div className="flex items-center gap-1.5 text-sm font-bold">
                            {rating === 'again' && <RotateCcw className="w-3.5 h-3.5" />}
                            <span>{cfg.label}</span>
                          </div>
                          <span
                            className={`text-[11px] tabular-nums ${
                              rating === 'easy'
                                ? 'text-[#2b1a08]/90 font-semibold'
                                : 'text-[#b4bad6]'
                            }`}
                          >
                            {toArabicDigits(idx + 1)}
                            {(!isRepeat || rating === 'again') && ` · ${intervalLabel}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </article>
        </div>
      </main>
    </div>
  );
};
