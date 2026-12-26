import {
  CANONICAL_HADITH_TEXT,
  CognitivePhase,
  Exercise,
  HADITH_STAGES,
  HadithStage,
} from '../data/hadithJibril';

import { normalizeArabicSpacing } from './arabicText';
import { calendarDaysBetween, getLocalDateIso, isoDateToDayNumber } from './dates';
import { JIBRIL_HADITH_ID } from '../content/registry';
import { practiceStreakFields } from './streak';
import { addToDay, finishSessionOfDay, passagePoints, type DayPoints, type Recall } from './points';
import type { VoiceId, VoiceSource } from './speechPrompt';
import type { ReminderSettings } from './reminders';
import type {
  MnemonicTierEvaluation,
  PassageTierProgress,
} from './mnemonicEngine';
import {
  type FlashcardProgress,
  type FlashcardRating,
  type FlashcardRecitationSummary,
  type SilentConfidenceTelemetry,
} from './flashcardEngine';
import { scheduleReview } from './spacing';

export interface ScheduledReviewItem {
  exerciseId: string;
  fromStageId: string;
  targetStageOrder: number;
}

export type HadithStatus = 'locked' | 'learning' | 'learned';

/** Per-hadith progress. `mastered` is a badge (`masteredAt`), never a status or a gate. */
export interface HadithProgressState {
  status: HadithStatus;
  unlockedAt: string | null;
  learnedAt: string | null;
  chainBossPassed: boolean;
  chainBossBestScore: number;
  masteredAt: string | null;
}

export const DAILY_NEW_CARD_OPTIONS = [3, 5, 8] as const;
export type DailyNewCardsLimit = (typeof DAILY_NEW_CARD_OPTIONS)[number];

/** Progress model v5 (`hadithduo_v5_state`). Day numbers are days since 1970-01-01. */
export interface UserProgress {
  version: 5;
  completedStageIds: string[];
  xp: number;
  /** Points of the day in progress, before the daily limit. */
  pointsToday: DayPoints | null;
  streakDays: number;
  lastPracticedDate: string | null;
  bestAccuracyByStage: Record<string, number>;
  passageProgressByStage: Record<string, PassageTierProgress>;
  scheduledReviews: ScheduledReviewItem[];
  /** Schedule day on which `newCardsIntroducedCount` was counted. */
  newCardsIntroducedDay: number;
  newCardsIntroducedCount: number;
  /** One map for every hadith, keyed by card id. */
  flashcardStates: Record<string, FlashcardProgress>;
  hadithStates: Record<string, HadithProgressState>;
  /** Schedule of each hadith reviewed as one piece, keyed by hadith id (`applyWholeReview`). */
  hadithReviews: Record<string, FlashcardProgress>;
  /** New cards per day, shared across hadiths. */
  dailyNewCards: DailyNewCardsLimit;
  /** Dev-only "simulate next day" offset; always 0 in production builds. */
  dayOffset: number;
  typingChallengeEnabled: boolean;
  soundEnabled: boolean;
  autoReadVoice: boolean;
  voiceName: VoiceId;
  voiceSource: VoiceSource;
  fajrAmbienceEnabled: boolean;
  tashkeelEnabled: boolean;
  /** Animated pixel characters in the sessions (Settings «الشخصيات المتحركة»). */
  charactersEnabled: boolean;
  /** Local date the daily-goal onboarding was completed (or skipped for an existing learner). */
  onboardingCompletedAt: string | null;
  /** Existing learner who skipped onboarding: show the one-time «جديد: اختر هدفك اليومي» card. */
  goalNoticePending: boolean;
  /** Last missed day covered by a streak freeze (one per 7 days). */
  streakFreezeUsedFor: string | null;
  /** Freeze day already announced with the one-time toast. */
  streakFreezeNoticeShownFor: string | null;
  /** Daily reminder notification (native app only): on/off and local time `HH:MM`. */
  reminder: ReminderSettings;
  /** Local date of the last exported backup file. */
  lastBackupAt: string | null;
}

