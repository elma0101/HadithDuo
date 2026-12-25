/**
 * When a passage or a whole hadith comes back (pure). It wraps `computeNextFlashcardState`
 * and adds what spaced repetition needs to be honest:
 * - practice on the same day never pushes the next review away;
 * - an early review counts only for the days that really passed, a late one for a little more;
 * - no gap is longer than MAX_INTERVAL_DAYS;
 * - passages learned together do not come back together for ever (small, fixed spread).
 */
import {
  computeNextFlashcardState,
  type FlashcardProgress,
  type FlashcardRating,
  type SilentConfidenceTelemetry,
} from './flashcardEngine.ts';

export const MAX_INTERVAL_DAYS = 90;
/** From this gap on, a passage is steady enough to be reviewed inside its whole hadith. */
export const STEADY_INTERVAL_DAYS = 7;

/** −12 % … +12 %, always the same for the same id and repetition (the buttons show it). */
export function spreadInterval(days: number, id: string, reps: number): number {
  if (days < STEADY_INTERVAL_DAYS) return days;
  let h = 2166136261;
  for (const c of `${id}:${reps}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const part = ((h >>> 0) % 1000) / 999; // 0…1
  return Math.min(MAX_INTERVAL_DAYS, Math.max(STEADY_INTERVAL_DAYS, Math.round(days * (0.88 + 0.24 * part))));
}

export function scheduleReview(
  prev: FlashcardProgress | undefined,
  id: string,
  rating: FlashcardRating,
  today: number,
  telemetry?: SilentConfidenceTelemetry
): FlashcardProgress {
  if (!prev || prev.reps + prev.lapses === 0) return computeNextFlashcardState(prev, id, rating, today, telemetry);
  const sameDay = prev.lastRatedDay >= today;

  if (rating === 'again') return computeNextFlashcardState(prev, id, rating, today, telemetry);

  if (sameDay) {
    // Already planned today: a right answer is good practice and changes nothing.
    if (prev.intervalDays > 0) return prev;
    // Forgotten earlier today: it comes back tomorrow, whatever the button.
    const next = computeNextFlashcardState(prev, id, rating, today, telemetry);
    return { ...next, intervalDays: 1, dueDay: today + 1 };
  }

  const elapsed = today - prev.lastRatedDay;
  const late = Math.max(0, elapsed - prev.intervalDays);
  const early = elapsed < prev.intervalDays;
  const proven = early ? elapsed : prev.intervalDays + Math.floor(late / 2);
  const grown = computeNextFlashcardState({ ...prev, intervalDays: proven }, id, rating, today, telemetry);
  const wanted = early ? Math.max(prev.intervalDays, grown.intervalDays) : grown.intervalDays;
  const intervalDays = spreadInterval(Math.min(MAX_INTERVAL_DAYS, wanted), id, grown.reps);
  return { ...grown, intervalDays, dueDay: today + intervalDays };
}

/**
 * Result of reciting a whole hadith. When everything held, the hadith and its passages move
 * on together. When some passages slipped, only those are learned again on their own, and the
 * whole hadith is asked again once they are steady.
 */
export function applyWholeReview(params: {
  hadithId: string;
  whole: FlashcardProgress | undefined;
  passages: Record<string, FlashcardProgress>;
  slipped: readonly string[];
  rating: Exclude<FlashcardRating, 'again'>;
  today: number;
}): { whole: FlashcardProgress; passages: Record<string, FlashcardProgress> } {
  const { hadithId, passages, slipped, rating, today } = params;
  const weakest = Object.values(passages).sort((a, b) => a.intervalDays - b.intervalDays)[0];
  const prev: FlashcardProgress = params.whole ?? { ...weakest, cardId: hadithId };

  if (slipped.length > 0) {
    return {
      whole: { ...prev, intervalDays: STEADY_INTERVAL_DAYS, dueDay: today, lastRatedDay: today, lapses: prev.lapses + 1 },
      passages: Object.fromEntries(
        Object.entries(passages).map(([id, p]) => [
          id,
          slipped.includes(id)
            ? scheduleReview(p, id, 'again', today)
            : { ...p, lastRatedDay: today, dueDay: today + p.intervalDays },
        ])
      ),
    };
  }
  const whole = scheduleReview(prev, hadithId, rating, today);
  const { intervalDays, dueDay } = whole;
  return {
    whole,
    passages: Object.fromEntries(
      Object.entries(passages).map(([id, p]) => [id, { ...p, intervalDays, dueDay, lastRatedDay: today }])
    ),
  };
}
