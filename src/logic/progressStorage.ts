/**
 * Progress persistence: v5 load/save, v4 → v5 migration and sanitizing (pure, storage
 * injected). Bad data never crashes the app: every field falls back to a safe default.
 *
 * Load order: `hadithduo_v5_state` if present, else migrate `hadithduo_v4_state`
 * (the v4 copy is left in storage as a safety copy), else a fresh state.
 */
import { DAILY_NEW_CARD_OPTIONS, INITIAL_USER_PROGRESS, createLockedHadithState } from './lessonEngine';
import type {
  DailyNewCardsLimit,
  HadithProgressState,
  HadithStatus,
  ScheduledReviewItem,
  UserProgress,
} from './lessonEngine';
import { sanitizeFlashcardStates, type FlashcardProgress } from './flashcardEngine';
import type { DayPoints } from './points';
import type { PassageTierProgress } from './mnemonicEngine';
import { isoDateToDayNumber } from './dates';
import { normalizeVoiceSource, type VoiceId } from './speechPrompt';
import { applyHadithProgression, type ProgressionContext } from './hadithProgress';
import { JIBRIL_HADITH_ID } from '../content/registry';
import { sanitizeReminderSettings } from './reminders';

// The app's old name stays in every storage key: with a new key, learners would lose their progress.
export const PROGRESS_KEY_V5 = 'hadithduo_v5_state';
export const PROGRESS_KEY_V4 = 'hadithduo_v4_state';

export interface ProgressStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface LoadOptions {
  /** Learner's local date, `YYYY-MM-DD`. */
  todayIso: string;
  /** Keep the dev "simulate next day" offset (dev builds only). */
  allowDayOffset: boolean;
  progression: ProgressionContext;
}

export type ProgressSource = 'v5' | 'v4' | 'fresh';

type Raw = Record<string, unknown>;