export interface LessonSessionState {
  stageId: string;
  queue: Exercise[];
  currentIndex: number;
  totalInitialCount: number;
  completedUniqueIds: string[];
  mistakesCount: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  maxCombo: number;
  missCountByExerciseId: Record<string, number>;
  deferredExerciseIds: string[];
  scheduledSourceIds: string[];
  phase: 'preview' | 'playing' | 'summary';
}

export const INITIAL_USER_PROGRESS: UserProgress = {
  version: 5,
  completedStageIds: [],
  xp: 0,
  pointsToday: null,
  streakDays: 1,
  lastPracticedDate: null,
  bestAccuracyByStage: {},
  passageProgressByStage: {},
  scheduledReviews: [],
  newCardsIntroducedDay: 0,
  newCardsIntroducedCount: 0,
  flashcardStates: {},
  hadithStates: {},
  hadithReviews: {},
  dailyNewCards: 3,
  dayOffset: 0,
  typingChallengeEnabled: false,
  soundEnabled: true,
  autoReadVoice: true,
  voiceName: 'Charon',
  voiceSource: 'neural',
  fajrAmbienceEnabled: true,
  tashkeelEnabled: true,
  charactersEnabled: true,
  lastBackupAt: null,
  onboardingCompletedAt: null,
  goalNoticePending: false,
  streakFreezeUsedFor: null,
  streakFreezeNoticeShownFor: null,
  reminder: { enabled: false, time: '20:00' },
};

/**
 * Daily streak after practising on `todayIso` (both dates are local `YYYY-MM-DD`):
 * first practice ever → 1, same day → unchanged, next calendar day → +1,
 * any other gap (or an unreadable date) → restart at 1.
 * Compares calendar dates, so time zones and daylight saving cannot shift it.
 */
export function computeNextStreak(
  streakDays: number,
  lastPracticedDate: string | null,
  todayIso: string
): number {
  if (!lastPracticedDate) return 1;
  if (lastPracticedDate === todayIso) return streakDays;
  const gap = calendarDaysBetween(lastPracticedDate, todayIso);
  if (gap === 0) return streakDays;
  return gap === 1 ? streakDays + 1 : 1;
}

/** A hadith state for a hadith the learner has not reached yet. */
export function createLockedHadithState(): HadithProgressState {
  return {
    status: 'locked',
    unlockedAt: null,
    learnedAt: null,
    chainBossPassed: false,
    chainBossBestScore: 0,
    masteredAt: null,
  };
}

/**
 * The spaced-repetition "today": the learner's local calendar day (`todayIso`) as a
 * day number, plus the dev-only offset. Falls back to the real local date.
 */
export function getScheduleDay(progress: Pick<UserProgress, 'dayOffset'>, todayIso: string = getLocalDateIso()): number {
  const day = isoDateToDayNumber(todayIso) ?? isoDateToDayNumber(getLocalDateIso()) ?? 0;
  return day + (Number.isFinite(progress.dayOffset) ? progress.dayOffset : 0);
}

export function stripArabicTashkeel(input: string): string {
  return input.replace(/[\u064B-\u065F\u0670\u06D6-\u06ED]/g, '');
}

export function formatHadithText(input: string, tashkeelEnabled: boolean): string {
  return tashkeelEnabled ? input : stripArabicTashkeel(input);
}

export { normalizeArabicSpacing };

export function reconstructHadithFromStages(stages: HadithStage[] = HADITH_STAGES): string {
  const coreStages = stages.filter((s) => !s.isMasterReview);
  return normalizeArabicSpacing(coreStages.map((s) => s.text).join(' '));
}

export function verifyCanonicalHadithIntegrity(): boolean {
  return reconstructHadithFromStages() === normalizeArabicSpacing(CANONICAL_HADITH_TEXT);
}

export function isStageUnlocked(stage: HadithStage, completedStageIds: string[]): boolean {
  if (stage.order === 1) return true;
  const previousStage = HADITH_STAGES.find((s) => s.order === stage.order - 1);
  if (!previousStage) return true;
  return completedStageIds.includes(previousStage.id);
}

export function getActiveStage(completedStageIds: string[]): HadithStage {
  for (const stage of HADITH_STAGES) {
    if (!completedStageIds.includes(stage.id) && isStageUnlocked(stage, completedStageIds)) {
      return stage;
    }
  }
  return HADITH_STAGES[HADITH_STAGES.length - 1];
}

