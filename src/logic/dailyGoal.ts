/**
 * The three daily goals (Phase 4 §1). Each sets `dailyNewCards`.
 *
 * Minutes: a full day, with all its new passages, rounded. `scripts/goal-minutes.ts` lives
 * 60 days with the current planner (measured 2026-12-25): an average day is about 6, 7 and
 * 9 min, because the next hadith waits until this one is known; one day in ten is over 9, 12
 * and 16 min, and the longest are 13, 15 and 21.
 */
import type { DailyNewCardsLimit } from './lessonEngine';

export interface DailyGoalOption {
  cards: DailyNewCardsLimit;
  /** «خفيف», «منتظم», «مكثف». */
  name: string;
  minutes: number;
}

export const DAILY_GOAL_OPTIONS: readonly DailyGoalOption[] = [
  { cards: 3, name: 'خفيف', minutes: 10 },
  { cards: 5, name: 'منتظم', minutes: 15 },
  { cards: 8, name: 'مكثف', minutes: 20 },
];

/** «نحو 10 دقائق». */
function aboutMinutes(option: DailyGoalOption, toDigits: (n: number) => string): string {
  return `نحو ${toDigits(option.minutes)} ${option.minutes <= 10 ? 'دقائق' : 'دقيقة'}`;
}

/** «3 مقاطع جديدة يوميًا · نحو 10 دقائق» (digits converted by the caller's helper). */
export function dailyGoalDetail(option: DailyGoalOption, toDigits: (n: number) => string): string {
  return `${toDigits(option.cards)} مقاطع جديدة يوميًا · ${aboutMinutes(option, toDigits)}`;
}

/** «3 مقاطع · نحو 10 دقائق», where the question above already says "new, every day". */
export function dailyGoalShort(option: DailyGoalOption, toDigits: (n: number) => string): string {
  return `${toDigits(option.cards)} مقاطع · ${aboutMinutes(option, toDigits)}`;
}