const isObject = (value: unknown): value is Raw =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const finiteOr = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
const intAtLeast = (value: unknown, min: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= min ? Math.floor(value) : fallback;
const isoOrNull = (value: unknown): string | null =>
  typeof value === 'string' && isoDateToDayNumber(value) !== null ? value : null;

function todayDayOf(todayIso: string): number {
  return isoDateToDayNumber(todayIso) ?? 0;
}

// ---------------------------------------------------------------------------
// Field sanitizers
// ---------------------------------------------------------------------------

/** Card states: core numbers validated, optional recitation fields checked. */
export function sanitizeCardStates(raw: unknown, fallbackDay: number): Record<string, FlashcardProgress> {
  const base = sanitizeFlashcardStates(raw);
  const result: Record<string, FlashcardProgress> = {};
  for (const [cardId, state] of Object.entries(base)) {
    if (state.lastPointsDay !== null && !Number.isInteger(state.lastPointsDay)) delete state.lastPointsDay;
    const tier = state.tier === 2 || state.tier === 3 ? state.tier : 1;
    result[cardId] = {
      ...state,
      cardId,
      tier,
      stabilityDays: Math.max(0, finiteOr(state.stabilityDays, 0)),
      intervalDays: Math.max(0, finiteOr(state.intervalDays, 0)),
      dueDay: Math.floor(finiteOr(state.dueDay, fallbackDay)),
      reps: intAtLeast(state.reps, 0, 0),
      lapses: intAtLeast(state.lapses, 0, 0),
      lastRatedDay: Math.floor(finiteOr(state.lastRatedDay, 0)),
      easeFactor: Math.min(3, Math.max(1.3, finiteOr(state.easeFactor, 2.2))),
    };
  }
  return result;
}

/** Whole-hadith schedules: the card rules, keyed by hadith id. Missing or invalid → none. */
export function sanitizeHadithReviews(raw: unknown, fallbackDay: number): Record<string, FlashcardProgress> {
  return Object.fromEntries(
    Object.entries(sanitizeCardStates(raw, fallbackDay)).filter(([hadithId]) => HADITH_ID.test(hadithId))
  );
}

const HADITH_ID = /^nawawi-\d{1,2}$/;
const HADITH_STATUSES: readonly HadithStatus[] = ['locked', 'learning', 'learned'];

export function sanitizeHadithStates(raw: unknown): Record<string, HadithProgressState> {
  if (!isObject(raw)) return {};
  const result: Record<string, HadithProgressState> = {};
  for (const [hadithId, value] of Object.entries(raw)) {
    if (!HADITH_ID.test(hadithId) || !isObject(value)) continue;
    const status = HADITH_STATUSES.includes(value.status as HadithStatus)
      ? (value.status as HadithStatus)
      : 'locked';
    result[hadithId] = {
      ...createLockedHadithState(),
      status,
      unlockedAt: isoOrNull(value.unlockedAt),
      learnedAt: isoOrNull(value.learnedAt),
      chainBossPassed: value.chainBossPassed === true,
      chainBossBestScore: Math.min(100, Math.max(0, Math.round(finiteOr(value.chainBossBestScore, 0)))),
      masteredAt: isoOrNull(value.masteredAt),
    };
  }
  return result;
}

/** The points of the day in progress. Missing or invalid → a new day. */
function sanitizeDayPoints(raw: unknown): DayPoints | null {
  if (!isObject(raw) || !Number.isInteger(raw.day)) return null;
  return { day: raw.day as number, earned: intAtLeast(raw.earned, 0, 0), sessionDone: raw.sessionDone === true };
}

/** Fields shared by v4 and v5: lessons, XP, streak and preferences. */
function sanitizeSharedFields(parsed: Raw): Omit<
  UserProgress,
  'version' | 'flashcardStates' | 'hadithStates' | 'hadithReviews' | 'newCardsIntroducedDay' | 'newCardsIntroducedCount' | 'dailyNewCards' | 'dayOffset'
> {
  const voiceName: VoiceId =
    parsed.voiceName === 'Charon' || parsed.voiceName === 'Fenrir' || parsed.voiceName === 'Puck'
      ? parsed.voiceName
      : INITIAL_USER_PROGRESS.voiceName;
  const scheduledReviews: ScheduledReviewItem[] = Array.isArray(parsed.scheduledReviews)
    ? parsed.scheduledReviews.filter(
        (item): item is ScheduledReviewItem =>
          isObject(item) &&
          typeof item.exerciseId === 'string' &&
          typeof item.fromStageId === 'string' &&
          typeof item.targetStageOrder === 'number'
      )
    : [];
  const bool = (key: keyof UserProgress) =>
    typeof parsed[key] === 'boolean' ? (parsed[key] as boolean) : (INITIAL_USER_PROGRESS[key] as boolean);
  return {
    completedStageIds: Array.isArray(parsed.completedStageIds)
      ? parsed.completedStageIds.filter((id): id is string => typeof id === 'string')
      : [],
    xp: intAtLeast(parsed.xp, 0, 0),
    pointsToday: sanitizeDayPoints(parsed.pointsToday),
    streakDays: intAtLeast(parsed.streakDays, 1, 1),
    lastPracticedDate: isoOrNull(parsed.lastPracticedDate),
    bestAccuracyByStage: isObject(parsed.bestAccuracyByStage)
      ? Object.fromEntries(
          Object.entries(parsed.bestAccuracyByStage).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
        ) as Record<string, number>
      : {},
    passageProgressByStage: isObject(parsed.passageProgressByStage)
      ? (parsed.passageProgressByStage as Record<string, PassageTierProgress>)
      : {},
    scheduledReviews,
    typingChallengeEnabled: parsed.typingChallengeEnabled === true,
    soundEnabled: bool('soundEnabled'),
    autoReadVoice: bool('autoReadVoice'),
    voiceName,
    voiceSource: normalizeVoiceSource(parsed.voiceSource),
    fajrAmbienceEnabled: bool('fajrAmbienceEnabled'),
    tashkeelEnabled: bool('tashkeelEnabled'),
    charactersEnabled: bool('charactersEnabled'),
    onboardingCompletedAt: isoOrNull(parsed.onboardingCompletedAt),
    goalNoticePending: parsed.goalNoticePending === true,
    streakFreezeUsedFor: isoOrNull(parsed.streakFreezeUsedFor),
    streakFreezeNoticeShownFor: isoOrNull(parsed.streakFreezeNoticeShownFor),
    reminder: sanitizeReminderSettings(parsed.reminder),
    lastBackupAt: isoOrNull(parsed.lastBackupAt),
  };
}

/** Any sign of an existing learner: XP, a card state or a completed lesson. */
export function hasLearnerActivity(progress: UserProgress): boolean {
  return (
    progress.xp > 0 ||
    Object.keys(progress.flashcardStates ?? {}).length > 0 ||
    progress.completedStageIds.length > 0
  );
}

/**
 * Existing learners skip the daily-goal onboarding (Phase 4 §1): it is marked done on load
 * and the one-time «جديد: اختر هدفك اليومي» card is queued instead.
 */
export function applyOnboardingMigration(progress: UserProgress, todayIso: string): UserProgress {
  if (progress.onboardingCompletedAt !== null || !hasLearnerActivity(progress)) return progress;
  return { ...progress, onboardingCompletedAt: todayIso, goalNoticePending: true };
}

// ---------------------------------------------------------------------------
// v5
// ---------------------------------------------------------------------------

export function sanitizeProgressV5(raw: unknown, options: LoadOptions): UserProgress {
  const parsed = isObject(raw) ? raw : {};
  const todayDay = todayDayOf(options.todayIso);
  const dailyNewCards = DAILY_NEW_CARD_OPTIONS.includes(parsed.dailyNewCards as DailyNewCardsLimit)
    ? (parsed.dailyNewCards as DailyNewCardsLimit)
    : INITIAL_USER_PROGRESS.dailyNewCards;
  const progress: UserProgress = {
    ...sanitizeSharedFields(parsed),
    version: 5,
    flashcardStates: sanitizeCardStates(parsed.flashcardStates, todayDay),
    hadithStates: sanitizeHadithStates(parsed.hadithStates),
    hadithReviews: sanitizeHadithReviews(parsed.hadithReviews, todayDay),
    newCardsIntroducedDay: Math.floor(finiteOr(parsed.newCardsIntroducedDay, 0)),
    newCardsIntroducedCount: intAtLeast(parsed.newCardsIntroducedCount, 0, 0),
    dailyNewCards,
    dayOffset: options.allowDayOffset ? intAtLeast(parsed.dayOffset, 0, 0) : 0,
  };
  return applyHadithProgression(applyOnboardingMigration(progress, options.todayIso), options.progression);
}

// ---------------------------------------------------------------------------
// v4 → v5
// ---------------------------------------------------------------------------

/**
 * Migrates a v4 save. Jibril keeps every card state, its stage / tier / passage
 * progress, its Chain Boss result, XP, streak and preferences. Simulated days become
 * real dates: `dueDay → today + (dueDay − currentDay)`, same for `newCardsIntroducedDay`.
 * Jibril starts `learning`; the unlock rules then mark it `learned` (unlocking the next
 * hadith) if it is already complete.
 */
export function migrateV4ToV5(raw: unknown, options: LoadOptions): UserProgress {
  const parsed = isObject(raw) ? raw : {};
  const todayDay = todayDayOf(options.todayIso);
  const oldCurrentDay = intAtLeast(parsed.currentDay, 1, 1);
  const shift = todayDay - oldCurrentDay;

  const oldCards = sanitizeCardStates(parsed.flashcardStates, oldCurrentDay);
  const flashcardStates: Record<string, FlashcardProgress> = {};
  for (const [cardId, state] of Object.entries(oldCards)) {
    flashcardStates[cardId] = {
      ...state,
      dueDay: state.dueDay + shift,
      lastRatedDay: state.lastRatedDay > 0 ? state.lastRatedDay + shift : 0,
    };
  }

  const jibril: HadithProgressState = {
    ...createLockedHadithState(),
    status: 'learning',
    unlockedAt: options.todayIso,
    chainBossPassed: parsed.chainBossPassed === true,
    chainBossBestScore: Math.min(100, Math.max(0, Math.round(finiteOr(parsed.chainBossBestScore, 0)))),
  };

  const introducedDay = intAtLeast(parsed.newCardsIntroducedDay, 1, oldCurrentDay);
  const progress: UserProgress = {
    ...sanitizeSharedFields(parsed),
    version: 5,
    flashcardStates,
    hadithStates: { [JIBRIL_HADITH_ID]: jibril },
    hadithReviews: {},
    newCardsIntroducedDay: introducedDay + shift,
    newCardsIntroducedCount: intAtLeast(parsed.newCardsIntroducedCount, 0, 0),
    dailyNewCards: INITIAL_USER_PROGRESS.dailyNewCards,
    dayOffset: 0,
  };
  return applyHadithProgression(applyOnboardingMigration(progress, options.todayIso), options.progression);
}

// ---------------------------------------------------------------------------
// Fresh, load, save
// ---------------------------------------------------------------------------

/** A brand-new learner: the first hadith in path order is `learning`. */
export function createFreshProgress(options: LoadOptions, keep: Partial<UserProgress> = {}): UserProgress {
  return applyHadithProgression(
    { ...INITIAL_USER_PROGRESS, ...keep, version: 5, hadithStates: {}, hadithReviews: {}, flashcardStates: {}, dayOffset: 0 },
    options.progression
  );
}

function readJson(storage: ProgressStorageLike, key: string): unknown {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

export function loadProgress(
  storage: ProgressStorageLike,
  options: LoadOptions
): { progress: UserProgress; source: ProgressSource } {
  try {
    const v5 = readJson(storage, PROGRESS_KEY_V5);
    if (isObject(v5)) return { progress: sanitizeProgressV5(v5, options), source: 'v5' };
    const v4 = readJson(storage, PROGRESS_KEY_V4);
    if (isObject(v4)) return { progress: migrateV4ToV5(v4, options), source: 'v4' };
  } catch {
    // fall through to a fresh state
  }
  return { progress: createFreshProgress(options), source: 'fresh' };
}

/** Saves v5 only; the v4 key is never touched (it stays as a safety copy). */
export function saveProgress(storage: ProgressStorageLike, progress: UserProgress): void {
  try {
    storage.setItem(PROGRESS_KEY_V5, JSON.stringify(progress));
  } catch {
    // Ignore storage quota / private-mode errors.
  }
}