export function deterministicShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i--) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getCognitivePhaseLabel(phase: CognitivePhase): string {
  switch (phase) {
    case 'encoding':
      return '1 · الفهم العام';
    case 'recall':
      return '2 · التذكّر في السياق';
    case 'reconstruction':
      return '3 · تركيب المقاطع';
    case 'synthesis':
      return '4 · التثبيت والربط';
  }
}

export function getDueScheduledExercises(
  progress: UserProgress,
  stage: HadithStage,
  allStages: HadithStage[] = HADITH_STAGES
): Exercise[] {
  const due = (progress.scheduledReviews ?? []).filter(
    (item) =>
      item.targetStageOrder <= stage.order &&
      !stage.exercises.some((ex) => ex.id === item.exerciseId)
  );
  if (due.length === 0) return [];

  const allExercises = allStages.flatMap((s) => s.exercises);
  const resolved: Exercise[] = [];
  for (const item of due.slice(0, 2)) {
    const found = allExercises.find((ex) => ex.id === item.exerciseId);
    if (found) resolved.push(found);
  }
  return resolved;
}

export function createLessonSession(
  stage: HadithStage,
  skipPreview = false,
  scheduledExercises: Exercise[] = []
): LessonSessionState {
  const combinedQueue = [...stage.exercises, ...scheduledExercises];
  return {
    stageId: stage.id,
    queue: combinedQueue,
    currentIndex: 0,
    totalInitialCount: combinedQueue.length,
    completedUniqueIds: [],
    mistakesCount: 0,
    hearts: 5,
    maxHearts: 5,
    combo: 0,
    maxCombo: 0,
    missCountByExerciseId: {},
    deferredExerciseIds: [],
    scheduledSourceIds: scheduledExercises.map((e) => e.id),
    phase: skipPreview || stage.isMasterReview ? 'playing' : 'preview',
  };
}

export interface WordOrderPartialCreditResult {
  isExact: boolean;
  lockedIndices: number[];
  misplacedIndices: number[];
}

export function evaluateWordOrderPartialCredit(
  correctTokens: string[],
  placedSlots: (string | null)[]
): WordOrderPartialCreditResult {
  const lockedIndices: number[] = [];
  const misplacedIndices: number[] = [];

  for (let i = 0; i < correctTokens.length; i++) {
    const placed = placedSlots[i];
    if (!placed) continue;
    const isMatch =
      normalizeArabicSpacing(stripArabicTashkeel(placed)) ===
      normalizeArabicSpacing(stripArabicTashkeel(correctTokens[i]));
    if (isMatch) {
      lockedIndices.push(i);
    } else {
      misplacedIndices.push(i);
    }
  }

  const isExact =
    placedSlots.length === correctTokens.length &&
    lockedIndices.length === correctTokens.length &&
    misplacedIndices.length === 0;

  return { isExact, lockedIndices, misplacedIndices };
}

export interface AdaptiveExerciseView {
  showHint: boolean;
  isSteppedDown: boolean;
  steppedDownKind: 'two_choice' | 'guided_cloze' | null;
  twoOptions: string[];
  guidedCloze?: {
    beforeBlank: string;
    afterBlank: string;
    correctAnswer: string;
    options: [string, string];
  };
  pairStepDownPrompt?: {
    rightText: string;
    correctAnswer: string;
    options: [string, string];
  };
}

