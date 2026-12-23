/**
 * The three daily goals (Phase 4 §1). Each sets `dailyNewCards`.
 *
 * Minutes are estimated from the real content and scheduler, not the first week only:
 * a card averages ~17 words (~10.5 s of audio); a new card's six steps take ~100 s and a
 * review ~25 s. Simulating 60 days with the app's scheduler, the daily load settles at
 * about 11–13 min (3/day), 18–21 min (5/day) and 28–34 min (8/day) once reviews have
 * accumulated (week 1 alone: ~7, ~12, ~18 min). The labels round those to 10/20/30.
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
  { cards: 5, name: 'منتظم', minutes: 20 },
  { cards: 8, name: 'مكثف', minutes: 30 },
];

/** «٣ مقاطع جديدة يوميًا · نحو ١٠ دقائق» (digits converted by the caller's helper). */
export function dailyGoalDetail(option: DailyGoalOption, toDigits: (n: number) => string): string {
  const unit = option.minutes <= 10 ? 'دقائق' : 'دقيقة';
  return `${toDigits(option.cards)} مقاطع جديدة يوميًا · نحو ${toDigits(option.minutes)} ${unit}`;
}
