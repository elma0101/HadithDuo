/**
 * Daily streak with a weekly freeze (Phase 4 §2). Pure functions, local calendar dates.
 *
 * - Practising on consecutive days adds one per day.
 * - Missing exactly one day (a gap of 2) is covered by a free "freeze" if one is
 *   available: the streak continues and today counts (+1). The covered day is recorded
 *   in `streakFreezeUsedFor`.
 * - A freeze is available again 7 days after the missed day it covered.
 * - A gap of 3 days or more restarts the streak at 1, freeze or not.
 *
 * "Today" for the streak is the learner's local date plus the dev-only day offset (always
 * 0 in production), so the streak can be tested in a dev build with "simulate next day".
 */
import type { UserProgress } from './lessonEngine';
import { addDaysIso, calendarDaysBetween, dayNumberToIso, isoDateToDayNumber } from './dates';

export const STREAK_FREEZE_COOLDOWN_DAYS = 7;

export type StreakFields = Pick<UserProgress, 'streakDays' | 'lastPracticedDate' | 'streakFreezeUsedFor'>;

export interface StreakUpdate {
  streakDays: number;
  /** The day covered by a freeze (this update's, or the previous one, unchanged). */
  freezeUsedFor: string | null;
}

export type DisplayedStreakStatus = 'active' | 'protected' | 'broken';

export interface DisplayedStreak {
  /** The number to show: 0 when broken. */
  days: number;
  status: DisplayedStreakStatus;
  /** A freeze could cover a day missed from today on (shows the snowflake). */
  freezeAvailable: boolean;
}

/** The streak's "today": the local date shifted by the dev day offset (0 in production). */
export function getStreakTodayIso(progress: Pick<UserProgress, 'dayOffset'>, todayIso: string): string {
  const offset = Number.isFinite(progress.dayOffset) ? progress.dayOffset : 0;
  if (!offset) return todayIso;
  const day = isoDateToDayNumber(todayIso);
  return day === null ? todayIso : dayNumberToIso(day + offset);
}

/** Whether a freeze may cover `missedDayIso`, given the day the last freeze covered. */
export function isStreakFreezeAvailable(freezeUsedFor: string | null, missedDayIso: string): boolean {
  if (!freezeUsedFor) return true;
  const since = calendarDaysBetween(freezeUsedFor, missedDayIso);
  return since === null || since >= STREAK_FREEZE_COOLDOWN_DAYS;
}

/** Streak after practising on `todayIso` (already the streak's today). */
export function computeStreakUpdate(fields: StreakFields, todayIso: string): StreakUpdate {
  const { streakDays, lastPracticedDate } = fields;
  const freezeUsedFor = fields.streakFreezeUsedFor ?? null;
  if (!lastPracticedDate) return { streakDays: 1, freezeUsedFor };
  const gap = calendarDaysBetween(lastPracticedDate, todayIso);
  if (gap === null || gap < 0) return { streakDays: 1, freezeUsedFor };
  if (gap === 0) return { streakDays, freezeUsedFor };
  if (gap === 1) return { streakDays: streakDays + 1, freezeUsedFor };
  if (gap === 2) {
    const missedDay = addDaysIso(todayIso, -1) as string;
    if (isStreakFreezeAvailable(freezeUsedFor, missedDay)) {
      return { streakDays: streakDays + 1, freezeUsedFor: missedDay };
    }
  }
  return { streakDays: 1, freezeUsedFor };
}

/**
 * The fields every "practised today" reducer writes: streak, freeze and last practice date.
 * `todayIso` is the learner's local date; the dev day offset is applied here.
 */
export function practiceStreakFields(
  progress: Pick<UserProgress, 'streakDays' | 'lastPracticedDate' | 'streakFreezeUsedFor' | 'dayOffset'>,
  todayIso: string
): Pick<UserProgress, 'streakDays' | 'lastPracticedDate' | 'streakFreezeUsedFor'> {
  const today = getStreakTodayIso(progress, todayIso);
  const update = computeStreakUpdate(progress, today);
  return { streakDays: update.streakDays, lastPracticedDate: today, streakFreezeUsedFor: update.freezeUsedFor };
}

/**
 * The streak to show today (fixes the stale stored streak):
 * - `active`: practised today or yesterday → the stored streak;
 * - `protected`: missed only yesterday and a freeze can cover it → the stored streak,
 *   kept if the learner practises today;
 * - `broken`: otherwise (or never practised) → 0.
 */
export function getDisplayedStreak(
  progress: Pick<UserProgress, 'streakDays' | 'lastPracticedDate' | 'streakFreezeUsedFor' | 'dayOffset'>,
  todayIso: string
): DisplayedStreak {
  const today = getStreakTodayIso(progress, todayIso);
  const freezeUsedFor = progress.streakFreezeUsedFor ?? null;
  const freezeAvailable = isStreakFreezeAvailable(freezeUsedFor, today);
  const last = progress.lastPracticedDate;
  const gap = last ? calendarDaysBetween(last, today) : null;
  if (gap === 0 || gap === 1) return { days: progress.streakDays, status: 'active', freezeAvailable };
  if (gap === 2 && isStreakFreezeAvailable(freezeUsedFor, addDaysIso(today, -1) as string)) {
    return { days: progress.streakDays, status: 'protected', freezeAvailable };
  }
  return { days: 0, status: 'broken', freezeAvailable };
}