export function getAdaptiveExerciseView(
  exercise: Exercise,
  missCount: number
): AdaptiveExerciseView {
  const showHint = missCount >= 1;
  const isSteppedDown = missCount >= 2;

  if (!isSteppedDown) {
    return {
      showHint,
      isSteppedDown: false,
      steppedDownKind: null,
      twoOptions: [],
    };
  }

  switch (exercise.type) {
    case 'comprehension':
    case 'fill_blank':
    case 'complete_reply': {
      const firstDistractor =
        exercise.options.find(
          (opt) =>
            normalizeArabicSpacing(stripArabicTashkeel(opt)) !==
            normalizeArabicSpacing(stripArabicTashkeel(exercise.correctAnswer))
        ) ?? exercise.options[0];
      return {
        showHint: true,
        isSteppedDown: true,
        steppedDownKind: 'two_choice',
        twoOptions: [exercise.correctAnswer, firstDistractor],
      };
    }
    case 'word_order': {
      return {
        showHint: true,
        isSteppedDown: true,
        steppedDownKind: 'guided_cloze',
        twoOptions: [...exercise.stepDownCloze.options],
        guidedCloze: exercise.stepDownCloze,
      };
    }
    case 'match_pairs': {
      const p0 = exercise.pairs[0];
      const p1 = exercise.pairs[1] ?? exercise.pairs[0];
      return {
        showHint: true,
        isSteppedDown: true,
        steppedDownKind: 'two_choice',
        twoOptions: [p0.leftText, p1.leftText],
        pairStepDownPrompt: {
          rightText: p0.rightText,
          correctAnswer: p0.leftText,
          options: [p0.leftText, p1.leftText],
        },
      };
    }
  }
}

export function evaluateAnswer(
  exercise: Exercise,
  answer: string | string[] | Record<string, string>,
  missCount = 0
): boolean {
  if (missCount >= 2) {
    const adaptive = getAdaptiveExerciseView(exercise, missCount);
    if (adaptive.isSteppedDown && typeof answer === 'string') {
      if (exercise.type === 'word_order' && adaptive.guidedCloze) {
        return (
          normalizeArabicSpacing(stripArabicTashkeel(answer)) ===
          normalizeArabicSpacing(stripArabicTashkeel(adaptive.guidedCloze.correctAnswer))
        );
      }
      if (exercise.type === 'match_pairs' && adaptive.pairStepDownPrompt) {
        return (
          normalizeArabicSpacing(stripArabicTashkeel(answer)) ===
          normalizeArabicSpacing(stripArabicTashkeel(adaptive.pairStepDownPrompt.correctAnswer))
        );
      }
    }
  }

  switch (exercise.type) {
    case 'comprehension':
    case 'fill_blank':
    case 'complete_reply': {
      if (typeof answer !== 'string') return false;
      return (
        normalizeArabicSpacing(stripArabicTashkeel(answer)) ===
        normalizeArabicSpacing(stripArabicTashkeel(exercise.correctAnswer))
      );
    }
    case 'word_order': {
      if (!Array.isArray(answer)) return false;
      if (answer.length !== exercise.correctTokens.length) return false;
      return exercise.correctTokens.every(
        (token, idx) =>
          normalizeArabicSpacing(stripArabicTashkeel(token)) ===
          normalizeArabicSpacing(stripArabicTashkeel(answer[idx]))
      );
    }
    case 'match_pairs': {
      if (!answer || typeof answer !== 'object' || Array.isArray(answer)) return false;
      return exercise.pairs.every((pair) => answer[pair.id] === pair.id);
    }
  }
}

export function advanceLessonSession(
  session: LessonSessionState,
  isCorrect: boolean
): LessonSessionState {
  const currentExercise = session.queue[session.currentIndex];
  if (!currentExercise) {
    return { ...session, phase: 'summary' };
  }

  let nextQueue = [...session.queue];
  let nextCompleted = [...session.completedUniqueIds];
  let nextCombo = session.combo;
  let nextMaxCombo = session.maxCombo;
  let nextMistakes = session.mistakesCount;
  let nextHearts = session.hearts;
  const nextMissMap = { ...session.missCountByExerciseId };
  let nextDeferred = [...session.deferredExerciseIds];

  if (isCorrect) {
    if (!nextCompleted.includes(currentExercise.id)) {
      nextCompleted.push(currentExercise.id);
    }
    nextCombo += 1;
    nextMaxCombo = Math.max(nextMaxCombo, nextCombo);
  } else {
    nextCombo = 0;
    nextMistakes += 1;
    // Bonus mastery streak shield: softens down to 0 without ever locking out the learner
    nextHearts = Math.max(0, nextHearts - 1);
    const nextMissesForItem = (nextMissMap[currentExercise.id] ?? 0) + 1;
    nextMissMap[currentExercise.id] = nextMissesForItem;
    if (nextMissesForItem >= 2 && !nextDeferred.includes(currentExercise.id)) {
      nextDeferred = [...nextDeferred, currentExercise.id];
    }
    // Re-queue for guided retry (with hint on 1st miss, 2-option step-down on 2nd miss)
    nextQueue.push(currentExercise);
  }

  const nextIndex = session.currentIndex + 1;
  const isFinished = nextIndex >= nextQueue.length;

  return {
    ...session,
    queue: nextQueue,
    currentIndex: nextIndex,
    completedUniqueIds: nextCompleted,
    mistakesCount: nextMistakes,
    hearts: nextHearts,
    combo: nextCombo,
    maxCombo: nextMaxCombo,
    missCountByExerciseId: nextMissMap,
    deferredExerciseIds: nextDeferred,
    phase: isFinished ? 'summary' : 'playing',
  };
}

export function calculateLessonAccuracy(session: LessonSessionState): number {
  const totalAttempts = session.completedUniqueIds.length + session.mistakesCount;
  if (totalAttempts === 0) return 100;
  return Math.round((session.completedUniqueIds.length / totalAttempts) * 100);
}

export function recordStageCompletion(
  progress: UserProgress,
  stage: HadithStage,
  session: LessonSessionState,
  todayIso: string
): UserProgress {
  const isReinforcement = stage.id.startsWith('reinforcement-');
  const completedStageIds =
    isReinforcement || progress.completedStageIds.includes(stage.id)
      ? progress.completedStageIds
      : [...progress.completedStageIds, stage.id];

  const accuracy = calculateLessonAccuracy(session);
  const nextBestAccuracyByStage = { ...progress.bestAccuracyByStage };

  if (isReinforcement) {
    const drilledStageIds = Array.from(
      new Set(session.queue.map((ex) => ex.stageId))
    );
    for (const sId of drilledStageIds) {
      const prev = nextBestAccuracyByStage[sId] ?? 0;
      nextBestAccuracyByStage[sId] = Math.max(prev, accuracy);
    }
  } else {
    const prevBest = nextBestAccuracyByStage[stage.id] ?? 0;
    nextBestAccuracyByStage[stage.id] = Math.max(prevBest, accuracy);
  }

  const streak = practiceStreakFields(progress, todayIso);

  const resolvedScheduled = new Set(
    [
      ...session.scheduledSourceIds,
      ...(isReinforcement ? session.completedUniqueIds : []),
    ].filter((id) => !session.deferredExerciseIds.includes(id))
  );
  const remainingScheduled = (progress.scheduledReviews ?? []).filter(
    (item) =>
      !resolvedScheduled.has(item.exerciseId) &&
      !session.deferredExerciseIds.includes(item.exerciseId)
  );

  const nextTargetOrder = stage.order < 7 ? stage.order + 1 : 7;
  const newlyScheduled: ScheduledReviewItem[] = session.deferredExerciseIds.map((exId) => ({
    exerciseId: exId,
    fromStageId: isReinforcement ? stage.exercises[0]?.stageId ?? 'stage-1' : stage.id,
    targetStageOrder: nextTargetOrder,
  }));

  const nextPassageMap = { ...(progress.passageProgressByStage ?? {}) };
  if (!isReinforcement) {
    const existing = nextPassageMap[stage.id] ?? {
      maxTierPassed: 0 as const,
      tierMasteryByTier: {},
      tierAccuracyByTier: {},
      tier4CleanPassed: false,
    };
    const nextTierMastery = {
      ...existing.tierMasteryByTier,
      [1]: Math.max(existing.tierMasteryByTier[1] ?? 0, Math.min(25, Math.round((25 * accuracy) / 100))),
    };
    const nextTierAcc = {
      ...existing.tierAccuracyByTier,
      [1]: Math.max(existing.tierAccuracyByTier[1] ?? 0, accuracy),
    };
    nextPassageMap[stage.id] = {
      ...existing,
      maxTierPassed: Math.max(existing.maxTierPassed, 1) as 0 | 1 | 2 | 3 | 4,
      tierMasteryByTier: nextTierMastery,
      tierAccuracyByTier: nextTierAcc,
    };
  }

  return {
    ...progress,
    completedStageIds,
    ...streak,
    bestAccuracyByStage: nextBestAccuracyByStage,
    passageProgressByStage: nextPassageMap,
    scheduledReviews: [...remainingScheduled, ...newlyScheduled],
  };
}

export function recordPassageTierCompletion(
  progress: UserProgress,
  stage: HadithStage,
  evaluation: MnemonicTierEvaluation,
  todayIso: string
): UserProgress {
  const existingMap = progress.passageProgressByStage ?? {};
  const existing: PassageTierProgress = existingMap[stage.id] ?? {
    maxTierPassed: 0,
    tierMasteryByTier: {},
    tierAccuracyByTier: {},
    tier4CleanPassed: false,
  };

  const existingMastery = existing.tierMasteryByTier ?? {};
  const existingAccuracy = existing.tierAccuracyByTier ?? {};
  const nextMaxTier = Math.max(existing.maxTierPassed ?? 0, evaluation.tier) as
    | 0
    | 1
    | 2
    | 3
    | 4;
  const prevTierMastery = existingMastery[evaluation.tier] ?? 0;
  const prevTierAcc = existingAccuracy[evaluation.tier] ?? 0;

  const updatedEntry: PassageTierProgress = {
    maxTierPassed: nextMaxTier,
    tierMasteryByTier: {
      ...existingMastery,
      [evaluation.tier]: Math.max(prevTierMastery, evaluation.masteryAwardedPct),
    },
    tierAccuracyByTier: {
      ...existingAccuracy,
      [evaluation.tier]: Math.max(prevTierAcc, evaluation.accuracyPct),
    },
    tier4CleanPassed: Boolean(existing.tier4CleanPassed) || evaluation.tier4CleanPassed,
    coldRecallAccuracy:
      evaluation.coldRecallAccuracyPct !== null
        ? Math.max(existing.coldRecallAccuracy ?? 0, evaluation.coldRecallAccuracyPct)
        : existing.coldRecallAccuracy,
  };

  const completedStageIds = progress.completedStageIds.includes(stage.id)
    ? progress.completedStageIds
    : [...progress.completedStageIds, stage.id];

  const prevBest = progress.bestAccuracyByStage[stage.id] ?? 0;
  const nextBestAccuracyByStage = {
    ...progress.bestAccuracyByStage,
    [stage.id]: Math.max(prevBest, evaluation.accuracyPct),
  };

  const streak = practiceStreakFields(progress, todayIso);

  return {
    ...progress,
    completedStageIds,
    bestAccuracyByStage: nextBestAccuracyByStage,
    passageProgressByStage: {
      ...existingMap,
      [stage.id]: updatedEntry,
    },
    ...streak,
  };
}

/**
 * A card rated while repeating a hadith: only the streak counts. No points, and no change to the
 * card's schedule: each repeat would push its next review away.
 */
export function recordRepeatRating(progress: UserProgress, todayIso: string): UserProgress {
  return { ...progress, ...practiceStreakFields(progress, todayIso) };
}

/**
 * The day a passage last gave points, or null if it never did. A passage saved before
 * `lastPointsDay` existed gave points each time it was rated.
 */
export function lastPointsDayOf(card: FlashcardProgress | undefined): number | null {
  if (!card) return null;
  if (card.lastPointsDay !== undefined) return card.lastPointsDay;
  return card.reps > 0 ? card.lastRatedDay : null;
}

/** The session of the day is finished: its points, once a day. */
export function recordDailySessionFinished(progress: UserProgress, todayIso: string): UserProgress {
  const { day, added } = finishSessionOfDay(progress.pointsToday, getScheduleDay(progress, todayIso));
  return { ...progress, pointsToday: day, xp: progress.xp + added };
}

export function recordFlashcardRating(
  progress: UserProgress,
  cardId: string,
  rating: FlashcardRating,
  todayIso: string,
  telemetry?: SilentConfidenceTelemetry,
  recitation?: FlashcardRecitationSummary,
  /** Extra practice moves the review date but gives no points. */
  { givesPoints = true }: { givesPoints?: boolean } = {}
): UserProgress {
  const existingMap = progress.flashcardStates ?? {};
  const prevCard = existingMap[cardId];
  const isNewCard = !prevCard;
  const today = getScheduleDay(progress, todayIso);

  const lastPointsDay = lastPointsDayOf(prevCard);
  // The learner's own rating decides, as the rules say; hesitation only changes the review date.
  const forgotten = prevCard?.lastRating === 'again' && prevCard.lastRatedDay === today;
  const points = givesPoints ? passagePoints({ rating, voiceScore: recitation?.score, forgotten }, today, lastPointsDay) : 0;
  const { day: pointsToday, added } = addToDay(progress.pointsToday, today, points);

  const scheduledCard: FlashcardProgress = {
    ...scheduleReview(prevCard, cardId, rating, today, telemetry),
    lastPointsDay: points > 0 ? today : lastPointsDay,
  };
  const nextCard: FlashcardProgress = recitation
    ? {
        ...scheduledCard,
        lastRecitationScore: recitation.score,
        lastRecitationGrade: recitation.grade,
        weakWordIndices: [...recitation.weakWordIndices],
      }
    : scheduledCard;

  const sameIntroDay = progress.newCardsIntroducedDay === today;
  const baseIntroCount = sameIntroDay ? progress.newCardsIntroducedCount ?? 0 : 0;
  const nextIntroCount = isNewCard ? baseIntroCount + 1 : baseIntroCount;

  const streak = practiceStreakFields(progress, todayIso);

  return {
    ...progress,
    flashcardStates: {
      ...existingMap,
      [cardId]: nextCard,
    },
    newCardsIntroducedDay: today,
    newCardsIntroducedCount: nextIntroCount,
    pointsToday,
    xp: progress.xp + added,
    ...streak,
  };
}

/** Lowest Chain Boss score that passes (unlocks the next hadith). */
export const CHAIN_BOSS_PASS_SCORE = 70;

export function isChainBossPass(fluencyPct: number): boolean {
  return Math.max(0, Math.min(100, Math.round(fluencyPct))) >= CHAIN_BOSS_PASS_SCORE;
}

/** How each passage of a whole recitation was recalled. */
export type PassageRecalls = readonly (Recall & { cardId: string; receipt?: string })[];

/**
 * A whole hadith recited in one go. Its passages give points like reviews, each with its own
 * precision: all of them the first time (the app asks for it), later only those that are due.
 * Otherwise reciting the same hadiths again every day would give points without any review due.
 */
export function recordChainBossCompletion(
  progress: UserProgress,
  fluencyPct: number,
  todayIso: string,
  hadithId: string = JIBRIL_HADITH_ID,
  recalls: PassageRecalls = []
): UserProgress {
  const clampedScore = Math.max(0, Math.min(100, Math.round(fluencyPct)));
  const passed = isChainBossPass(clampedScore);

  const streak = practiceStreakFields(progress, todayIso);

  const previous = progress.hadithStates?.[hadithId] ?? createLockedHadithState();

  const today = getScheduleDay(progress, todayIso);
  const flashcardStates = { ...progress.flashcardStates };
  let pointsToday = progress.pointsToday;
  let xp = progress.xp;
  for (const { cardId, ...recall } of recalls) {
    const card = flashcardStates[cardId];
    if (!card || (previous.chainBossPassed && card.dueDay > today)) continue;
    const points = passagePoints(recall, today, lastPointsDayOf(card));
    if (points === 0) continue;
    const next = addToDay(pointsToday, today, points);
    pointsToday = next.day;
    xp += next.added;
    flashcardStates[cardId] = { ...card, lastPointsDay: today };
  }

  return {
    ...progress,
    flashcardStates,
    pointsToday,
    hadithStates: {
      ...progress.hadithStates,
      [hadithId]: {
        ...previous,
        chainBossPassed: previous.chainBossPassed || passed,
        chainBossBestScore: Math.max(previous.chainBossBestScore ?? 0, clampedScore),
      },
    },
    xp,
    ...streak,
  };
}

/** Dev-only "simulate next day": shifts the schedule day forward. */
export function advanceDevDayOffset(progress: UserProgress, days = 1): UserProgress {
  const delta = Math.max(1, Math.round(days));
  return { ...progress, dayOffset: (progress.dayOffset ?? 0) + delta };
}

